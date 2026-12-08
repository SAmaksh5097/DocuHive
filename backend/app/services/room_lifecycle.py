import asyncio
import logging
import re
from datetime import datetime, timezone
from pathlib import Path

from app.config import get_settings
from app.database import require_chunks_collection, require_rooms_collection
from app.redis_client import publish_room_event

logger = logging.getLogger(__name__)
_EXPIRY_FILE = re.compile(r"^([A-Z0-9]{6})_(\d{10})_([0-9a-f]{32})\.pdf$")


def _upload_dir() -> Path:
    path = Path(get_settings().upload_dir)
    return path if path.is_absolute() else Path(__file__).resolve().parents[2] / path


async def purge_expired_upload_files(now: datetime | None = None) -> int:
    """Remove queued temporary PDFs at their room's exact expiry time."""
    now = now or datetime.now(timezone.utc)
    directory = _upload_dir()
    if not directory.exists():
        return 0
    try:
        rooms = require_rooms_collection()
    except RuntimeError:
        rooms = None
    expired: list[Path] = []
    for path in directory.glob("*.pdf"):
        match = _EXPIRY_FILE.fullmatch(path.name)
        if not match or int(match.group(2)) > int(now.timestamp()):
            continue
        # A guest may claim a room while its PDF is still queued. Keep that
        # file available to the worker after the original guest expiry time.
        pending_claimed_room = await rooms.find_one({
            "room_code": match.group(1),
            "$or": [{"expires_at": {"$exists": False}}, {"expires_at": None}],
            "uploaded_files": {"$elemMatch": {"id": match.group(3), "status": {"$in": ["queued", "processing"]}}},
        }, {"_id": 1}) if rooms is not None else None
        if pending_claimed_room is None:
            expired.append(path)
    for path in expired:
        await asyncio.to_thread(path.unlink, missing_ok=True)
    return len(expired)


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
