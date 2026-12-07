from app.config import get_settings
from app.database import require_chunks_collection


async def find_room_context(room_code: str, query_vector: list[float]) -> list[dict]:
    """Atlas vector search always includes room_code as a mandatory tenant filter."""
    settings = get_settings()
    chunks = require_chunks_collection()
    pipeline = [
        {
            "$vectorSearch": {
                "index": settings.vector_index_name,
                "path": "embedding",
                "queryVector": query_vector,
                "numCandidates": settings.vector_num_candidates,
                "limit": settings.vector_search_limit,
                "filter": {"room_code": room_code},
            }
        },
        {
            "$project": {
                "_id": 0,
                "room_code": 1,
                "file_name": 1,
                "page": 1,
                "text": 1,
                "score": {"$meta": "vectorSearchScore"},
            }
        },
    ]
    cursor = await chunks.aggregate(pipeline)
    return await cursor.to_list(length=settings.vector_search_limit)
