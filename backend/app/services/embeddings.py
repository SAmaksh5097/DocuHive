from functools import lru_cache
from pathlib import Path
from tempfile import gettempdir

from app.config import get_settings


@lru_cache(maxsize=1)
def _model():
    from fastembed import TextEmbedding

    settings = get_settings()
    cache_dir = Path(settings.fastembed_cache_dir or Path(gettempdir()) / "docuhive-fastembed")
    cache_dir.mkdir(parents=True, exist_ok=True)
    return TextEmbedding(model_name=settings.embedding_model, cache_dir=str(cache_dir))


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generate local 384-dimensional vectors with FastEmbed."""
    if not texts:
        return []
    vectors = _model().embed(texts)
    return [vector.tolist() for vector in vectors]


def embed_query(text: str) -> list[float]:
    vectors = embed_texts([text])
    return vectors[0]
