import asyncio
import logging
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncIterator

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status

from app.config import get_settings
from app.auth import current_user
from app.database import require_chunks_collection, require_rooms_collection
from app.models import ChatRequest
from app.request_limits import enforce_rate_limit, limited_concurrency
from app.redis_client import enqueue_pdf_job, publish_room_event
from app.services.rag import answer_room_question

logger = logging.getLogger(__name__)
router = APIRouter(tags=["documents and chat"])
_SAFE_CODE = re.compile(r"^[A-Z0-9]{6}$")
_SAFE_FILE_ID = re.compile(r"^[0-9a-f]{32}$")


async def _upload_concurrency_slot() -> AsyncIterator[None]:
    async with limited_concurrency("uploads", get_settings().max_concurrent_uploads, lease_seconds=300):
        yield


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
async def upload_pdf(
    room_code: str,
    request: Request,
    file: UploadFile = File(...),
    uploaded_by: str = "Guest",
    user: dict | None = Depends(current_user),
    _upload_slot=Depends(_upload_concurrency_slot),
):
    code = _code_or_422(room_code)
    await enforce_rate_limit(request, "upload", limit=10, window_seconds=3600, subject=user["id"] if user else None)
    rooms = _rooms()
    room = await rooms.find_one({"room_code": code}, {"_id": 0, "room_code": 1, "expires_at": 1})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")
    now = datetime.now(timezone.utc)
    expires_at = room.get("expires_at")
    if expires_at is not None and expires_at <= now:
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
    cleanup_timestamp = int(expires_at.timestamp()) if expires_at else 9_999_999_999
    file_path = upload_dir / f"{code}_{cleanup_timestamp}_{file_id}.pdf"
    file_record = {
        "id": file_id,
        "file_name": original_name,
        "uploaded_by": uploaded_by[:40],
        "status": "queued",
        "uploaded_at": datetime.now(timezone.utc),
        "size_bytes": total_size,
    }
    files_expr = {"$ifNull": ["$uploaded_files", []]}
    stored_bytes_expr = {"$sum": {"$map": {
        "input": files_expr, "as": "item", "in": {"$ifNull": ["$$item.size_bytes", 0]},
    }}}
    active_uploads_expr = {"$size": {"$filter": {
        "input": files_expr, "as": "item",
        "cond": {"$in": ["$$item.status", ["queued", "processing"]]},
    }}}
    reservation = await rooms.update_one(
        {
            "room_code": code,
            "$or": [{"expires_at": {"$gt": datetime.now(timezone.utc)}}, {"expires_at": {"$exists": False}}, {"expires_at": None}],
            "$expr": {"$and": [
                {"$lt": [{"$size": files_expr}, settings.room_max_files]},
                {"$lte": [{"$add": [stored_bytes_expr, total_size]}, settings.room_max_storage_bytes]},
                {"$lt": [active_uploads_expr, settings.room_max_queued_uploads]},
            ]},
        },
        {"$push": {"uploaded_files": file_record}},
    )
    if not reservation.matched_count:
        latest = await rooms.find_one({"room_code": code}, {"_id": 0, "expires_at": 1, "uploaded_files": 1})
        if latest is None or (latest.get("expires_at") is not None and latest["expires_at"] <= datetime.now(timezone.utc)):
            raise HTTPException(status_code=410, detail="This room has expired.")
        existing_files = latest.get("uploaded_files", [])
        if len(existing_files) >= settings.room_max_files:
            raise HTTPException(status_code=409, detail=f"A room can contain at most {settings.room_max_files} files.")
        stored_bytes = sum(item.get("size_bytes") or 0 for item in existing_files)
        if stored_bytes + total_size > settings.room_max_storage_bytes:
            raise HTTPException(status_code=413, detail="This upload would exceed the room's total storage limit.")
        active_uploads = sum(item.get("status") in {"queued", "processing"} for item in existing_files)
        if active_uploads >= settings.room_max_queued_uploads:
            raise HTTPException(status_code=429, detail="This room already has several uploads being processed.", headers={"Retry-After": "10"})
        raise HTTPException(status_code=409, detail="The room changed while the upload was being reserved. Please try again.")
    try:
        await asyncio.to_thread(file_path.write_bytes, content)
    except OSError as exc:
        await rooms.update_one({"room_code": code}, {"$pull": {"uploaded_files": {"id": file_id}}})
        raise HTTPException(status_code=500, detail="The upload could not be saved temporarily.") from exc
    try:
        job_id = await enqueue_pdf_job(
            room_code=code, file_id=file_id, file_path=str(file_path), file_name=original_name,
        )
    except Exception as exc:
        logger.exception("Could not enqueue PDF for room %s", code)
        await rooms.update_one({"room_code": code}, {"$pull": {"uploaded_files": {"id": file_id}}})
        await asyncio.to_thread(file_path.unlink, missing_ok=True)
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    await publish_room_event(code, "file_queued", {"file_id": file_id, "file_name": original_name, "status": "queued"})
    return {"file_id": file_id, "file_name": original_name, "status": "queued", "job_id": job_id}


@router.delete("/rooms/{room_code}/documents/{file_id}")
async def delete_document(room_code: str, file_id: str, request: Request, user: dict | None = Depends(current_user)):
    code = _code_or_422(room_code)
    await enforce_rate_limit(request, "document-delete", limit=30, window_seconds=60, subject=user["id"] if user else None, scope=code)
    if not _SAFE_FILE_ID.fullmatch(file_id):
        raise HTTPException(status_code=422, detail="Document ID is invalid.")
    rooms = _rooms()
    chunks = require_chunks_collection()
    now = datetime.now(timezone.utc)
    room_filter = {
        "room_code": code,
        "$or": [{"expires_at": {"$gt": now}}, {"expires_at": {"$exists": False}}, {"expires_at": None}],
    }
    room = await rooms.find_one(room_filter, {"_id": 0, "uploaded_files.id": 1})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found or expired.")

    file_filter = {"uploaded_files": {"$elemMatch": {"id": file_id, "status": {"$ne": "deleting"}}}}
    marked = await rooms.update_one(
        {**room_filter, **file_filter},
        {"$set": {"uploaded_files.$.status": "deleting"}},
    )
    if not marked.matched_count:
        raise HTTPException(status_code=404, detail="Document not found in this room.")

    await chunks.delete_many({"room_code": code, "file_id": file_id})
    await rooms.update_one(room_filter, {"$pull": {"uploaded_files": {"id": file_id}}})

    upload_dir = Path(get_settings().upload_dir)
    if not upload_dir.is_absolute():
        upload_dir = Path(__file__).resolve().parents[2] / upload_dir
    for path in upload_dir.glob(f"{code}_*_{file_id}.pdf"):
        try:
            await asyncio.to_thread(path.unlink, missing_ok=True)
        except OSError:
            logger.info("Temporary upload is still in use for deleted document %s", file_id)

    await publish_room_event(code, "file_deleted", {"file_id": file_id})
    return {"file_id": file_id, "deleted": True}


@router.post("/rooms/{room_code}/chat")
async def chat(room_code: str, payload: ChatRequest, request: Request, user: dict | None = Depends(current_user)):
    code = _code_or_422(room_code)
    await enforce_rate_limit(request, "chat", limit=20, window_seconds=60, subject=user["id"] if user else None, scope=code)
    room = await _rooms().find_one({"room_code": code}, {"_id": 0, "room_code": 1, "expires_at": 1})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")
    if room.get("expires_at") is not None and room["expires_at"] <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This room has expired.")
    try:
        settings = get_settings()
        async with limited_concurrency("questions", settings.max_concurrent_questions, lease_seconds=180):
            async with limited_concurrency(f"questions:{code}", settings.max_concurrent_questions_per_room, lease_seconds=180):
                return await answer_room_question(code, payload.question)
    except HTTPException:
        raise
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Room chat failed for %s", code)
        raise HTTPException(status_code=503, detail="The room retrieval service is unavailable. Check the embedding and Atlas vector index configuration.") from exc
