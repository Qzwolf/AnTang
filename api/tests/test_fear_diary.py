from unittest.mock import AsyncMock
from uuid import uuid4

from httpx import AsyncClient
from langchain_core.messages import AIMessage

from antang_api.main import app


async def patient(client: AsyncClient):
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "username": "diary_" + uuid4().hex[:12],
            "password": "correct-password",
            "consent_accepted": True,
        },
    )
    assert response.status_code == 201
    return {"Authorization": "Bearer " + response.json()["access_token"]}


async def test_private_diary_creation_retry_ownership_and_deletion(client):
    owner, other = await patient(client), await patient(client)
    path = "/api/v1/fear-diary"
    entry = path + "/" + str(uuid4())
    assert (await client.get(path)).status_code == 401
    body = {"note": "昨晚我担心听不见报警。"}
    response = await client.put(entry, headers=owner, json=body)
    assert response.status_code == 200
    assert response.json()["summary"] is None
    assert (await client.put(entry, headers=owner, json=body)).json() == response.json()
    assert (
        await client.put(entry, headers=owner, json={"note": "不同的一条"})
    ).status_code == 409
    assert (await client.get(path, headers=other)).json() == []
    export_path = "/api/v1/health-profile/export"
    assert (await client.get(export_path, headers=owner)).json()["fear_diary_entries"][
        0
    ]["note"] == body["note"]
    assert (await client.get(export_path, headers=other)).json()[
        "fear_diary_entries"
    ] == []
    assert (await client.delete(entry, headers=other)).status_code == 204
    assert len((await client.get(path, headers=owner)).json()) == 1
    assert (await client.delete(entry, headers=owner)).status_code == 204
    assert (await client.get(path, headers=owner)).json() == []


async def test_one_question_extractive_preview_and_confirmed_edit(client, monkeypatch):
    headers = await patient(client)
    model = AsyncMock()
    monkeypatch.setattr(app.state, "chat_model", model, raising=False)
    path = "/api/v1/fear-diary"
    data = {"note": "我昨晚醒了。我怕听不见报警。"}
    model.ainvoke.return_value = AIMessage(
        content='{"state":"past","question":"support"}'
    )
    question = (await client.post(path + "/review", json=data, headers=headers)).json()
    assert question["kind"] == "question" and question["question"] == "support"
    data.update(question="support", answer="我希望有人陪我。")
    model.ainvoke.return_value = AIMessage(
        content='{"state":"past","sentences":[1,2,99]}'
    )
    summary = (await client.post(path + "/review", json=data, headers=headers)).json()
    assert summary["kind"] == "summary" and "我怕听不见报警。" in summary["text"]
    assert "我希望有人陪我。" in summary["text"] and "昨晚醒了" not in summary["text"]
    assert (await client.get(path, headers=headers)).json() == []
    entry = path + "/" + str(uuid4())
    response = await client.put(
        entry, json={**data, "summary": "这是我自己修改的摘要。"}, headers=headers
    )
    assert (
        response.json()["note"] == data["note"]
        and response.json()["summary"] == "这是我自己修改的摘要。"
    )


async def test_model_unavailable_unsafe_or_stop_create_no_diary(client, monkeypatch):
    headers = await patient(client)
    api = "/api/v1/fear-diary"
    body = {"note": "昨晚很担心。"}
    model = AsyncMock()
    monkeypatch.setattr(app.state, "chat_model", None, raising=False)
    assert (
        await client.post(api + "/review", json=body, headers=headers)
    ).status_code == 503
    monkeypatch.setattr(app.state, "chat_model", model)
    for reply, kind in [
        ('{"state":"current_or_unclear_low"}', "safety"),
        ('{"state":"stop"}', "stop"),
    ]:
        model.ainvoke.return_value = AIMessage(content=reply)
        assert (await client.post(api + "/review", json=body, headers=headers)).json()[
            "kind"
        ] == kind
    model.ainvoke.return_value = AIMessage(content="invalid")
    assert (
        await client.post(api + "/review", json=body, headers=headers)
    ).status_code == 503
    assert (await client.get(api, headers=headers)).json() == []


async def test_reflection_is_optional_private_and_separate_from_cgm(client, monkeypatch):
    owner, other = await patient(client), await patient(client)
    path = "/api/v1/fear-diary"
    model = AsyncMock()
    monkeypatch.setattr(app.state, "chat_model", model, raising=False)
    body = {"note": "朋友约我去散步。", "reflection": {
        "thought": "我怕途中需要帮助。", "action": "我没去。",
        "feeling": "紧张", "outcome": "后来我们聊了一会。",
    }}
    model.ainvoke.return_value = AIMessage(content='{"state":"past","question":"outcome"}')
    response = await client.post(path + "/review", headers=owner, json=body)
    assert response.json()["text"] == "回头看，哪些事已经发生，哪些还无法确定？"
    assert "我怕途中需要帮助。" in model.ainvoke.call_args.args[0][1].content
    assert (await client.get(path, headers=owner)).json() == []
    bad = {**body, "reflection": {**body["reflection"], "cgm": [110]}}
    assert (await client.post(path + "/review", headers=owner, json=bad)).status_code == 422
    entry = path + "/" + str(uuid4())
    assert (await client.put(entry, headers=owner, json=bad)).status_code == 422
    body["reflection"]["perspective"] = "我可以告诉她我需要什么。"
    saved = await client.put(entry, headers=owner, json=body)
    assert saved.status_code == 200
    assert saved.json()["reflection"] == body["reflection"]
    assert (await client.put(entry, headers=owner, json=body)).json() == saved.json()
    assert (await client.get(path, headers=owner)).json() == [saved.json()]
    assert (await client.get(path, headers=other)).json() == []
    export = (await client.get("/api/v1/health-profile/export", headers=owner)).json()
    assert export["fear_diary_entries"][0]["reflection"] == body["reflection"]
    await client.delete(entry, headers=owner)
    assert (await client.get(path, headers=owner)).json() == []


async def test_chat_confirmation_is_owned_editable_and_idempotent(client, db_session):
    from sqlalchemy import select
    from antang_api.models import (Message, MessageRole, MessageStatus, User, GraphNode,
                                   FearBehaviorLog, ProactiveCareTask)
    from datetime import datetime, timezone

    other = await patient(client)
    # Create a fresh known account, without reading any live user data.
    name = "card_" + uuid4().hex[:12]
    response = await client.post("/api/v1/auth/register", json={
        "username": name, "password": "correct-password", "consent_accepted": True,
    })
    owner = {"Authorization": "Bearer " + response.json()["access_token"]}
    uid = await db_session.scalar(select(User.id).where(User.username == name))
    msg = Message(user_id=uid, role=MessageRole.USER, status=MessageStatus.COMPLETED,
                  content="昨晚我怕出门会低血糖，很紧张，取消了散步。",
                  completed_at=datetime.now(timezone.utc))
    db_session.add(msg)
    await db_session.commit()
    path = "/api/v1/fear-diary/from-chat/" + str(msg.id)
    body = {"situation": "昨晚", "thought": "我担心路上血糖会低", "feeling": "有点紧张",
            "actions": [{"kind": "exercise_avoidance", "text": "取消了散步"}]}
    assert (await client.put(path, headers=other, json=body)).status_code == 404
    assert (await client.put(path, headers=owner, json={})).status_code == 422
    assert (await client.get("/api/v1/fear-diary", headers=owner)).json() == []
    for _ in range(2):
        result = await client.put(path, headers=owner, json=body)
        assert result.status_code == 200, result.text
        assert result.json()["chat_cards"]["feeling"] == "有点紧张"
    assert (await client.put(path, headers=owner, json={"feeling": "不同内容"})).status_code == 409
    nodes = (await db_session.scalars(select(GraphNode).where(GraphNode.user_id == uid))).all()
    assert sorted((n.layer, n.text) for n in nodes) == [
        ("affective", "有点紧张"), ("cognitive", "我担心路上血糖会低")]
    actions = (await db_session.scalars(select(FearBehaviorLog).where(FearBehaviorLog.user_id == uid))).all()
    assert [a.note for a in actions] == ["取消了散步"]
    assert not await db_session.scalar(select(ProactiveCareTask).where(ProactiveCareTask.user_id == uid))
    listed = (await client.get("/api/v1/fear-diary", headers=owner)).json()
    assert len(listed) == 1 and listed[0]["follow_up"] is None
    route = "/api/v1/fear-diary/" + str(msg.id) + "/reflection"
    reflection = {"note": "昨晚", "reflection": {
        "thought": "我担心路上血糖会低", "outcome": "后来和朋友聊了聊。"}}
    assert (await client.put(route, headers=other, json=reflection)).status_code == 404
    for _ in range(2):
        assert (await client.put(route, headers=owner, json=reflection)).status_code == 200
    listed = (await client.get("/api/v1/fear-diary", headers=owner)).json()
    assert len(listed) == 1 and listed[0]["reflection"]["outcome"] == "后来和朋友聊了聊。"
    assert listed[0]["chat_cards"]["feeling"] == "有点紧张"


async def test_one_optional_follow_up_can_be_cancelled_or_removed_with_entry(client, db_session):
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from antang_api.models import ProactiveCareTask, ProactiveCareTaskStatus, ProactiveCareTaskKind

    owner, other = await patient(client), await patient(client)
    path = "/api/v1/fear-diary"
    entry = path + "/" + str(uuid4())
    follow = entry + "/follow-up"
    await client.put(entry, headers=owner, json={"note": "昨晚的小事"})
    now = datetime.now(timezone.utc)
    body = {"due_at": (now + timedelta(days=1)).isoformat()}
    assert (await client.put(follow, headers=other, json=body)).status_code == 404
    for bad in (now.isoformat(), "2031-12-31T14:00:00"):
        assert (await client.put(follow, headers=owner, json={"due_at": bad})).status_code == 422
    for _ in range(2):
        response = await client.put(follow, headers=owner, json=body)
        assert response.status_code == 200 and response.json()["status"] == "scheduled"
        assert response.json()["topic"] is None
    different = {"due_at": (now + timedelta(days=3)).isoformat()}
    assert (await client.put(follow, headers=owner, json=different)).status_code == 409
    query = select(ProactiveCareTask).where(
        ProactiveCareTask.kind == ProactiveCareTaskKind.DIARY_FOLLOW_UP,
        ProactiveCareTask.status == ProactiveCareTaskStatus.SCHEDULED,
    )
    assert len((await db_session.scalars(query)).all()) == 1
    assert (await client.get(path, headers=owner)).json()[0]["follow_up"]["status"] == "scheduled"
    assert (await client.delete(follow, headers=other)).status_code == 404
    assert (await client.delete(follow, headers=owner)).status_code == 204
    assert (await client.get(path, headers=owner)).json()[0]["follow_up"] is None
    assert await db_session.scalar(query) is None
    topic = "和朋友打羽毛球的担心"
    for bad_topic in (" ", "啊" * 81):
        assert (await client.put(follow, headers=owner, json={**body, "topic": bad_topic})).status_code == 422
    result = await client.put(follow, headers=owner, json={**body, "topic": topic})
    assert result.status_code == 200 and result.json()["topic"] == topic
    assert (await client.put(follow, headers=owner, json=body)).status_code == 409
    assert (await client.get(path, headers=owner)).json()[0]["follow_up"]["topic"] == topic
    assert (await client.delete(entry, headers=owner)).status_code == 204
    assert await db_session.scalar(query) is None


async def test_paused_user_can_keep_a_diary_but_cannot_book(client):
    headers = await patient(client)
    settings = "/api/v1/proactive-care/settings"
    result = await client.put(settings, headers=headers, json={
        "psychological_contacts_paused": True, "psychological_signals_enabled": True,
        "routine_cadence": "disabled", "plan_follow_up_enabled": True,
        "health_events_enabled": False, "timezone": "Asia/Shanghai",
        "quiet_hours_start": "22:00", "quiet_hours_end": "08:00",
        "health_notification_preview_enabled": False,
    })
    assert result.json()["psychological_signals_enabled"] is True
    path = "/api/v1/fear-diary/" + str(uuid4())
    assert (await client.put(path, headers=headers, json={"note": "今天的担心"})).status_code == 200
    result = await client.put(path + "/follow-up", headers=headers, json={"due_at": "2099-01-01T09:00:00+08:00"})
    assert result.status_code == 409
