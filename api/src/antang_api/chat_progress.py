from uuid import UUID

from pydantic import BaseModel

from antang_api.java_middleware import middleware_call
from antang_api.models import AgentRunStatus
from antang_api.schemas.chat import ActivityPhase
from antang_api.settings import settings


class ChatRunProgress(BaseModel):
    run_id: UUID
    status: AgentRunStatus
    phase: ActivityPhase | None = None


class _CachedProgress(BaseModel):
    status: AgentRunStatus
    phase: ActivityPhase | None = None


async def cache_chat_progress(
    run_id: UUID, status: AgentRunStatus, phase: ActivityPhase | None = None
) -> None:
    if settings.java_chat_progress_enabled:
        await middleware_call(
            "PUT",
            f"chat-progress/{run_id}",
            body={"status": status.value, "phase": phase},
        )


async def chat_phase(run_id: UUID) -> ActivityPhase | None:
    if settings.java_chat_progress_enabled:
        cached = await middleware_call("GET", f"chat-progress/{run_id}", _CachedProgress)
        if cached and cached.status == AgentRunStatus.RUNNING:
            return cached.phase
    return None
