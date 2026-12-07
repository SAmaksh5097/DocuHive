import asyncio
import logging
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile, status

from app.config import get_settings
from app.database import require_rooms_collection
from app.models import ChatRequest
from app.redis_client import enqueue_pdf_job, publish_room_event
from app.services.rag import answer_room_question

logger = logging.getLogger(__name__)
router = APIRouter(tags=["documents and chat"])
_SAFE_CODE = re.compile(r"^[A-Z0-9]{6}$")


def _code_or_422(room_code: str) -> str:
    code = room_code.upper()
    if not _SAFE_CODE.fullmatch(code):
        raise HTTPException(status_code=422, detail="Room code must contain 6 letters or numbers.")
    return code


def _rooms():
    try:
        return require_rooms_collection()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/rooms/{room_code}/upload", status_code=status.HTTP_202_ACCEPTED)
async def upload_pdf(room_code: str, file: UploadFile = File(...), uploaded_by: str = "Guest"):
    code = _code_or_422(room_code)
    rooms = _rooms()
    room = await rooms.find_one({"room_code": code}, {"_id": 0, "room_code": 1, "expires_at": 1})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")
    now = datetime.now(timezone.utc)
    expires_at = room.get("expires_at")
    if expires_at is None or expires_at <= now:
        raise HTTPException(status_code=410, detail="This room has expired.")
    original_name = (file.filename or "document.pdf").replace("\\", "/").split("/")[-1].strip()
    if not original_name.lower().endswith(".pdf"):
        raise HTTPException(status_code=415, detail="Only PDF files can be uploaded.")

    settings = get_settings()
    chunks: list[bytes] = []
    total_size = 0
    while True:
        block = await file.read(1024 * 1024)
        if not block:
            break
        total_size += len(block)
        if total_size > settings.max_upload_bytes:
            raise HTTPException(status_code=413, detail="PDF exceeds the 20 MB upload limit.")
        chunks.append(block)
    content = b"".join(chunks)
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="The uploaded file does not look like a PDF.")

    file_id = uuid.uuid4().hex
    upload_dir = Path(settings.upload_dir)
    if not upload_dir.is_absolute():
        upload_dir = Path(__file__).resolve().parents[2] / upload_dir
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_path = upload_dir / f"{code}_{int(expires_at.timestamp())}_{file_id}.pdf"
    await asyncio.to_thread(file_path.write_bytes, content)
    file_record = {
        "id": file_id,
        "file_name": original_name,
        "uploaded_by": uploaded_by[:40],
        "status": "queued",
        "uploaded_at": datetime.now(timezone.utc),
        "size_bytes": total_size,
    }
    await rooms.update_one({"room_code": code}, {"$push": {"uploaded_files": file_record}})
    try:
        job_id = await enqueue_pdf_job(
            room_code=code, file_id=file_id, file_path=str(file_path), file_name=original_name,
            expires_in_seconds=int((expires_at - now).total_seconds()),
        )
    except Exception as exc:
        logger.exception("Could not enqueue PDF for room %s", code)
        await rooms.update_one({"room_code": code}, {"$pull": {"uploaded_files": {"id": file_id}}})
        await asyncio.to_thread(file_path.unlink, missing_ok=True)
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    await publish_room_event(code, "file_queued", {"file_id": file_id, "file_name": original_name, "status": "queued"})
    return {"file_id": file_id, "file_name": original_name, "status": "queued", "job_id": job_id}


@router.post("/rooms/{room_code}/chat")
async def chat(room_code: str, payload: ChatRequest):
    code = _code_or_422(room_code)
    room = await _rooms().find_one({"room_code": code}, {"_id": 0, "room_code": 1, "expires_at": 1})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")
    if room.get("expires_at") is None or room["expires_at"] <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This room has expired.")
    try:
        return await answer_room_question(code, payload.question)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Room chat failed for %s", code)
        raise HTTPException(status_code=503, detail="The room retrieval service is unavailable. Check the embedding and Atlas vector index configuration.") from exc
