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
