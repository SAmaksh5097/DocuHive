import asyncio
import json
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.config import get_settings
from app.auth import current_user, require_user
from app.database import require_chunks_collection, require_rooms_collection
from app.models import CreateRoomRequest, JoinRoomRequest
from app.request_limits import enforce_rate_limit
import app.redis_client as redis_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/rooms", tags=["rooms"])
_room_creation_lock = asyncio.Lock()
_ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_ROOM_CODE_PATTERN = re.compile(r"^[A-Z0-9]{6}$")


def _rooms():
    try:
        return require_rooms_collection()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _room_payload(room: dict) -> dict:
    members = [
        {key: member[key] for key in ("display_name", "joined_at") if key in member}
        for member in room.get("member_details", [])
    ]
    return {
        "room_code": room["room_code"],
        "room_name": room.get("room_name", "Study room"),
        "created_by": room.get("created_by"),
        "created_at": room.get("created_at"),
        "expires_at": room.get("expires_at"),
        "access_mode": room.get("access_mode", "anonymous"),
        "members": room.get("members", []),
        "users": members,
        "overview": room.get("overview", "A shared room for documents and questions."),
        "documents": room.get("uploaded_files", []),
    }


@router.post("")
async def create_room(payload: CreateRoomRequest, request: Request, user: dict | None = Depends(current_user)):
    await enforce_rate_limit(request, "room-create", limit=5, window_seconds=3600, subject=user["id"] if user else None)
    rooms = _rooms()
    settings = get_settings()
    async with _room_creation_lock:
        if await rooms.count_documents({}) >= settings.room_limit:
            raise HTTPException(status_code=409, detail=f"The {settings.room_limit}-room capacity has been reached.")
        now = datetime.now(timezone.utc)
        expires_at = None if user else now + timedelta(hours=settings.anonymous_room_ttl_hours)
        room = {
            "room_code": "",
            "room_name": payload.room_name,
            "created_by": payload.display_name,
            "created_at": now,
            "expires_at": expires_at,
            # Reserved for future signed-in rooms; current rooms are anonymous.
            "access_mode": "account" if user else "anonymous",
            "owner_id": user["id"] if user else None,
            "members": [payload.display_name],
            "member_details": [{"display_name": payload.display_name, "email": str(payload.email), "joined_at": now}],
            "uploaded_files": [],
            "overview": f"A shared space for {payload.room_name}.",
        }
        for _ in range(12):
            room["room_code"] = "".join(secrets.choice(_ROOM_ALPHABET) for _ in range(6))
            try:
                await rooms.insert_one(room)
                break
            except DuplicateKeyError:
                continue
        else:
            raise HTTPException(status_code=503, detail="Could not allocate a unique room code. Try again.")

    await redis_service.publish_room_event(room["room_code"], "room_created", {"room_code": room["room_code"], "room_name": room["room_name"]})
    return _room_payload(room)


@router.get("/mine")
async def list_my_rooms(request: Request, user: dict = Depends(require_user)):
    await enforce_rate_limit(request, "room-list", limit=60, window_seconds=60, subject=user["id"])
    cursor = _rooms().find({"owner_id": user["id"]}).sort("created_at", -1)
    return [_room_payload(room) async for room in cursor]


@router.post("/{room_code}/claim")
async def claim_room(room_code: str, request: Request, user: dict = Depends(require_user)):
    code = room_code.upper()
    if not _ROOM_CODE_PATTERN.fullmatch(code):
        raise HTTPException(status_code=422, detail="Room code must contain 6 letters or numbers.")
    await enforce_rate_limit(request, "room-claim", limit=10, window_seconds=3600, subject=user["id"])
    rooms = _rooms()
    now = datetime.now(timezone.utc)
    claimed = await rooms.find_one_and_update(
        {"room_code": code, "access_mode": "anonymous", "owner_id": None, "expires_at": {"$gt": now}},
        {"$set": {"access_mode": "account", "owner_id": user["id"]}, "$unset": {"expires_at": ""}},
        return_document=ReturnDocument.AFTER,
    )
    if claimed is None:
        room = await rooms.find_one({"room_code": code})
        if room is None:
            raise HTTPException(status_code=404, detail="Room not found.")
        raise HTTPException(status_code=409, detail="This room has expired or is already claimed.")
    await require_chunks_collection().update_many({"room_code": code}, {"$unset": {"expires_at": ""}})
    return _room_payload(claimed)


@router.post("/{room_code}/join")
async def join_room(room_code: str, payload: JoinRoomRequest, request: Request, user: dict | None = Depends(current_user)):
    code = room_code.upper()
    if not _ROOM_CODE_PATTERN.fullmatch(code):
        raise HTTPException(status_code=422, detail="Room code must contain 6 letters or numbers.")
    await enforce_rate_limit(request, "room-join", limit=20, window_seconds=60, subject=user["id"] if user else None)
    rooms = _rooms()
    room = await rooms.find_one({"room_code": code})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found. Check the code and try again.")
    if room.get("expires_at") and room["expires_at"] <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This room has expired.")

    now = datetime.now(timezone.utc)
    existing_user = any(item.get("email", "").lower() == str(payload.email).lower() for item in room.get("member_details", []))
    update = {"$addToSet": {"members": payload.display_name}}
    if not existing_user:
        update["$push"] = {"member_details": {"display_name": payload.display_name, "email": str(payload.email), "joined_at": now}}
    await rooms.update_one({"room_code": code}, update)
    room = await rooms.find_one({"room_code": code})
    if not existing_user:
        await redis_service.publish_room_event(code, "member_joined", {"display_name": payload.display_name})
    return _room_payload(room)


@router.get("/{room_code}")
async def get_room(room_code: str, request: Request):
    code = room_code.upper()
    await enforce_rate_limit(request, "room-read", limit=60, window_seconds=60, scope=code)
    room = await _rooms().find_one({"room_code": code})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")
    if room.get("expires_at") and room["expires_at"] <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This room has expired.")
    return _room_payload(room)


@router.get("/{room_code}/events")
async def room_events(room_code: str, request: Request):
    code = room_code.upper()
    await enforce_rate_limit(request, "room-events", limit=30, window_seconds=60, scope=code)
    room = await _rooms().find_one({"room_code": code}, {"_id": 0, "expires_at": 1})
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")
    if room.get("expires_at") and room["expires_at"] <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This room has expired.")
    if redis_service.redis_client is None:
        raise HTTPException(status_code=503, detail="Room events require UPSTASH_REDIS_URL.")

    async def event_stream() -> AsyncIterator[str]:
        pubsub = redis_service.redis_client.pubsub()
        try:
            await pubsub.subscribe(f"room:{code}")
            yield f"data: {json.dumps({'type': 'connected', 'data': {'room_code': code}})}\n\n"
            while not await request.is_disconnected():
                message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=15)
                if message and message.get("type") == "message":
                    yield f"data: {message['data']}\n\n"
                else:
                    yield ": keep-alive\n\n"
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("SSE stream failed for room %s", code)
        finally:
            await pubsub.unsubscribe(f"room:{code}")
            await pubsub.aclose()

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no",
    })
