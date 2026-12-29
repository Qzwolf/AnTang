"""Shared one-off diary appointment. Caller locks the diary and commits the transaction."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.models import (
    ProactiveCareSettings,
    ProactiveCareTask,
    ProactiveCareTaskKind,
)
from antang_api.models import (
    ProactiveCareTaskStatus as Status,
)
from antang_api.models.psychosocial import DiaryVisit, FearDiaryEntry


async def schedule_diary(
    session: AsyncSession,
    entry: FearDiaryEntry,
    due_at: datetime,
    topic: str | None,
    previous_visit: UUID | None = None,
) -> ProactiveCareTask:
    if entry.follow_up_task_id:
        previous = await session.get(
            ProactiveCareTask,
            entry.follow_up_task_id,
            with_for_update=True,
            populate_existing=True,
        )
        if (
            previous is None
            or previous.user_id != entry.user_id
            or previous.kind != ProactiveCareTaskKind.DIARY_FOLLOW_UP
        ):
            raise HTTPException(409, "请刷新日记后再试。")
        if previous.status in (Status.SCHEDULED, Status.RUNNING):
            # A delayed task can have a new due_at. Only replay the original request.
            if due_at != previous.expires_at - timedelta(hours=24):
                raise HTTPException(
                    409, "这条日记已有预约。请在日记中取消原预约后再选时间。"
                )
            if entry.follow_up_topic != topic:
                raise HTTPException(409, "回访话题已不同，请先取消原预约再修改。")
            return previous
        # Never replay a missed appointment automatically. A new explicit request may
        # replace a failed/expired link; preserve the original task's audit history.
        if previous.status == Status.COMPLETED and (
            previous_visit != previous.id or not await session.get(DiaryVisit, previous.id)
        ):
            raise HTTPException(409, "这条日记已回访，可在对话侧边栏查看「日记回访」或早期的「关怀消息」。本次没有重复预约。")
    if due_at.utcoffset() is None or due_at <= datetime.now(UTC):
        raise HTTPException(422, "请选择未来的本地时间。")
    prefs = await session.get(
        ProactiveCareSettings,
        entry.user_id,
        with_for_update=True,
        populate_existing=True,
    )
    if prefs is None or prefs.psychological_contacts_paused:
        raise HTTPException(409, "主动心理联系已暂停。可在心理页的主动关怀中恢复。")
    task = ProactiveCareTask(
        user_id=entry.user_id,
        kind=ProactiveCareTaskKind.DIARY_FOLLOW_UP,
        status=Status.SCHEDULED,
        due_at=due_at,
        expires_at=due_at + timedelta(hours=24),
        rule_id="diary_follow_up",
        rule_version="diary-follow-up-v1",
    )
    session.add(task)
    await session.flush()
    entry.follow_up_task_id = task.id
    entry.follow_up_topic = topic
    return task
