from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    mongodb_uri: str | None = None
    mongodb_database: str = "folio_rag"
    upstash_redis_url: str | None = None
    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dimension: int = 384
    cors_origins: str = "http://localhost:5173"
    upload_dir: str = "temp_uploads"
    max_upload_bytes: int = 20 * 1024 * 1024
    room_limit: int = 10
    anonymous_room_ttl_hours: int = 3
    chunk_size: int = 700
    chunk_overlap: int = 100
    vector_index_name: str = "vector_index"
    vector_search_limit: int = 5
    vector_num_candidates: int = 50

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
