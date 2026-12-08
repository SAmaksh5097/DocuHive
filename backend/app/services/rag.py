import asyncio

from app.services.embeddings import embed_query
from app.services.llm import answer_from_context
from app.services.vector_search import find_room_context


async def answer_room_question(room_code: str, question: str) -> dict:
    vector = await asyncio.to_thread(embed_query, question)
    context = await find_room_context(room_code, vector)
    answer = await answer_from_context(question, context)
    sources = []
    seen = set()
    for item in context:
        key = (item.get("file_name"), item.get("page"))
        if key in seen:
            continue
        seen.add(key)
        sources.append({"file_name": key[0], "filename": key[0], "page": key[1], "score": item.get("score")})
    return {"answer": answer, "sources": sources}
