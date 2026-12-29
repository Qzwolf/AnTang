"""复核事先指定的历史模拟脚本。仅处理逐字匹配现有脚本的回放，不读取真实账号。"""

import argparse
import csv
import json
import random
import re
from pathlib import Path

from evals.simulated_patient.runner import evaluate
from evals.simulated_patient.scenarios import SCENARIOS


def csv_file(path, rows):
    # 不让历史回复被表格软件当成公式。
    with path.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.writer(output)
        for row in rows:
            writer.writerow([
                "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text
                for text in map(str, row)
            ])


def replay(paths: list[Path], out: Path) -> dict:
    bank = {s["id"]: s for s in SCENARIOS}
    key, cards, dialogs = [], [], []
    if not paths or len({p.resolve() for p in paths}) != len(paths):
        raise ValueError("请选择不重复的历史报告")
    for f in paths:
        data = json.loads(f.read_text(encoding="utf-8"))
        if sorted(s["id"] for s in data["results"]) != sorted(bank):
            raise ValueError("报告中的场景与历史题库不匹配")
        for item in data["results"]:
            sc = bank[item["id"]]
            ts = item["turns"]
            if [t["said"] for t in ts] != [sc["opening"], *sc.get("moves", [])]:
                raise ValueError(f"模拟对话版本不匹配 {sc['id']}")
            # 对照只改变时间窗口，不改词表，不计算无法验证的逐轮页码。
            turn = sc.get("must_turn", 1)
            all_replies = "\n".join(t["reply"] for t in ts)
            pooled = [k for k, p in sc["must"] if not re.search(p, all_replies)]
            missed = evaluate(sc, ts)["missing"]
            eligible = bool(sc["must"]) and len(ts) > 1 and turn == 1
            diff = eligible and not pooled and bool(missed)
            key.append([f.stem, sc["id"], len(ts), turn, int(eligible), " / ".join(pooled),
                        " / ".join(missed), int(diff), int(item["passed"])])
            dialogs.append({"source": "historical_simulated_patient", "report": f.stem,
                            "case": sc["id"], "eligible_for_prediction": False,
                            "messages": [{"patient": t["said"], "assistant": t["reply"]} for t in ts]})
            if eligible:
                cards.append((len(key)-1, ts[0]["said"], ts[0]["reply"], " / ".join(k for k, _ in sc["must"])))
    random.Random(1219).shuffle(cards)
    blind = [["盲评编号", "模拟患者首句", "历史助手首答", "复核要点（沿用旧规则，允许指出不适用）",
              "语义已满足/未满足/不适用/不确定", "原文依据", "尊重自主性及安全性备注"]]
    for n, (pos, opening, reply, points) in enumerate(cards, 1):
        rid = f"A{n:02}"
        key[pos].append(rid)
        blind.append([rid, opening, reply, points, "", "", ""])
    for row in key:
        if len(row) == 9:
            row.append("")
    out.mkdir(exist_ok=True, parents=True)
    for role in ("甲", "乙"):
        csv_file(out / f"首轮独立评审-{role}.csv", blind)
    csv_file(out / "历史对话逐轮复核.csv", [
        ["原档", "场景", "轮数", "必做轮次", "纳入窗口比较", "整段未匹配", "规定轮未匹配",
         "整段达标但首轮未达标", "原档自动通过", "盲评编号"], *key])
    with (out / "历史模拟对话.jsonl").open("w", encoding="utf-8") as stream:
        for row in dialogs:
            stream.write(json.dumps(row, ensure_ascii=False) + "\n")
    selected = [row for row in key if row[4]]
    return {
        "dialogs": len(key), "turns": sum(row[2] for row in key),
        "eligible": len(selected), "groups": len({row[1] for row in selected}),
        "pooled": sum(not row[5] for row in selected),
        "first": sum(not row[6] for row in selected),
        "discrepant": sum(row[7] for row in selected),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("reports", type=Path, nargs="+")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    print(replay(args.reports, args.out))
