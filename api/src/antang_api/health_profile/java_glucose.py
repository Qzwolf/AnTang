from asyncio import timeout
from datetime import datetime
from typing import Literal
from uuid import UUID

import httpx
from loguru import logger
from pydantic import BaseModel, TypeAdapter, ValidationError

from antang_api.models.user import User
from antang_api.schemas.glucose import (
    GlucoseReadingCreate,
    GlucoseReadingResponse,
    GlucoseSummaryResponse,
)
from antang_api.settings import settings

JAVA_GLUCOSE_READINGS = TypeAdapter(list[GlucoseReadingResponse])
JAVA_GLUCOSE_SUMMARY = TypeAdapter(GlucoseSummaryResponse)
JAVA_GLUCOSE_CREATED = TypeAdapter(GlucoseReadingResponse)


class GlucoseRevocation(BaseModel):
    revoked: bool


JAVA_GLUCOSE_REVOKED = TypeAdapter(GlucoseRevocation)


def java_glucose_enabled() -> bool:
    return bool(settings.java_api_base_url.strip().rstrip("/"))


async def query_java_glucose[T](
    *,
    patient: User,
    days: int,
    response_type: TypeAdapter[T],
    summary: bool = False,
) -> T | None:
    return await _request(
        "GET",
        "/summary" if summary else "",
        patient,
        response_type,
        params={"days": days},
    )


async def create_java_glucose(
    patient: User, reading_id: UUID, payload: GlucoseReadingCreate
) -> GlucoseReadingResponse | None:
    return await _request(
        "POST",
        "",
        patient,
        JAVA_GLUCOSE_CREATED,
        body={**payload.model_dump(mode="json"), "reading_id": str(reading_id)},
    )


async def revoke_java_glucose(
    patient: User, reading_id: UUID, revoked_at: datetime
) -> GlucoseRevocation | None:
    return await _request(
        "DELETE",
        f"/{reading_id}",
        patient,
        JAVA_GLUCOSE_REVOKED,
        params={"revokedAt": revoked_at.isoformat()},
    )


async def _request[T](
    method: Literal["GET", "POST", "DELETE"],
    suffix: str,
    patient: User,
    response_type: TypeAdapter[T],
    *,
    params: dict[str, int | str] | None = None,
    body: dict[str, object] | None = None,
) -> T | None:
    base_url = settings.java_api_base_url.strip().rstrip("/")
    if not base_url:
        return None
    try:
        async with timeout(2), httpx.AsyncClient(trust_env=False) as client:
            response = await client.request(
                method,
                f"{base_url}/internal/glucose-readings{suffix}",
                params=params,
                json=body,
                headers={
                    "X-Internal-Token": settings.java_api_internal_token.get_secret_value(),
                    "X-Patient-Id": str(patient.id),
                    "X-User-Role": patient.role.value,
                },
            )
            response.raise_for_status()
            return response_type.validate_json(response.content)
    except (httpx.HTTPError, httpx.InvalidURL, TimeoutError, ValidationError) as exc:
        logger.warning(
            "Java glucose {} failed ({}); using the Python implementation",
            method,
            type(exc).__name__,
        )
        return None
