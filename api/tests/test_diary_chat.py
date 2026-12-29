from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from antang_api.chat import prepare_chat_run, stream_chat_run
from antang_api.models import (
    Message,
    ProactiveCareSettings,
    ProactiveCareTask,
    ProactiveCareTaskKind,
    ProactiveCareTaskStatus,
    User,
)
from antang_api.models.psychosocial import FearDiaryEntry
from antang_api.proactive_care.diary_chat import _appointment, handle_diary_request
from antang_api.schemas.chat import MessageCompletedEvent, TextDeltaEvent
from sqlalchemy import select

REQUEST = "明天十点按照最新的一条日记的内容回访我吧"
QUERY = "where is my review message"
SH = ZoneInfo("Asia/Shanghai")


@pytest.mark.parametrize(
    ("text", "hour", "target"),
    [
        (REQUEST, 0, "2026-12-20 10:00"),
        (REQUEST, 3, "2026-12-20 10:00"),
        (REQUEST, 4, "2026-12-21 10:00"),
        ("明天下午5点按最新一篇日记回访我", 10, "2026-12-21 17:00"),
        ("12月21日的16点按最新日记回访我", 0, "2026-12-21 16:00"),
        ("请按最新日记后天上午九点半回访我", 10, "2026-12-22 09:30"),
        ("三分钟后按最新日记回访我", 0, "2026-12-20 00:44"),
        ("明天五点按最新日记回访我", 0, None),
        ("明天25:00按最新日记回访我", 0, None),
        ("2月30日的16点按最新日记回访我", 0, None),
    ],
)
def test_local_clock(text, hour, target):
    _, at = _appointment(text, datetime(2026, 12, 20, hour, 41, tzinfo=SH))
    assert (at.strftime("%Y-%m-%d %H:%M") if at else None) == target


async def _patient(session):
    uid = uuid4().hex[:10]
    user = User(username=uid, username_normalized=uid, password_hash="test")
    session.add(user)
    await session.flush()
    session.add(ProactiveCareSettings(user_id=user.id, timezone="Asia/Shanghai"))
    await session.flush()
    return user.id


async def _send(session, uid, text, *, at=None):
    run = await prepare_chat_run(session, uid, uuid4(), text)
    if at:
        msg = await session.get(Message, run.user_message_id)
        msg.created_at = at
        await session.flush()
    never = cast(Any, object())
    stream = stream_chat_run(
        session, never, never, (), never, uid, run, diary_mode="auto"
    )
    parts = []
    async for event in stream:
        if isinstance(event, TextDeltaEvent):
            # A promise must not be streamed while the booking is uncommitted.
            assert not session.in_transaction()
            parts.append(event.delta)
        if isinstance(event, MessageCompletedEvent):
            assert (
                event.diary_status is None
                and event.input_tokens == event.output_tokens == 0
            )
    receipt = "".join(parts)
    assert (
        receipt
        and (await session.get(Message, run.assistant_message_id)).content == receipt
    )
    return receipt


async def test_requested_diary_is_bound_at_booking_and_query_is_read_only(db_session):
    uid, other = await _patient(db_session), await _patient(db_session)
    then = datetime.now(UTC) - timedelta(days=1)
    picked = FearDiaryEntry(
        user_id=uid, id=uuid4(), note="昨天晚上，私密的原文", created_at=then
    )
    older = FearDiaryEntry(
        user_id=uid, id=uuid4(), note="周末", created_at=then - timedelta(days=1)
    )
    foreign = FearDiaryEntry(user_id=other, id=uuid4(), note="另一个人的信息")
    db_session.add_all([older, picked, foreign])
    await db_session.commit()
    # Simulate a 00:41 Shanghai message, represented in the DB as a UTC timestamp.
    at = datetime(datetime.now(UTC).year + 1, 12, 20, 0, 41, tzinfo=SH).astimezone(UTC)
    first = await _send(db_session, uid, REQUEST, at=at)
    assert "12月20日 10:00" in first and "已预约" in first and "晚上的感受" in first
    assert "原文" not in first and "Scheduled" not in first
    assert not older.follow_up_task_id and not foreign.follow_up_task_id
    task = await db_session.get(ProactiveCareTask, picked.follow_up_task_id)
    assert task.kind == ProactiveCareTaskKind.DIARY_FOLLOW_UP
    assert task.status == ProactiveCareTaskStatus.SCHEDULED
    assert task.due_at == datetime(at.year, 12, 20, 10, tzinfo=SH)
    assert "已预约" in await _send(db_session, uid, REQUEST, at=at)
    assert "已有预约" in await _send(
        db_session, uid, REQUEST.replace("十点", "十一点"), at=at
    )
    db_session.add(FearDiaryEntry(user_id=uid, id=uuid4(), note="后来的另一篇日记"))
    await db_session.commit()
    assert "12月20日 10:00" in await _send(db_session, uid, QUERY)
    assert "没有查到" in await _send(db_session, other, "我的日记回访约上了吗？")
    assert (
        len(
            (
                await db_session.scalars(
                    select(ProactiveCareTask).where(
                        ProactiveCareTask.user_id == uid,
                        ProactiveCareTask.kind == ProactiveCareTaskKind.DIARY_FOLLOW_UP,
                    )
                )
            ).all()
        )
        == 1
    )
    task.status = ProactiveCareTaskStatus.COMPLETED
    await db_session.commit()
    assert "关怀消息" in await _send(db_session, uid, QUERY)


async def test_no_diary_pause_and_failed_rebooking(db_session):
    uid = await _patient(db_session)
    text = "3分钟后按最新一条日记回访我"
    assert "还没有保存" in await _send(db_session, uid, text)
    entry = FearDiaryEntry(user_id=uid, id=uuid4(), note="运动")
    db_session.add(entry)
    prefs = await db_session.get(ProactiveCareSettings, uid)
    prefs.psychological_contacts_paused = True
    assert "已暂停" in await _send(db_session, uid, text)
    prefs.psychological_contacts_paused = False
    assert "已预约" in await _send(db_session, uid, text)
    assert entry.follow_up_topic is None
    original = await db_session.get(ProactiveCareTask, entry.follow_up_task_id)
    original.status = ProactiveCareTaskStatus.FAILED
    await db_session.commit()
    assert "没能发出" in await _send(db_session, uid, QUERY)
    assert entry.follow_up_task_id == original.id
    assert "已预约" in await _send(db_session, uid, text)
    assert original.status == ProactiveCareTaskStatus.FAILED
    assert entry.follow_up_task_id != original.id


async def test_no_scheduling_from_ambiguous_or_quoted_requests(db_session):
    uid = await _patient(db_session)
    entry = FearDiaryEntry(user_id=uid, id=uuid4(), note="运动")
    db_session.add(entry)
    await db_session.flush()
    for text in [
        "不要明天十点按最新日记回访我",
        "明天五点按最新日记回访我",
        "按最新日记回访我",
        "明天十点或十一点按最新日记回访我",
        "明天十点按最新日记回访我吗？",
        "她说“明天十点按最新日记回访我”",
        "我想和你聊聊这篇担心日记。\n" + REQUEST,
    ]:
        answer = await handle_diary_request(
            db_session, uid, text, sent_at=datetime.now(UTC)
        )
        assert "已预约" not in (answer or "")
        assert entry.follow_up_task_id is None
    assert (
        await handle_diary_request(
            db_session,
            uid,
            "我现在很不舒服，先不要按日记回访我",
            sent_at=datetime.now(UTC),
        )
        is None
    )


async def test_explicit_content_request_keeps_only_the_scene(db_session):
    uid = await _patient(db_session)
    entry = FearDiaryEntry(
        user_id=uid, id=uuid4(), note="昨晚低血糖，今晚准备了糖。隐私标记。"
    )
    db_session.add(entry)
    await db_session.flush()
    response = await _send(
        db_session, uid, "帮我约一次3分钟后的测试回访，按最新日记内容"
    )
    assert "已预约" in response and "隐私标记" not in response
    assert entry.follow_up_topic == "夜间低血糖的担心与睡前准备"
    task = await db_session.get(ProactiveCareTask, entry.follow_up_task_id)
    left = (task.due_at - datetime.now(UTC)).total_seconds()
    assert 150 < left <= 181
