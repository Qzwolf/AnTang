"""Handle a standalone diary appointment or receipt query before any model can promise it."""

import re
import unicodedata
from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.agents.relative_day import subjective_day
from antang_api.models import (
    ProactiveCareSettings,
    ProactiveCareTask,
    ProactiveCareTaskKind,
)
from antang_api.models import (
    ProactiveCareTaskStatus as Status,
)
from antang_api.models.psychosocial import FearDiaryEntry
from antang_api.proactive_care.diary_booking import schedule_diary

_NUM = r"(?:[0-9]{1,2}|[一二两三四五六七八九]?十[一二三四五六七八九]?|[零一二两三四五六七八九])"
_CLOCK = re.compile(
    rf"(?:(今天|明天|后天|明早|今晚|明晚)|([0-9]{{1,2}})月([0-9]{{1,2}})[日号])的?"
    rf"(凌晨|上午|早上|中午|下午|晚上)?({_NUM})(?::([0-9]{{2}})|点(?:(半|{_NUM})分?)?)"
)
_RELATIVE = re.compile(rf"({_NUM})分钟后")
_DIARY = r"(?:按(?:照)?|根据|围绕|就|针对)?(?:我(?:的)?)?(?:最近|最新|最后)(?:的)?(?:一|1)?(?:篇|条|则|次)?(?:的)?(?:担心|心理|恐惧)?日记(?:的?内容)?"
_ACTION = r"(?:再|来|给我|对我|主动|帮我|安排|预约|约|做)?(?:一次)?(?:的)?(?:测试)?回访(?:一下|一次)?(?:我)?"
_REQUEST = re.compile(
    rf"(?:请|麻烦)?(?:你)?(?:帮我|给我)?(?:{_DIARY}{_ACTION}|{_ACTION}{_DIARY})(?:吧|谢谢)?"
)
_QUERY = re.compile(
    r"where(?:is|'s)(?:your|my)(?:review|follow-?up)message|"
    r"(?:请|帮我|请帮我)?(?:查一下|查查|查询|查看|看看)?(?:我的|你的|这次|那条|上次)?(?:日记)?回访"
    r"(?:消息|预约|计划|提醒)?(?:在哪(?:里)?|呢|进度|状态|约上了吗|成功了吗|什么时候|安排好了吗|发了吗|到了吗)?|"
    r"(?:为什么|怎么|我)?(?:还)?(?:没|没有|没收到|没有收到)(?:你的|我的)?(?:日记)?回访(?:我|消息|提醒)?"
)
_EXAMPLE = "请把日记和时间写在一起，例如“明天上午十点按最新一条日记回访我”。"


def _number(token: str) -> int:
    if token.isdigit():
        return int(token)
    digits = "零一二三四五六七八九"
    token = token.replace("两", "二")
    if "十" in token:
        tens, units = token.split("十")
        return (digits.index(tens) if tens else 1) * 10 + digits.index(units or "零")
    return digits.index(token)


def _appointment(text: str, now: datetime) -> tuple[str, datetime | None]:
    """Remove exactly one time expression. Reject conflicts instead of guessing."""
    relative = _RELATIVE.search(text)
    if relative:
        minutes = _number(relative[1])
        return _RELATIVE.sub("", text, count=1), (
            (now.astimezone(UTC) + timedelta(minutes=minutes)).astimezone(now.tzinfo)
            if minutes
            else None
        )
    match = _CLOCK.search(text)
    if not match:
        return text, None
    rest = _CLOCK.sub("", text, count=1)
    day, month, date, marker, hour_text, mm, minute_text = match.groups()
    marker = marker or {"明早": "上午", "今晚": "晚上", "明晚": "晚上"}.get(day)
    try:
        hour = _number(hour_text)
        minute = 30 if minute_text == "半" else _number(mm or minute_text or "0")
        if not marker and mm is None and 1 <= hour <= 7:
            return rest, None
        if marker and not 1 <= hour <= 12:
            return rest, None
        if marker in ("下午", "晚上") or (marker == "中午" and hour <= 3):
            hour = hour % 12 + 12
        elif marker == "凌晨" and hour == 12:
            hour = 0
        if month:
            target = now.date().replace(month=int(month), day=int(date))
        elif day in ("今天", "今晚"):
            target = now.date()
        else:
            target = subjective_day(now) + timedelta(days=2 if day == "后天" else 1)
        due = datetime(
            target.year, target.month, target.day, hour, minute, tzinfo=now.tzinfo
        )
        if due.replace(fold=1).utcoffset() != due.utcoffset():
            return rest, None
        return rest, due
    except ValueError:
        return rest, None


def _topic(note: str) -> str | None:
    # Explicit "按日记内容" permits a coarse topic, never forwarding diary text or instructions.
    if ("低血糖" in note or "血糖低" in note) and any(
        when in note for when in ("夜里", "昨晚", "晚上", "夜间", "睡前", "半夜")
    ):
        return (
            "夜间低血糖的担心与睡前准备"
            if any(term in note for term in ("备糖", "准备", "备了", "多吃"))
            else "夜间低血糖的担心"
        )
    for term, label in (
        ("羽毛球", "打羽毛球"),
        ("运动", "运动"),
        ("睡前", "睡前"),
        ("夜里", "夜里"),
        ("晚上", "晚上"),
        ("夜间", "夜间"),
        ("打球", "打球"),
        ("出门", "出门"),
    ):
        if term in note:
            return label + (
                "的感受" if label in {"睡前", "夜里", "晚上", "夜间"} else "时的感受"
            )
    return None


def _receipt(task: ProactiveCareTask, zone: ZoneInfo) -> str:
    when = task.due_at.astimezone(zone).strftime("%Y年%m月%d日 %H:%M")
    if task.status == Status.SCHEDULED:
        return f"日记回访已预约在 {when}（{zone.key}）。到时可在对话侧边栏查看「日记回访」。免打扰和联系上限可能让回访延后或过期。可在「心理 → 担心日记」查看或取消。"
    if task.status == Status.RUNNING:
        return f"{when} 的日记回访正在处理，还没有发出。"
    if task.status == Status.COMPLETED:
        return "日记回访已发出。可在对话侧边栏查看「日记回访」或早期的「关怀消息」。"
    if task.status == Status.CANCELLED:
        return "最近一次日记回访已取消。这次没有重新预约。"
    original = (
        (task.expires_at - timedelta(hours=24))
        .astimezone(zone)
        .strftime("%Y年%m月%d日 %H:%M")
    )
    return f"最近一次日记预约在 {original}，回访没能发出。之后没有新的预约。" + _EXAMPLE


async def handle_diary_request(
    session: AsyncSession,
    user_id: UUID,
    text: str,
    *,
    sent_at: datetime,
) -> str | None:
    """None leaves ordinary conversation, quoted diary entries and medical questions alone."""
    if len(text) > 120 or "\n" in text.strip():
        return None
    clean = re.sub(r"[\s,。!]+", "", unicodedata.normalize("NFKC", text)).lower()
    query = bool(_QUERY.fullmatch(clean.rstrip("?")))
    if not query and not ("日记" in clean and "回访" in clean):
        return None
    settings = await session.get(ProactiveCareSettings, user_id)
    if not settings:
        return "找不到回访设置，无法核对预约。"
    zone = ZoneInfo(settings.timezone)
    if query:
        task = await session.scalar(
            select(ProactiveCareTask)
            .where(
                ProactiveCareTask.user_id == user_id,
                ProactiveCareTask.kind == ProactiveCareTaskKind.DIARY_FOLLOW_UP,
            )
            .order_by(ProactiveCareTask.created_at.desc(), ProactiveCareTask.id.desc())
            .limit(1)
        )
        return _receipt(task, zone) if task else "没有查到日记回访预约。" + _EXAMPLE
    rest, due = _appointment(clean, sent_at.astimezone(zone))
    if not _REQUEST.fullmatch(rest):
        # Only interrupt scheduling language. Pass unrelated dialogue and health concerns through.
        if (
            _REQUEST.fullmatch(rest.rstrip("?吗呢"))
            or re.fullmatch(
                r"(?:取消|不要|别|请取消|不想|请不要|改约)?(?:我的|这次)?日记回访[?]?",
                clean,
            )
            or _REQUEST.fullmatch(
                re.sub(
                    r"^(?:今天|明天|后天|明早|明晚|今晚|每天|晚点|稍后|不要|别)(?:上午|下午|晚上)?",
                    "",
                    rest,
                )
            )
        ):
            return (
                "这次没有新增或更改日记预约。要改约或取消，请到「心理 → 担心日记」。"
                + _EXAMPLE
            )
        return None
    if due is None or due.astimezone(UTC) <= datetime.now(UTC):
        return "这次没有预约。请写清未来的日期和时间，上午、下午也请注明。" + _EXAMPLE
    entry = await session.scalar(
        select(FearDiaryEntry)
        .where(FearDiaryEntry.user_id == user_id, FearDiaryEntry.grouped_visit_id.is_(None))
        .order_by(FearDiaryEntry.created_at.desc(), FearDiaryEntry.id.desc())
        .limit(1)
        .with_for_update()
    )
    if entry is None:
        return "你还没有保存担心日记，这次没有预约。可以先在「心理 → 担心日记」写一条。"
    topic = _topic(entry.note) if "内容" in clean else None
    try:
        task = await schedule_diary(session, entry, due, topic)
    except HTTPException as error:
        return str(error.detail)
    detail = f"回访话题是“{topic}”。" if topic else "到时只会邀请你回顾这篇日记。"
    return "已选中你最新保存的那篇日记。" + detail + _receipt(task, zone)
