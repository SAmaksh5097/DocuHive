import asyncio
import hashlib
import logging
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass

from fastapi import HTTPException, Request

import app.redis_client as redis_service

logger = logging.getLogger(__name__)
_memory_windows: dict[str, tuple[int, float]] = {}
_memory_window_lock = asyncio.Lock()
_local_slots: dict[str, asyncio.Semaphore] = {}
_release_slot_script = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end"
_rate_limit_script = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('TTL',KEYS[1])}"


def _identity(request: Request, subject: str | None, scope: str | None) -> str:
    client_host = request.client.host if request.client else "unknown"
    raw = "|".join((subject or client_host, scope or ""))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


async def _memory_rate_count(key: str, window_seconds: int) -> tuple[int, int]:
    now = time.monotonic()
    async with _memory_window_lock:
        count, expires_at = _memory_windows.get(key, (0, now + window_seconds))
        if expires_at <= now:
            count, expires_at = 0, now + window_seconds
        count += 1
        _memory_windows[key] = (count, expires_at)
        if len(_memory_windows) > 10_000:
            for old_key, (_, expiry) in list(_memory_windows.items()):
                if expiry <= now:
                    _memory_windows.pop(old_key, None)
        return count, max(1, int(expires_at - now))


async def enforce_rate_limit(
    request: Request,
    bucket: str,
    *,
    limit: int,
    window_seconds: int,
    subject: str | None = None,
    scope: str | None = None,
) -> None:
    """Use an atomic Redis window when available, with a process-local fallback."""
    identity = _identity(request, subject, scope)
    key = f"docuhive:rate:{bucket}:{identity}"
    redis_client = redis_service.redis_client
    try:
        if redis_client is None:
            raise RuntimeError("Redis is not connected")
        count, ttl = await redis_client.eval(_rate_limit_script, 1, key, window_seconds)
        retry_after = max(1, int(ttl))
    except Exception as exc:
        logger.debug("Using local rate limit fallback for %s: %s", bucket, exc)
        count, retry_after = await _memory_rate_count(key, window_seconds)
    if count > limit:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait before trying again.",
            headers={"Retry-After": str(retry_after)},
        )


@dataclass
class SlotLease:
    key: str | None = None
    token: str | None = None
    semaphore: asyncio.Semaphore | None = None


async def try_acquire_slot(name: str, capacity: int, lease_seconds: int) -> SlotLease | None:
    redis_client = redis_service.redis_client
    if redis_client is not None:
        try:
            for index in range(capacity):
                key = f"docuhive:slot:{name}:{index}"
                token = uuid.uuid4().hex
                if await redis_client.set(key, token, ex=lease_seconds, nx=True):
                    return SlotLease(key=key, token=token)
            return None
        except Exception as exc:
            logger.warning("Redis concurrency limiter unavailable for %s; using local limit: %s", name, exc)

    semaphore = _local_slots.setdefault(name, asyncio.Semaphore(capacity))
    if semaphore.locked():
        return None
    await semaphore.acquire()
    return SlotLease(semaphore=semaphore)


async def release_slot(lease: SlotLease) -> None:
    if lease.key and lease.token and redis_service.redis_client is not None:
        try:
            await redis_service.redis_client.eval(_release_slot_script, 1, lease.key, lease.token)
        except Exception:
            logger.warning("Could not release Redis concurrency slot %s; it will expire automatically", lease.key)
    elif lease.semaphore is not None:
        lease.semaphore.release()


@asynccontextmanager
async def limited_concurrency(name: str, capacity: int, lease_seconds: int):
    lease = await try_acquire_slot(name, capacity, lease_seconds)
    if lease is None:
        raise HTTPException(
            status_code=429,
            detail="This service is busy. Please try again shortly.",
            headers={"Retry-After": "5"},
        )
    try:
        yield
    finally:
        await release_slot(lease)
