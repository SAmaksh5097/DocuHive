import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import close_database, connect_database
from app.redis_client import close_redis, connect_redis
from app.routes import rag, rooms
from app.services.room_lifecycle import room_lifecycle_loop

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.dependencies = {"mongodb": False, "redis": False, "llm": bool(settings.groq_api_key)}
    try:
        app.state.dependencies["mongodb"] = await connect_database()
    except Exception:
        logger.exception("MongoDB startup connection failed; database routes will return 503")
        await close_database()
    try:
        app.state.dependencies["redis"] = await connect_redis()
    except Exception:
        logger.exception("Upstash startup connection failed; queue and SSE routes will return 503")
        await close_redis()
    lifecycle_task = asyncio.create_task(room_lifecycle_loop(), name="room-lifecycle")
    yield
    lifecycle_task.cancel()
    try:
        await lifecycle_task
    except asyncio.CancelledError:
        pass
    await close_redis()
    await close_database()


settings = get_settings()
app = FastAPI(
    title="Folio RAG API",
    description="Collaborative rooms with PDF-grounded retrieval and chat.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)
app.include_router(rooms.router, prefix="/api")
app.include_router(rag.router, prefix="/api")


@app.get("/health", tags=["health"])
async def health():
    dependencies = getattr(app.state, "dependencies", {"mongodb": False, "redis": False, "llm": False})
    ready = all(dependencies.values())
    return {"status": "ok" if ready else "degraded", "dependencies": dependencies}
