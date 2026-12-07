from asyncio import timeout
from typing import Literal
from uuid import UUID

import httpx
from fastapi import HTTPException
from loguru import logger
from pydantic import BaseModel, ValidationError

from antang_api.schemas.auth import TokenPair, UserResponse
from antang_api.settings import settings


class JavaSessionChange(BaseModel):
    tokens: TokenPair | None
    user: UserResponse | None
    active_session_id: UUID | None
    revoked_session_id: UUID | None


class _BusinessError(BaseModel):
    detail: str


async def java_business_call[T: BaseModel](
    method: Literal["GET", "POST", "PATCH", "DELETE"],
    path: str,
    model: type[T] | None = None,
    *,
    body: dict[str, object] | None = None,
    actor_id: UUID | None = None,
    params: dict[str, str | int] | None = None,
    fallback_on_unavailable: bool = False,
) -> T | None:
    base = settings.java_api_base_url.strip().rstrip("/")
    headers = {
        "X-Internal-Token": settings.java_api_internal_token.get_secret_value(),
        "X-Emit-Login-Event": str(settings.java_login_events_enabled).lower(),
    }
    if actor_id is not None:
        headers["X-Actor-Id"] = str(actor_id)
    try:
        async with timeout(8), httpx.AsyncClient(trust_env=False) as client:
            response = await client.request(
                method,
                f"{base}/internal/business/{path}",
                headers=headers,
                json=body,
                params=params,
            )
        if response.status_code in (401, 403, 404, 409, 429):
            error = _BusinessError.model_validate_json(response.content)
            raise HTTPException(
                response.status_code,
                error.detail,
                headers={"WWW-Authenticate": "Bearer"}
                if response.status_code == 401
                else None,
            )
        response.raise_for_status()
        if model is not None:
            return model.model_validate_json(response.content)
    except (httpx.HTTPError, httpx.InvalidURL, TimeoutError, ValidationError) as error:
        logger.warning("Java business request failed ({})", type(error).__name__)
        if fallback_on_unavailable:
            return None
        # The Java transaction may already have committed, so do not replay it in Python.
        raise HTTPException(503, "业务服务暂时不可用，请稍后重试") from error
    return None
