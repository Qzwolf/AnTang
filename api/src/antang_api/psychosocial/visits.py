"""Patient-only visit history. Read existing messages, never copy chat text into diaries."""

from datetime import datetime
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from antang_api.models import (
    AgentRun,
    Conversation,
    Message,
    MessageRole,
    MessageStatus,
    ProactiveCareTask,
    ProactiveCareTaskKind,
)
from antang_api.models.psychosocial import DiaryVisit, FearDiaryEntry


class Turn(BaseModel):
    id: UUID
    role: MessageRole
    content: str
    created_at: datetime
    marked: bool
    # Only unmodified, automatically extracted legacy entries can be folded.
    fragment: str | None = None
    grouped: bool = False


class Visit(BaseModel):
    id: UUID
    entry_id: UUID
    conversation_id: UUID
    dedicated: bool
    topic: str | None
    sent_at: datetime
    messages: list[Turn]


class VisitChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    marked: bool | None = None
    grouped: bool | None = None


async def is_visit(session: AsyncSession, owner: UUID, conversation_id: UUID) -> bool:
    conversation = await session.get(Conversation, conversation_id)
    if not conversation or conversation.user_id != owner or conversation.kind != "care":
        return False
    if conversation.is_diary_visit:
        return True
    # Old clients may still be replying to an invitation in the shared care thread.
    # A later booking or deleted source may have removed the original diary link.
    # Only the latest completed care opening sets the mode. History remains owner-scoped.
    kind = await session.scalar(
        select(ProactiveCareTask.kind)
        .select_from(Message)
        .join(AgentRun, AgentRun.result_message_id == Message.id)
        .join(ProactiveCareTask, AgentRun.trigger_care_task_id == ProactiveCareTask.id)
        .where(
            Message.user_id == owner,
            Message.conversation_id == conversation_id,
            Message.role == MessageRole.ASSISTANT,
            Message.status == MessageStatus.COMPLETED,
            AgentRun.user_id == owner,
            AgentRun.parent_run_id.is_(None),
            ProactiveCareTask.user_id == owner,
        )
        .order_by(Message.id.desc())
        .limit(1)
    )
    return kind == ProactiveCareTaskKind.DIARY_FOLLOW_UP


def can_fold(entry: FearDiaryEntry, visit: DiaryVisit) -> bool:
    return (
        entry.user_id == visit.user_id
        and entry.id != visit.entry_id
        and entry.chat_cards is not None
        and entry.card_ids is None
        and entry.reflection is None
        and entry.follow_up_task_id is None
        and entry.grouped_visit_id in (None, visit.task_id)
    )


async def history(
    session: AsyncSession,
    owner: UUID,
    visit_id: UUID | None = None,
    entry_id: UUID | None = None,
) -> list[Visit]:
    opening, later = aliased(Message), aliased(Message)
    # Shared legacy thread: stop at ANY next proactive contact, including non-diary care.
    next_opening = (
        select(later.id)
        .join(AgentRun, AgentRun.result_message_id == later.id)
        .where(
            later.user_id == owner,
            later.conversation_id == opening.conversation_id,
            later.id > opening.id,
            AgentRun.user_id == owner,
            AgentRun.parent_run_id.is_(None),
            AgentRun.trigger_care_task_id.is_not(None),
        )
        .order_by(later.id)
        .limit(1)
        .correlate(opening)
        .scalar_subquery()
    )
    query = (
        select(DiaryVisit, opening.created_at, Conversation, Message, FearDiaryEntry)
        .select_from(DiaryVisit)
        .join(opening, DiaryVisit.opening_id == opening.id)
        .join(Conversation, Conversation.id == opening.conversation_id)
        .join(Message, Message.conversation_id == Conversation.id)
        .outerjoin(
            FearDiaryEntry,
            (FearDiaryEntry.id == Message.id) & (FearDiaryEntry.user_id == owner),
        )
        .where(
            DiaryVisit.user_id == owner,
            opening.user_id == owner,
            Conversation.user_id == owner,
            Conversation.kind == "care",
            Message.user_id == owner,
            Message.status == MessageStatus.COMPLETED,
            Message.id >= opening.id,
            Conversation.is_diary_visit
            | next_opening.is_(None)
            | (Message.id < next_opening),
        )
        .order_by(opening.id.desc(), Message.id)
    )
    if visit_id is not None:
        query = query.where(DiaryVisit.task_id == visit_id)
    if entry_id is not None:
        query = query.where(DiaryVisit.entry_id == entry_id)
    result: dict[UUID, Visit] = {}
    for visit, sent, conversation, msg, entry in await session.execute(query):
        if visit.task_id not in result:
            result[visit.task_id] = Visit(
                id=visit.task_id,
                entry_id=visit.entry_id,
                conversation_id=conversation.id,
                dedicated=conversation.is_diary_visit,
                topic=visit.topic,
                sent_at=sent,
                messages=[],
            )
        fragment = None
        grouped = False
        if (
            not conversation.is_diary_visit
            and msg.role == MessageRole.USER
            and entry is not None
            and can_fold(entry, visit)
        ):
            fragment = entry.note
            grouped = entry.grouped_visit_id == visit.task_id
        result[visit.task_id].messages.append(
            Turn(
                id=msg.id,
                role=msg.role,
                content=msg.content or "",
                created_at=msg.created_at,
                marked=str(msg.id) in visit.marked_ids,
                fragment=fragment,
                grouped=grouped,
            )
        )
    return list(result.values())


async def change_visit(
    session: AsyncSession,
    owner: UUID,
    visit_id: UUID,
    message_id: UUID,
    change: VisitChange,
) -> None:
    if (change.marked is None) == (change.grouped is None):
        raise HTTPException(422, "一次只更改一个选项。")
    visit = await session.scalar(
        select(DiaryVisit)
        .where(
            DiaryVisit.task_id == visit_id,
            DiaryVisit.user_id == owner,
        )
        .with_for_update()
    )
    if not visit:
        raise HTTPException(404, "找不到这次回访。")
    records = await history(session, owner, visit_id=visit_id)
    turn = next(
        (
            m
            for record in records
            for m in record.messages
            if m.id == message_id and m.role == MessageRole.USER
        ),
        None,
    )
    if turn is None:
        raise HTTPException(404, "找不到这条回复。")
    if change.marked is not None:
        ids = set(visit.marked_ids)
        if change.marked:
            ids.add(str(message_id))
        else:
            ids.discard(str(message_id))
        visit.marked_ids = sorted(ids)
    else:
        entry = await session.get(
            FearDiaryEntry,
            (owner, message_id),
            with_for_update=True,
            populate_existing=True,
        )
        if turn.fragment is None or not entry or not can_fold(entry, visit):
            raise HTTPException(409, "这条记录已变化，请刷新后再核对。")
        entry.grouped_visit_id = visit_id if change.grouped else None
    await session.commit()
