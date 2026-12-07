from functools import lru_cache

from app.config import get_settings


@lru_cache(maxsize=1)
def _model():
    from fastembed import TextEmbedding

    return TextEmbedding(model_name=get_settings().embedding_model)


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generate local 384-dimensional vectors with FastEmbed."""
    if not texts:
        return []
    vectors = _model().embed(texts)
    return [vector.tolist() for vector in vectors]


def embed_query(text: str) -> list[float]:
    vectors = embed_texts([text])
    return vectors[0]
