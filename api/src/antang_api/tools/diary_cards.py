from langchain.tools import ToolRuntime, tool

from antang_api.agents.runtime import AgentContext
from antang_api.schemas.diary_cards import DiaryCards


@tool
async def propose_diary_cards(runtime: ToolRuntime[AgentContext], cards: DiaryCards) -> dict:
    """为本轮用户亲述的同一段担心经历提议一张草稿，未获确认不保存。

    situation=情境，thought=念头，feeling=本人说出的感受。所有文字逐字摘自本轮，
    没有就留空。actions 每项用 text 放原话，count 放次数。只有明确因担心低血糖
    采取的行为才标注 kind：extra_check 额外测量、night_check 夜间确认、comfort_meal
    因担心加餐、exercise_avoidance 回避运动、insulin_hold 推迟或少打、
    insulin_change 自行调量。其余 kind 留空。可能正低血糖、时间不清或用户拒绝时勿用。
    """
    ctx = runtime.context
    if not ctx.diary_source or not cards.quoted_in(ctx.diary_source):
        return {"proposed": False, "reason": "只能摘录本轮用户原话，请检查文字。"}
    if ctx.diary_proposals:
        return {"proposed": False, "reason": "这一轮已有草稿。"}
    ctx.diary_proposals.append(cards)
    return {"proposed": True, "saved": False}
