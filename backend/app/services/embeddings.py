from functools import lru_cache

from app.config import get_settings

@lru_cache(maxsize=1)
def _model():
    settings = get_settings()
    if not settings.cohere_api_key:
        raise RuntimeError("Cohere embeddings are not configured. Set COHERE_API_KEY.")

    from langchain_cohere import CohereEmbeddings

    return CohereEmbeddings(
        model=settings.cohere_embedding_model,
        cohere_api_key=settings.cohere_api_key,
    )


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generate document vectors with the configured Cohere embedding model."""
    if not texts:
        return []
    return _model().embed_documents(texts)


def embed_query(text: str) -> list[float]:
    return _model().embed_query(text)
