"""Pull only a pointer to an approved invitation, never diary or chat contents."""

from datetime import datetime, timedelta
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.models import (
    AgentRun, AgentRunStatus, Conversation, Message, MessageRole, MessageStatus,
    ProactiveCareSettings, ProactiveCareTask, ProactiveCareTaskKind,
    ProactiveCareTaskStatus, PushDelivery, PushDeliveryStatus,
)
from antang_api.models.psychosocial import FearDiaryEntry
from antang_api.proactive_care.processor import _quiet_hours_end
from antang_api.proactive_care.push import INTERRUPTION_BUDGET


class DiaryInvitation(BaseModel):
    message_id: UUID
    conversation_id: UUID
    sent_at: datetime


async def latest_invitation(
    session: AsyncSession, user_id: UUID, now: datetime,
) -> DiaryInvitation | None:
    # The task's response_message_id is the patient's later reply, not the invitation.
    row = (await session.execute(
        select(Message.id, Message.conversation_id, Message.created_at, ProactiveCareTask)
        .select_from(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .join(AgentRun, AgentRun.result_message_id == Message.id)
        .join(ProactiveCareTask, ProactiveCareTask.id == AgentRun.trigger_care_task_id)
        .join(FearDiaryEntry, FearDiaryEntry.follow_up_task_id == ProactiveCareTask.id)
        .where(
            Message.user_id == user_id, Conversation.user_id == user_id,
            AgentRun.user_id == user_id, ProactiveCareTask.user_id == user_id,
            FearDiaryEntry.user_id == user_id, Conversation.kind == "care",
            AgentRun.parent_run_id.is_(None), AgentRun.status == AgentRunStatus.COMPLETED,
            Message.status == MessageStatus.COMPLETED, Message.role == MessageRole.ASSISTANT,
            Message.created_at > now - timedelta(hours=24),
            ProactiveCareTask.kind == ProactiveCareTaskKind.DIARY_FOLLOW_UP,
            ProactiveCareTask.status == ProactiveCareTaskStatus.COMPLETED,
            ProactiveCareTask.response_message_id.is_(None),
        )
        .order_by(Message.id.desc()).limit(1)
    )).first()
    if row is None:
        return None
    message_id, conversation_id, sent_at, task = row
    settings = await session.get(ProactiveCareSettings, user_id)
    if settings is None or settings.blocks_psychological_contact(task):
        return None
    if await session.scalar(select(Message.id).where(
        Message.user_id == user_id, Message.conversation_id == conversation_id,
        Message.id > message_id,
    ).limit(1)):
        return None
    return DiaryInvitation(message_id=message_id, conversation_id=conversation_id, sent_at=sent_at)


async def reserve_local_reminder(
    session: AsyncSession, user_id: UUID, message_id: UUID, now: datetime,
) -> bool:
    # Serialize devices with the same lock used by the Expo delivery worker.
    settings = await session.get(ProactiveCareSettings, user_id, with_for_update=True)
    if settings is None or settings.psychological_contacts_paused:
        return False
    if settings.local_reminder_at and settings.local_reminder_at >= now - INTERRUPTION_BUDGET:
        return False
    if _quiet_hours_end(now, timezone_name=settings.timezone, start=settings.quiet_hours_start,
                        end=settings.quiet_hours_end) is not None:
        return False
    pointer = await latest_invitation(session, user_id, now)
    if pointer is None or pointer.message_id != message_id or pointer.sent_at <= now - timedelta(hours=2):
        return False
    # Reserve before notifying. Failure may cost one reminder but cannot cause a retry storm.
    existing = await session.scalar(
        select(PushDelivery.id).join(Message, Message.id == PushDelivery.message_id)
        .where(Message.user_id == user_id, PushDelivery.created_at >= now - INTERRUPTION_BUDGET,
               PushDelivery.status.not_in((PushDeliveryStatus.FAILED, PushDeliveryStatus.EXPIRED)))
        .limit(1)
    )
    if existing:
        return False
    settings.local_reminder_at = now
    return True
