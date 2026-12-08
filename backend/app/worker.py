import asyncio
import tempfile
import logging
from datetime import datetime, timezone
from pathlib import Path

from arq.connections import RedisSettings
from gridfs.errors import NoFile

from app.config import get_settings
from app.database import close_database, connect_database, require_chunks_collection, require_rooms_collection, require_source_files_bucket
from app.redis_client import close_redis, connect_redis, publish_room_event
from app.request_limits import release_slot, try_acquire_slot
from app.services.embeddings import embed_texts
from app.services.pdf_parser import extract_pdf_chunks
from app.services.room_lifecycle import room_lifecycle_loop

logger = logging.getLogger(__name__)


async def process_pdf_job(ctx: dict, room_code: str, file_id: str, file_ref: str, file_name: str) -> None:
    rooms = require_rooms_collection()
    chunks_collection = require_chunks_collection()
    local_pdf_path: Path | None = None
    gridfs_file_id = file_ref.removeprefix("gridfs:") if file_ref.startswith("gridfs:") else None
    delete_source_file = False
    settings = get_settings()
    ingestion_lease = None
    while ingestion_lease is None:
        ingestion_lease = await try_acquire_slot(
            "pdf-ingestion", settings.max_concurrent_ingestions, lease_seconds=720,
        )
        if ingestion_lease is None:
            await asyncio.sleep(2)
    try:
        room = await rooms.find_one({
            "room_code": room_code,
            "uploaded_files": {"$elemMatch": {"id": file_id, "status": {"$ne": "deleting"}}},
        }, {"_id": 0, "expires_at": 1})
        if room is None or (room.get("expires_at") is not None and room["expires_at"] <= datetime.now(timezone.utc)):
            logger.info("Skipping PDF job for expired room or deleted document %s/%s", room_code, file_id)
            delete_source_file = True
            return
        expires_at = room.get("expires_at")
        await rooms.update_one(
            {"room_code": room_code, "uploaded_files.id": file_id},
            {"$set": {"uploaded_files.$.status": "processing", "uploaded_files.$.started_at": datetime.now(timezone.utc)}},
        )
        await publish_room_event(room_code, "file_processing", {"file_id": file_id, "file_name": file_name, "status": "processing"})

        if gridfs_file_id:
            local_file = tempfile.NamedTemporaryFile(prefix="docuhive-", suffix=".pdf", delete=False)
            local_pdf_path = Path(local_file.name)
            try:
                await require_source_files_bucket().download_to_stream(gridfs_file_id, local_file)
            finally:
                local_file.close()
        else:
            # Accept pre-GridFS queued jobs during rollout when their old path
            # happens to be visible to this worker instance.
            local_pdf_path = Path(file_ref)
            if not local_pdf_path.is_file():
                raise FileNotFoundError(f"Queued PDF is unavailable to this worker: {file_ref}")

        parsed = await asyncio.to_thread(extract_pdf_chunks, local_pdf_path)
        vectors = await asyncio.to_thread(embed_texts, [chunk["text"] for chunk in parsed])
        if len(vectors) != len(parsed):
            raise RuntimeError("The embedding service returned an unexpected number of vectors.")
        dimension = get_settings().embedding_dimension
        if any(len(vector) != dimension for vector in vectors):
            raise RuntimeError(f"Embedding model must return {dimension}-dimensional vectors.")

        # Do not let a long-running ingestion recreate chunks after room expiry.
        active_room = await rooms.find_one({
            "room_code": room_code,
            "$or": [{"expires_at": {"$gt": datetime.now(timezone.utc)}}, {"expires_at": {"$exists": False}}, {"expires_at": None}],
            "uploaded_files": {"$elemMatch": {"id": file_id, "status": {"$ne": "deleting"}}},
        }, {"_id": 0, "room_code": 1, "expires_at": 1})
        if active_room is None:
            logger.info("Discarding processed PDF because room %s or document %s was deleted", room_code, file_id)
            delete_source_file = True
            return
        expires_at = active_room.get("expires_at")

        now = datetime.now(timezone.utc)
        documents = [
            {
                "room_code": room_code,
                "file_id": file_id,
                "file_name": file_name,
                "page": chunk["page"],
                "text": chunk["text"],
                "embedding": vector,
                "embedding_model": settings.cohere_embedding_model,
                "created_at": now,
                **({"expires_at": expires_at} if expires_at else {}),
            }
            for chunk, vector in zip(parsed, vectors, strict=True)
        ]
        await chunks_collection.insert_many(documents)
        # Reconcile a claim or expiry that happened while chunks were inserted.
        latest_room = await rooms.find_one({"room_code": room_code}, {"_id": 0, "expires_at": 1})
        if latest_room is None:
            await chunks_collection.delete_many({"room_code": room_code, "file_id": file_id})
            delete_source_file = True
            return
        if latest_room.get("expires_at") is None:
            await chunks_collection.update_many({"room_code": room_code, "file_id": file_id}, {"$unset": {"expires_at": ""}})
        completed = await rooms.update_one(
            {
                "room_code": room_code,
                "uploaded_files": {"$elemMatch": {"id": file_id, "status": {"$ne": "deleting"}}},
            },
            {"$set": {
                "uploaded_files.$.status": "completed",
                "uploaded_files.$.chunk_count": len(documents),
                "uploaded_files.$.completed_at": datetime.now(timezone.utc),
            }},
        )
        if not completed.matched_count:
            await chunks_collection.delete_many({"room_code": room_code, "file_id": file_id})
            logger.info("Discarded chunks because document %s was deleted during ingestion", file_id)
            delete_source_file = True
            return
        await publish_room_event(room_code, "file_completed", {"file_id": file_id, "file_name": file_name, "status": "completed", "chunk_count": len(documents)})
        logger.info("Indexed %s chunks from %s for room %s", len(documents), file_name, room_code)
        delete_source_file = True
    except Exception as exc:
        logger.exception("PDF processing failed for %s in room %s", file_name, room_code)
        await chunks_collection.delete_many({"room_code": room_code, "file_id": file_id})
        await rooms.update_one(
            {"room_code": room_code, "uploaded_files.id": file_id},
            {"$set": {
                "uploaded_files.$.status": "failed",
                "uploaded_files.$.error": str(exc)[:500],
                "uploaded_files.$.failed_at": datetime.now(timezone.utc),
            }},
        )
        await publish_room_event(room_code, "file_failed", {"file_id": file_id, "file_name": file_name, "status": "failed", "error": str(exc)[:300]})
        raise
    finally:
        try:
            if local_pdf_path is not None:
                await asyncio.to_thread(local_pdf_path.unlink, missing_ok=True)
            if gridfs_file_id and delete_source_file:
                try:
                    await require_source_files_bucket().delete(gridfs_file_id)
                except NoFile:
                    pass
        finally:
            await release_slot(ingestion_lease)


async def worker_startup(ctx: dict) -> None:
    if not await connect_database():
        raise RuntimeError("Worker requires MONGODB_URI in backend/.env.")
    try:
        connected = await connect_redis(with_arq_pool=False)
    except Exception:
        await close_redis()
        await close_database()
        raise
    if not connected:
        await close_database()
        raise RuntimeError("Worker requires UPSTASH_REDIS_URL in backend/.env.")
    ctx["room_lifecycle_task"] = asyncio.create_task(room_lifecycle_loop(), name="room-lifecycle")


async def worker_shutdown(ctx: dict) -> None:
    lifecycle_task = ctx.get("room_lifecycle_task")
    if lifecycle_task is not None:
        lifecycle_task.cancel()
        try:
            await lifecycle_task
        except asyncio.CancelledError:
            pass
    await close_redis()
    await close_database()


class WorkerSettings:
    functions = [process_pdf_job]
    on_startup = worker_startup
    on_shutdown = worker_shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().upstash_redis_url) if get_settings().upstash_redis_url else RedisSettings()
    max_jobs = get_settings().max_concurrent_ingestions
    job_timeout = 600
    keep_result = 60
