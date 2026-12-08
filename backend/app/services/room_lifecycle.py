import asyncio
import logging
from datetime import datetime, timezone

from app.database import require_chunks_collection, require_rooms_collection, require_source_files_bucket
from app.redis_client import publish_room_event

logger = logging.getLogger(__name__)


async def purge_expired_upload_files(now: datetime | None = None) -> int:
    """Remove source PDFs whose anonymous room expired, preserving claimed queued rooms."""
    now = now or datetime.now(timezone.utc)
    try:
        bucket = require_source_files_bucket()
        rooms = require_rooms_collection()
    except RuntimeError:
        return 0

    expired_count = 0
    cursor = bucket.find({"metadata.expires_at": {"$lte": now}})
    async for stored_file in cursor:
        metadata = stored_file.get("metadata") or {}
        room_code = metadata.get("room_code")
        file_id = metadata.get("file_id")
        if not room_code or not file_id:
            continue
        # A guest may claim a room while its PDF is still queued. Keep that
        # file available to the worker after the original guest expiry time.
        pending_claimed_room = await rooms.find_one({
            "room_code": room_code,
            "$or": [{"expires_at": {"$exists": False}}, {"expires_at": None}],
            "uploaded_files": {"$elemMatch": {"id": file_id, "status": {"$in": ["queued", "processing"]}}},
        }, {"_id": 1})
        if pending_claimed_room is not None:
            continue
        await bucket.delete(stored_file["_id"])
        expired_count += 1
    return expired_count


async def expire_due_rooms(now: datetime | None = None) -> int:
    """Cascade-delete room chunks before deleting expired room metadata."""
    now = now or datetime.now(timezone.utc)
    rooms = require_rooms_collection()
    chunks = require_chunks_collection()
    cursor = rooms.find({"expires_at": {"$lte": now}}, {"room_code": 1, "expires_at": 1})
    due_rooms = await cursor.to_list(length=None)
    for room in due_rooms:
        code = room["room_code"]
        await chunks.delete_many({"room_code": code})
        await publish_room_event(code, "room_expired", {"room_code": code, "expires_at": room["expires_at"]})
        await rooms.delete_one({"room_code": code, "expires_at": {"$lte": now}})
    return len(due_rooms)


async def room_lifecycle_loop() -> None:
    """Keep room chunks and pending uploads in sync with expiry, alongside TTL indexes."""
    while True:
        try:
            await expire_due_rooms()
        except RuntimeError:
            # MongoDB is optional while developing without configured services.
            pass
        except Exception:
            logger.exception("Could not cascade-delete expired rooms")
        try:
            await purge_expired_upload_files()
        except Exception:
            logger.exception("Could not purge expired temporary PDFs")
        await asyncio.sleep(30)
