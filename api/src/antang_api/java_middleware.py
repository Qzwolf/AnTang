from asyncio import timeout
from typing import Literal

import httpx
from pydantic import BaseModel, ValidationError

from antang_api.settings import settings


async def middleware_call[T: BaseModel](
    method: Literal["GET", "PUT", "POST"],
    path: str,
    model: type[T] | None = None,
    *,
    body: dict[str, object] | None = None,
) -> T | None:
    base = settings.java_api_base_url.strip().rstrip("/")
    try:
        async with timeout(0.3), httpx.AsyncClient(trust_env=False) as client:
            response = await client.request(
                method,
                f"{base}/internal/{path}",
                headers={
                    "X-Internal-Token": settings.java_api_internal_token.get_secret_value()
                },
                json=body,
            )
            response.raise_for_status()
            if model is not None:
                return model.model_validate_json(response.content)
    except (httpx.HTTPError, httpx.InvalidURL, TimeoutError, ValidationError):
        # These Redis-backed features degrade to the current PostgreSQL/API behavior.
        return None
    return None
