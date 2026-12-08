from datetime import timedelta, timezone

from gridfs import AsyncGridFSBucket
from pymongo import AsyncMongoClient
from pymongo.asynchronous.collection import AsyncCollection

from app.config import get_settings

client: AsyncMongoClient | None = None
database = None
rooms_collection: AsyncCollection | None = None
chunks_collection: AsyncCollection | None = None
source_files_bucket: AsyncGridFSBucket | None = None


async def connect_database() -> bool:
    """Connect and prepare standard indexes; Atlas vector index is configured separately."""
    global client, database, rooms_collection, chunks_collection, source_files_bucket
    settings = get_settings()
    if not settings.mongodb_uri:
        return False

    client = AsyncMongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000, tz_aware=True)
    await client.admin.command("ping")
    database = client[settings.mongodb_database]
    rooms_collection = database["rooms"]
    chunks_collection = database["chunks"]
    source_files_bucket = AsyncGridFSBucket(database, bucket_name="source_pdfs")
    await rooms_collection.create_index("room_code", unique=True)
    await rooms_collection.create_index("created_at")
    await rooms_collection.create_index("expires_at", expireAfterSeconds=0, name="room_expiry_ttl")
    await chunks_collection.create_index([("room_code", 1), ("file_id", 1)])
    await chunks_collection.create_index("expires_at", expireAfterSeconds=0, name="chunk_expiry_ttl")

    # Backfill rooms created before anonymous room expiry was introduced.
    legacy_rooms = rooms_collection.find(
        {"expires_at": {"$exists": False}, "created_at": {"$type": "date"}},
        {"room_code": 1, "created_at": 1},
    )
    async for room in legacy_rooms:
        created_at = room["created_at"]
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        expires_at = created_at + timedelta(hours=settings.anonymous_room_ttl_hours)
        await rooms_collection.update_one(
            {"room_code": room["room_code"], "expires_at": {"$exists": False}},
            {"$set": {"expires_at": expires_at, "access_mode": "anonymous", "owner_id": None}},
        )
        await chunks_collection.update_many(
            {"room_code": room["room_code"], "expires_at": {"$exists": False}},
            {"$set": {"expires_at": expires_at}},
        )
    return True


async def close_database() -> None:
    global client, database, rooms_collection, chunks_collection, source_files_bucket
    if client is not None:
        await client.close()
    client = None
    database = None
    rooms_collection = None
    chunks_collection = None
    source_files_bucket = None


def require_rooms_collection() -> AsyncCollection:
    if rooms_collection is None:
        raise RuntimeError("MongoDB is not configured. Set MONGODB_URI in backend/.env.")
    return rooms_collection


def require_chunks_collection() -> AsyncCollection:
    if chunks_collection is None:
        raise RuntimeError("MongoDB is not configured. Set MONGODB_URI in backend/.env.")
    return chunks_collection


def require_source_files_bucket() -> AsyncGridFSBucket:
    if source_files_bucket is None:
        raise RuntimeError("MongoDB is not configured. Set MONGODB_URI in backend/.env.")
    return source_files_bucket
