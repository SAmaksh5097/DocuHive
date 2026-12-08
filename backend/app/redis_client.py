import json
import logging
from datetime import timedelta

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings
from redis.asyncio import Redis

from app.config import get_settings

logger = logging.getLogger(__name__)
redis_client: Redis | None = None
arq_pool: ArqRedis | None = None


async def connect_redis(*, with_arq_pool: bool = True) -> bool:
    global redis_client, arq_pool
    url = get_settings().upstash_redis_url
    if not url:
        return False
    redis_client = Redis.from_url(url, decode_responses=True, socket_connect_timeout=5)
    await redis_client.ping()
    if with_arq_pool:
        arq_pool = await create_pool(RedisSettings.from_dsn(url))
    return True


async def close_redis() -> None:
    global redis_client, arq_pool
    if arq_pool is not None:
        await arq_pool.aclose()
    if redis_client is not None:
        await redis_client.aclose()
    arq_pool = None
    redis_client = None


async def enqueue_pdf_job(*, room_code: str, file_id: str, file_name: str) -> str:
    if arq_pool is None:
        raise RuntimeError("Upstash Redis is not configured. Set UPSTASH_REDIS_URL in backend/.env.")
    # Queue retention must outlive the original guest expiry because the room
    # can be claimed while an upload is still waiting. The worker checks room
    # expiry when it starts and will discard jobs for expired guest rooms.
    options = {"_expires": timedelta(days=30)}
    job = await arq_pool.enqueue_job(
        "process_pdf_job", room_code, file_id, f"gridfs:{file_id}", file_name, **options,
    )
    if job is None:
        raise RuntimeError("The PDF processing job could not be queued.")
    return job.job_id


async def publish_room_event(room_code: str, event_type: str, data: dict) -> None:
    if redis_client is None:
        return
    channel = f"room:{room_code}"
    try:
        await redis_client.publish(channel, json.dumps({"type": event_type, "data": data}, default=str))
    except Exception:
        logger.exception("Could not publish room event for %s", room_code)
