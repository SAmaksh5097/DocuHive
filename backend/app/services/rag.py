import asyncio
import logging
import time

from app.services.embeddings import embed_query
from app.services.llm import answer_from_context
from app.services.vector_search import find_room_context

logger = logging.getLogger(__name__)


async def answer_room_question(room_code: str, question: str) -> dict:
    started_at = time.perf_counter()
    vector = await asyncio.to_thread(embed_query, question)
    embedded_at = time.perf_counter()
    logger.info("Room question stage=embedding room=%s duration_seconds=%.2f", room_code, embedded_at - started_at)
    context = await find_room_context(room_code, vector)
    searched_at = time.perf_counter()
    logger.info("Room question stage=vector_search room=%s duration_seconds=%.2f", room_code, searched_at - embedded_at)
    answer = await answer_from_context(question, context)
    answered_at = time.perf_counter()
    logger.info("Room question stage=llm room=%s duration_seconds=%.2f", room_code, answered_at - searched_at)
    sources = []
    seen = set()
    for item in context:
        key = (item.get("file_name"), item.get("page"))
        if key in seen:
            continue
        seen.add(key)
        sources.append({"file_name": key[0], "filename": key[0], "page": key[1], "score": item.get("score")})
    return {"answer": answer, "sources": sources}
