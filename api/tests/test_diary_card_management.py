"""Exercise the same patient endpoints as the mobile card controls."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select

from antang_api.models import (
    FearBehaviorLog, GraphNode, Message, MessageRole, MessageStatus,
    ProactiveCareTask, ProactiveCareTaskStatus, User,
)
from antang_api.psychosocial.graphs import add_edge

DIARY = "/api/v1/fear-diary"
PROFILE = "/api/v1/health-profile"
GRAPH = PROFILE + "/case-graph"
LOGS = PROFILE + "/fear-behavior"
CARDS = {
    "thought": "怕出门后会低",
    "feeling": "紧张",
    "actions": [
        {"text": "坐了一会儿"},
        {"text": "没去走路", "kind": "exercise_avoidance"},
    ],
}


async def account(client, session):
    name = "card_" + uuid4().hex[:12]
    response = await client.post("/api/v1/auth/register", json={
        "username": name, "password": "correct-password", "consent_accepted": True,
    })
    headers = {"Authorization": "Bearer " + response.json()["access_token"]}
    return headers, await session.scalar(select(User.id).where(User.username == name))


async def confirm(client, session, user_id, headers):
    source = Message(
        user_id=user_id, role=MessageRole.USER, status=MessageStatus.COMPLETED,
        content="怕出门后会低，紧张，没去走路，坐了一会儿", completed_at=datetime.now(UTC),
    )
    session.add(source)
    await session.commit()
    result = await client.put(f"{DIARY}/from-chat/{source.id}", headers=headers, json=CARDS)
    assert result.status_code == 200, result.text
    assert result.json()["has_linked_cards"]
    assert "card_ids" not in result.json()
    return source.id


async def test_correct_and_remove_cards_without_touching_chat_or_reflection(client, db_session):
    owner, uid = await account(client, db_session)
    other, _ = await account(client, db_session)
    source = await confirm(client, db_session, uid, owner)
    graph = (await client.get(GRAPH, headers=owner)).json()
    thought, feeling = graph["nodes"]
    ids = list((await db_session.scalars(select(GraphNode.id).where(
        GraphNode.user_id == uid
    ).order_by(GraphNode.id))).all())
    await add_edge(db_session, user_id=uid, from_node_id=ids[0], to_node_id=ids[1],
                   relation="triggers")
    await db_session.commit()
    path = GRAPH + "/" + thought["id"]
    patch = {"original": thought["text"], "text": "  担心路上找不到人帮忙  "}
    assert (await client.patch(path, headers=other, json=patch)).status_code == 404
    assert (await client.delete(path, headers=other)).status_code == 404
    for invalid in [" ", "x" * 401]:
        assert (await client.patch(path, headers=owner,
                                  json={**patch, "text": invalid})).status_code == 422
    assert (await client.patch(path, headers=owner, json=patch)).status_code == 204
    assert (await client.patch(path, headers=owner,
                              json={**patch, "text": "过期的修改"})).status_code == 409
    entry = (await client.get(DIARY, headers=owner)).json()[0]
    assert entry["note"] == entry["chat_cards"]["thought"] == patch["text"].strip()
    reflection = {"note": "那天出门前", "reflection": {"thought": "我写下的回顾"}}
    assert (await client.put(f"{DIARY}/{source}/reflection", headers=owner,
                            json=reflection)).status_code == 200
    feel = GRAPH + "/" + feeling["id"]
    assert (await client.patch(feel, headers=owner, json={
        "original": "紧张", "text": "有些不安",
    })).status_code == 204
    assert (await client.delete(path, headers=owner)).status_code == 204
    graph = (await client.get(GRAPH, headers=owner)).json()
    assert [n["text"] for n in graph["nodes"]] == ["有些不安"]
    assert not graph["edges"]
    entry = (await client.get(DIARY, headers=owner)).json()[0]
    assert entry["reflection"]["thought"] == "我写下的回顾"
    assert entry["note"] == "那天出门前"
    assert entry["chat_cards"]["feeling"] == "有些不安"
    assert (await client.delete(feel, headers=owner)).status_code == 204
    assert (await client.get(GRAPH, headers=owner)).json()["nodes"] == []
    assert len((await client.get(LOGS, headers=owner)).json()) == 1
    assert (await db_session.get(Message, source)).content.startswith("怕出门后会低")


async def test_only_current_confirmation_is_removed_even_with_same_source(client, db_session):
    owner, uid = await account(client, db_session)
    other, _ = await account(client, db_session)
    source = await confirm(client, db_session, uid, owner)
    entry = f"{DIARY}/{source}"
    first_graph = (await client.get(GRAPH, headers=owner)).json()
    first_logs = (await client.get(LOGS, headers=owner)).json()
    assert (await client.delete(entry, headers=owner)).status_code == 204
    assert (await client.get(GRAPH, headers=owner)).json() == first_graph
    assert (await client.get(LOGS, headers=owner)).json() == first_logs
    await client.put(f"{DIARY}/from-chat/{source}", headers=owner, json=CARDS)
    logs = (await client.get(LOGS, headers=owner)).json()
    new = next(log for log in logs if log not in first_logs)
    log_path = LOGS + "/" + new["id"]
    patch = {"kind": "extra_check", "count": 2, "text": "出门前多确认了两次"}
    assert (await client.patch(log_path, headers=other, json=patch)).status_code == 404
    for bad in ({"count": 51}, {"text": " "}, {"kind": None}, {"kind": "unknown"}):
        assert (await client.patch(log_path, headers=owner, json={**patch, **bad})).status_code == 422
    assert (await client.patch(log_path, headers=owner,
                              json={**patch, "text": "坐了一会儿"})).status_code == 409
    result = await client.patch(log_path, headers=owner, json=patch)
    assert result.status_code == 200, result.text
    assert result.json()["occurred_at"] == new["occurred_at"]
    assert result.json()["id"] != new["id"]
    assert (await client.patch(log_path, headers=owner, json=patch)).status_code == 404
    diary = (await client.get(DIARY, headers=owner)).json()[0]
    assert diary["chat_cards"]["actions"][1] == patch
    due = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    assert (await client.put(entry + "/follow-up", headers=owner,
                            json={"due_at": due})).status_code == 200
    together = entry + "?include_cards=true"
    await client.delete(together, headers=other)
    assert len((await client.get(GRAPH, headers=owner)).json()["nodes"]) == 4
    assert (await client.delete(together, headers=owner)).status_code == 204
    assert (await client.get(DIARY, headers=owner)).json() == []
    assert (await client.get(GRAPH, headers=owner)).json() == first_graph
    assert (await client.get(LOGS, headers=owner)).json() == first_logs
    exported = (await client.get(PROFILE + "/export", headers=owner)).json()
    assert [row["id"] for row in exported["fear_behavior_logs"]] == [first_logs[0]["id"]]
    withdrawn = await db_session.scalars(select(FearBehaviorLog).where(
        FearBehaviorLog.user_id == uid, FearBehaviorLog.deleted_at.is_not(None)
    ))
    assert {row.note for row in withdrawn} == {"没去走路", patch["text"]}
    assert not await db_session.scalar(select(ProactiveCareTask).where(
        ProactiveCareTask.user_id == uid,
        ProactiveCareTask.status == ProactiveCareTaskStatus.SCHEDULED,
        ProactiveCareTask.rule_id == "diary_follow_up",
    ))
