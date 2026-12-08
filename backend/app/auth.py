from functools import lru_cache
import logging
from urllib.parse import urlparse

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

from app.config import get_settings

_bearer = HTTPBearer(auto_error=False)
logger = logging.getLogger(__name__)


def _allowed_party(party: str, allowed_parties: list[str]) -> bool:
    if party in allowed_parties:
        return True
    # Vite may select another port when 5173 is occupied. Keep this fallback
    # limited to HTTP loopback origins; production origins must match exactly.
    candidate = urlparse(party)
    if candidate.scheme != "http" or candidate.hostname not in {"localhost", "127.0.0.1"}:
        return False
    return any(
        (configured := urlparse(origin)).scheme == "http"
        and configured.hostname in {"localhost", "127.0.0.1"}
        for origin in allowed_parties
    )


@lru_cache(maxsize=1)
def _jwks_client() -> PyJWKClient:
    url = get_settings().resolved_clerk_jwks_url
    if not url:
        raise RuntimeError("Clerk is not configured. Set CLERK_PUBLISHABLE_KEY in backend/.env.")
    return PyJWKClient(url, cache_keys=True)


async def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> dict | None:
    if credentials is None:
        return None
    settings = get_settings()
    if not settings.resolved_clerk_jwks_url or not settings.resolved_clerk_issuer_url:
        raise HTTPException(status_code=503, detail="Clerk authentication is not configured on the server.")
    try:
        key = _jwks_client().get_signing_key_from_jwt(credentials.credentials).key
        claims = jwt.decode(
            credentials.credentials,
            key,
            algorithms=["RS256"],
            issuer=settings.resolved_clerk_issuer_url,
            options={"verify_aud": False},
        )
        party = claims.get("azp")
        if party and not _allowed_party(party, settings.allowed_clerk_parties):
            raise jwt.InvalidTokenError("Token was issued for an untrusted application origin.")
        if not claims.get("sub"):
            raise jwt.InvalidTokenError("Token is missing a user subject.")
        return {"id": claims["sub"], "session_id": claims.get("sid")}
    except Exception as exc:
        logger.warning("Clerk session verification rejected a token (%s): %s", type(exc).__name__, exc)
        raise HTTPException(status_code=401, detail="The sign-in session is invalid or expired.") from exc


async def require_user(user: dict | None = Depends(current_user)) -> dict:
    if user is None:
        raise HTTPException(status_code=401, detail="Sign in to use this feature.")
    return user
