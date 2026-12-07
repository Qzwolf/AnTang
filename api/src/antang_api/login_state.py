from hashlib import sha256
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from antang_api.java_middleware import middleware_call
from antang_api.security import access_token_expires_in
from antang_api.settings import settings

LoginState = Literal["active", "revoked", "missing"]


class _SessionState(BaseModel):
    state: LoginState


class _RateLimit(BaseModel):
    retry_after: int = Field(ge=0, le=60)


async def cached_login_state(session_id: UUID) -> LoginState | None:
    if not settings.java_session_state_enabled:
        return None
    result = await middleware_call("GET", f"login-sessions/{session_id}", _SessionState)
    return result.state if result else None


async def cache_login_state(
    *,
    active: UUID | None = None,
    revoked: UUID | None = None,
) -> None:
    if settings.java_session_state_enabled:
        await middleware_call(
            "PUT",
            "login-sessions",
            body={
                "active": str(active) if active else None,
                "revoked": str(revoked) if revoked else None,
                "ttl_seconds": access_token_expires_in(),
            },
        )


async def login_retry_after(username: str, client_host: str) -> int:
    if not settings.java_login_rate_limit_enabled:
        return 0
    bucket = sha256(f"{username.casefold()}\0{client_host}".encode()).hexdigest()
    result = await middleware_call(
        "POST", "login-rate-limit", _RateLimit, body={"bucket": bucket}
    )
    return result.retry_after if result else 0
