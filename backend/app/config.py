from functools import lru_cache
import base64
from urllib.parse import urlparse, urlunparse

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    mongodb_uri: str | None = None
    mongodb_database: str = "folio_rag"
    upstash_redis_url: str | None = None
    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    cohere_api_key: str | None = None
    cohere_embedding_model: str = "embed-english-light-v3.0"
    embedding_dimension: int = 384
    cors_origins: str = "http://localhost:5173"
    max_upload_bytes: int = Field(default=20 * 1024 * 1024, gt=0)
    room_max_files: int = Field(default=10, gt=0)
    room_max_storage_bytes: int = Field(default=100 * 1024 * 1024, gt=0)
    room_max_queued_uploads: int = Field(default=3, gt=0)
    max_concurrent_uploads: int = Field(default=5, gt=0)
    max_concurrent_ingestions: int = Field(default=2, gt=0)
    max_concurrent_questions: int = Field(default=4, gt=0)
    max_concurrent_questions_per_room: int = Field(default=2, gt=0)
    room_limit: int = 10
    anonymous_room_ttl_hours: int = 3
    clerk_publishable_key: str | None = None
    clerk_issuer_url: str | None = None
    clerk_jwks_url: str | None = None
    clerk_authorized_parties: str = "http://localhost:5173"
    chunk_size: int = 700
    chunk_overlap: int = 100
    vector_index_name: str = "vector_index"
    vector_search_limit: int = 5
    vector_num_candidates: int = 50

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def allowed_clerk_parties(self) -> list[str]:
        return [party.strip() for party in self.clerk_authorized_parties.split(",") if party.strip()]

    @property
    def clerk_frontend_api_url(self) -> str | None:
        """Derive Clerk's FAPI URL from the public key when explicit URLs aren't set."""
        key = self.clerk_publishable_key or ""
        if not key.startswith(("pk_test_", "pk_live_")):
            return None
        encoded = key.split("_", 2)[2].split("$", 1)[0]
        try:
            decoded = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)).decode("utf-8")
        except (ValueError, UnicodeDecodeError):
            return None
        decoded = decoded.rstrip("$")
        parsed = urlparse(decoded if "://" in decoded else f"https://{decoded}")
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            return None
        return urlunparse(("https", parsed.netloc, "", "", "", ""))

    @property
    def resolved_clerk_issuer_url(self) -> str | None:
        return self.clerk_issuer_url or self.clerk_frontend_api_url

    @property
    def resolved_clerk_jwks_url(self) -> str | None:
        return self.clerk_jwks_url or (
            f"{self.clerk_frontend_api_url}/.well-known/jwks.json" if self.clerk_frontend_api_url else None
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
