"""History boundaries, account isolation and reversible legacy grouping."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select

from antang_api.conversations import care_conversation, create_chat_conversation
from antang_api.models import (
    AgentRun,
    AgentRunStatus,
    Message,
    MessageRole,
    MessageStatus,
    ProactiveCareTask,
    ProactiveCareTaskKind,
    ProactiveCareTaskStatus,
    User,
)
from antang_api.models.psychosocial import DiaryVisit, FearDiaryEntry
from antang_api.proactive_care.service import record_user_activity
from antang_api.psychosocial.visits import is_visit


async def register(client, session):
    name = "visit_" + uuid4().hex[:12]
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "username": name,
            "password": "correct-password",
            "consent_accepted": True,
        },
    )
    uid = await session.scalar(select(User.id).where(User.username == name))
    return uid, {"Authorization": "Bearer " + res.json()["access_token"]}


async def test_shared_visit_ownership_boundaries_and_undo(client, db_session):
    uid, headers = await register(client, db_session)
    _, other = await register(client, db_session)
    now = datetime.now(UTC)
    care = await care_conversation(db_session, uid)
    chat = await create_chat_conversation(db_session, uid)
    diary = FearDiaryEntry(user_id=uid, id=uuid4(), note="约球")
    db_session.add(diary)
    await db_session.flush()

    async def add(content, role=MessageRole.USER, thread=care):
        msg = Message(
            user_id=uid,
            content=content,
            role=role,
            conversation_id=thread.id,
            status=MessageStatus.COMPLETED,
        )
        db_session.add(msg)
        await db_session.flush()
        return msg

    async def contact(kind, text):
        msg = await add(text, MessageRole.ASSISTANT)
        t = ProactiveCareTask(
            user_id=uid,
            kind=kind,
            status=ProactiveCareTaskStatus.COMPLETED,
            due_at=now,
            expires_at=now + timedelta(hours=24),
        )
        db_session.add(t)
        await db_session.flush()
        db_session.add(
            AgentRun(
                user_id=uid,
                trigger_care_task_id=t.id,
                result_message_id=msg.id,
                agent_name="proactive_care",
                model="test",
                status=AgentRunStatus.COMPLETED,
            )
        )
        await db_session.flush()
        return t, msg

    await add("更早的私聊")
    task, opening = await contact(
        ProactiveCareTaskKind.DIARY_FOLLOW_UP, "回想那次约球呢？"
    )
    assert await is_visit(db_session, uid, care.id)  # even before/without archive link
    diary.follow_up_task_id = task.id
    db_session.add(
        DiaryVisit(
            user_id=uid, entry_id=diary.id, task_id=task.id, opening_id=opening.id
        )
    )
    await db_session.flush()
    normal = await add("其他会话", thread=chat)
    await record_user_activity(db_session, user_id=uid, message_id=normal.id)
    assert task.response_message_id is None
    window = await client.get(f"/api/v1/chat/messages/{opening.id}/window", headers=headers)
    assert window.status_code == 200, window.text
    assert window.json()["diary_conversation_id"] == str(care.id)
    assert window.json()["target_conversation_id"] == str(care.id)
    assert all(m["id"] != str(normal.id) for m in window.json()["messages"])
    reply = await add("当时很担心")
    await record_user_activity(db_session, user_id=uid, message_id=reply.id)
    assert task.response_message_id == reply.id and await is_visit(
        db_session, uid, care.id
    )
    db_session.add(
        FearDiaryEntry(
            user_id=uid,
            id=reply.id,
            note=reply.content,
            chat_cards={
                "thought": reply.content,
                "situation": None,
                "feeling": None,
                "actions": [],
            },
        )
    )
    await add("后来呢？", MessageRole.ASSISTANT)
    last = await add("没去")
    await contact(ProactiveCareTaskKind.ROUTINE_CHECK_IN, "其他关怀")
    await add("无关内容")
    await db_session.commit()
    assert not await is_visit(db_session, uid, care.id)
    sidebar = "/api/v1/chat/conversations"
    mine = (await client.get(sidebar, headers=headers)).json()["conversations"]
    assert any(row["id"] == str(care.id) and row["message_count"] > 0 for row in mine)
    others = (await client.get(sidebar, headers=other)).json()["conversations"]
    assert not any(row["id"] == str(care.id) for row in others)
    root = "/api/v1/fear-diary"
    url = root + "/visits"
    assert (await client.get(url)).status_code == 401
    assert (await client.get(url, headers=other)).json() == []
    records = (await client.get(url, headers=headers)).json()
    assert len(records) == 1 and not records[0]["dedicated"]
    assert [m["content"] for m in records[0]["messages"]] == [
        "回想那次约球呢？",
        "当时很担心",
        "后来呢？",
        "没去",
    ]
    item = url + "/" + str(task.id) + "/"
    group = item + str(reply.id)
    assert (
        await client.put(group, headers=other, json={"grouped": True})
    ).status_code == 404
    for invalid in (normal.id, opening.id):
        assert (
            await client.put(
                item + str(invalid), headers=headers, json={"marked": True}
            )
        ).status_code == 404
    assert (
        await client.put(item + str(last.id), headers=headers, json={"marked": True})
    ).status_code == 204
    for expected, flag in ((1, True), (1, True), (2, False), (1, True)):
        assert (
            await client.put(group, headers=headers, json={"grouped": flag})
        ).status_code == 204
        entries = (await client.get(root, headers=headers)).json()
        assert len(entries) == expected
        orig = next(e for e in entries if e["id"] == str(diary.id))
        assert orig["marked_replies"] == ["没去"] and orig["note"] == "约球"
    link = root + "/" + str(diary.id)
    data = {"due_at": (now + timedelta(days=1)).isoformat()}
    assert (
        await client.put(link + "/follow-up", headers=headers, json=data)
    ).status_code == 409
    data["previous_visit"] = str(task.id)
    assert (
        await client.put(link + "/follow-up", headers=headers, json=data)
    ).status_code == 200
    assert len((await client.get(url, headers=headers)).json()) == 1
    assert (await client.delete(link, headers=headers)).status_code == 204
    assert (await client.get(url, headers=headers)).json() == []
    remaining = (await client.get(root, headers=headers)).json()
    assert [e["id"] for e in remaining] == [str(reply.id)]
    assert await db_session.get(Message, last.id) is not None
