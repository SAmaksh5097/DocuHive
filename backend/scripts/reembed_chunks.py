"""Recreate stored chunk vectors with the configured embedding model.

Run from the backend directory after setting MONGODB_URI and COHERE_API_KEY:
    python scripts/reembed_chunks.py
"""

import asyncio
import logging

from pymongo import UpdateOne

from app.config import get_settings
from app.database import close_database, connect_database, require_chunks_collection
from app.services.embeddings import embed_texts

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)
BATCH_SIZE = 64


async def reembed_chunks() -> None:
    settings = get_settings()
    if not settings.cohere_api_key:
        raise RuntimeError("Set COHERE_API_KEY in backend/.env before running this migration.")
    if not settings.mongodb_uri:
        raise RuntimeError("Set MONGODB_URI in backend/.env before running this migration.")
    if not await connect_database():
        raise RuntimeError("Could not connect to MongoDB.")

    chunks = require_chunks_collection()
    cursor = chunks.find({}, {"_id": 1, "text": 1}).batch_size(BATCH_SIZE)
    batch: list[dict] = []
    updated = 0

    async def write_batch(documents: list[dict]) -> int:
        texts = [document["text"] for document in documents]
        vectors = await asyncio.to_thread(embed_texts, texts)
        if len(vectors) != len(documents):
            raise RuntimeError("Cohere returned an unexpected number of vectors.")
        if any(len(vector) != settings.embedding_dimension for vector in vectors):
            raise RuntimeError(
                f"Expected {settings.embedding_dimension}-dimensional embeddings from "
                f"{settings.cohere_embedding_model}."
            )
        operations = [
            UpdateOne(
                {"_id": document["_id"]},
                {"$set": {
                    "embedding": vector,
                    "embedding_model": settings.cohere_embedding_model,
                }},
            )
            for document, vector in zip(documents, vectors, strict=True)
        ]
        result = await chunks.bulk_write(operations, ordered=False)
        return result.modified_count

    try:
        async for document in cursor:
            if not isinstance(document.get("text"), str) or not document["text"].strip():
                logger.warning("Skipping chunk %s because it has no text", document["_id"])
                continue
            batch.append(document)
            if len(batch) >= BATCH_SIZE:
                updated += await write_batch(batch)
                batch.clear()
                logger.info("Updated %s chunks", updated)
        if batch:
            updated += await write_batch(batch)
        logger.info("Finished re-embedding chunks with %s; modified %s chunks", settings.cohere_embedding_model, updated)
    finally:
        await close_database()


if __name__ == "__main__":
    asyncio.run(reembed_chunks())
