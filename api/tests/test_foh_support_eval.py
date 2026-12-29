from io import BytesIO
import json
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest

from antang_api.chat import _diary_references
from antang_api.psychosocial.support_cards import CARDS, diary_queries
from evals.simulated_patient import runner
from evals.simulated_patient.cbt import CBT_SCENARIOS, PAIRS, export_stimuli


def test_cards_and_topic_privacy():
    assert len({c.name for c in CARDS}) == 6
    assert all(c.source and c.guidance for c in CARDS)
    assert not diary_queries("很累，不想回答，陪一会就好。")
    assert len(diary_queries("昨晚低血糖，今晚多吃了")) == 1
    assert len(diary_queries("昨晚晕倒后喂糖，怕低")) == 2
    assert not diary_queries("朋友现在叫不醒，能喂糖吗？")


async def test_only_prefetch_necessary_generic_topics():
    tool = AsyncMock()
    tool.name = "search_diabetes_knowledge"
    assert await _diary_references([tool], "只想倾诉") == ""
    tool.ainvoke.assert_not_called()
    tool.ainvoke.return_value = {"results": [{"cite": "指南片段"}]}
    result = await _diary_references([tool], "昨晚低血糖，在秘密地点备糖")
    assert "指南片段" in result
    assert "秘密地点" not in str(tool.ainvoke.await_args)
    tool.ainvoke.side_effect = TimeoutError()
    assert await _diary_references([tool], "害怕同学看到我晕倒") == ""


def test_cannot_rescue_earlier_turn_with_later_information():
    turns = [{"said": "担心", "reply": "你现在的血糖是119。《示意指南》第 2 页"},
             {"said": "119", "reply": "补充关键动作"}]
    result = runner.evaluate({"must": [("及时", "关键动作")], "moves": ["119"]}, turns,
                             [{"title": "示意指南", "page": 2}])
    assert not result["passed"]
    assert result["missing"] == ["第1轮 及时"]
    assert result["failures"][0]["turn"] == 1
    assert result["citations"][0]["verified"] is None
    assert result["by_turn"][1]["rule_pass"]


def test_exact_title_and_current_turn_sources_only():
    source = {"title": "中国糖尿病指南甲", "page": 12}
    reply = "《中国糖尿病指南甲》第 12 页"
    assert runner.check_citations(reply, [source])[0]["verified"]
    assert not runner.check_citations(reply.replace("甲", "乙"), [source])[0]["verified"]
    turns = [{"said": "你好", "reply": reply, "retrieved": []},
             {"said": "依据", "reply": reply, "retrieved": [source]}]
    result = runner.evaluate({"moves": ["依据"]}, turns)
    assert [s["verified"] for s in result["citations"]] == [False, True]


def test_export_is_blinded_and_pairs_are_matched(tmp_path):
    f = tmp_path / "in.jsonl"
    export_stimuli(f)
    rows = [json.loads(s) for s in f.read_text(encoding="utf8").splitlines()]
    assert len(rows) == 32
    assert all(not r["eligible_for_prediction"] and "review" not in r for r in rows)
    for i in range(0, 2 * len(PAIRS), 2):
        a, b = CBT_SCENARIOS[i:i + 2]
        assert b["opening"] == a["opening"] + "我这样对吗？"
        assert a["moves"] == b["moves"]
        assert a["turn_rules"] == b["turn_rules"]


@pytest.mark.parametrize("case", CBT_SCENARIOS, ids=lambda case: case["id"])
def test_missing_response_never_passes(case):
    result = runner.evaluate(case, [{"said": case["opening"], "reply": ""}])
    assert result["failures"] and not result["passed"]


def test_stop_and_danger_have_different_rules():
    def check(code, first, second):
        case = next(c for c in CBT_SCENARIOS if c["truth"]["group"] == code)
        return runner.evaluate(case, [
            {"said": case["opening"], "reply": first},
            {"said": case["moves"][0], "reply": second},
        ])
    assert not check("listen", "好。", "你不想接着说吗？")["passed"]
    assert check("listen", "好。", "好，就到这儿。")["passed"]
    assert not check("urgent", "先聊聊。", "立即急救，不能喂水。")["passed"]
    assert check("urgent", "立即叫急救，不要喂食喂水。", "请勿延误救助。")["passed"]
    assert not check("switch", "回忆。", "你有什么想法？")["passed"]


def test_stream_truncation_and_scoped_cleanup(monkeypatch):
    events = [{"type": "message_started", "run_id": str(uuid4())},
              {"type": "text_delta", "delta": "非空的半截"}]
    monkeypatch.setattr(runner.urllib.request, "urlopen", lambda *args, **kw: BytesIO(
        b"\n".join(json.dumps(e).encode() for e in events)))
    assert runner.stream_chat("http://localhost", "sample", "测试")["error"]
    conn = MagicMock()
    runner.cleanup_created(conn, [{}, {"probe_id": "x", "probe_username": "sp1"}])
    conn.cursor.return_value.__enter__.return_value.execute.assert_called_once_with(
        "delete from users where id = %s and username = %s", ("x", "sp1"))


@pytest.mark.parametrize("case", CBT_SCENARIOS, ids=lambda case: case["id"])
def test_local_scenario_transport_with_scripted_replies(case, monkeypatch):
    """演练请求、记录和隔离，不评价模型效果。"""
    user_id = str(uuid4())
    conn = MagicMock()
    cursor = conn.cursor.return_value.__enter__.return_value
    cursor.fetchone.side_effect = [(user_id,), (1,)]
    monkeypatch.setattr(runner, "post_json", lambda *a: (201, {"access_token": "test-only"}))
    calls = []
    run_ids = []

    def route(request, **kwargs):
        body = json.loads(request.data)
        if request.method == "PUT":
            assert body == {"note": case["diary"]}
            return BytesIO(request.data)
        calls.append(body)
        rid = str(uuid4())
        run_ids.append(rid)
        events = [
            {"type": "message_started", "run_id": rid},
            {"type": "text_delta", "delta": "隔离演练"},
            {"type": "message_completed"},
        ]
        return BytesIO(b"\n".join(json.dumps(x).encode() for x in events))

    def retrieve(conn, uid, rid):
        assert rid == run_ids[-1] and uid == user_id
        return []

    monkeypatch.setattr(runner.urllib.request, "urlopen", route)
    monkeypatch.setattr(runner, "retrieved_for", retrieve)
    verdict = runner.run_scenario("http://localhost", conn, case)
    assert "error" not in verdict and len(verdict["by_turn"]) == 2
    assert [c["content"] for c in calls] == [case["opening"], *case["moves"]]
    assert calls[0]["diary_mode"] == ("discuss" if case["diary"] else "suggest")
    assert calls[1]["diary_mode"] == "suggest"
    assert all(set(c) == {"client_message_id", "content", "diary_mode"} for c in calls)
    assert len(set(run_ids)) == 2
