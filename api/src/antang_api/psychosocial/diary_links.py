"""Keep confirmed card corrections in sync without rewriting a completed reflection."""

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, select, update, func
from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.models import FearBehaviorLog, GraphNode
from antang_api.models.psychosocial import FearDiaryEntry
from antang_api.schemas.diary_cards import BehaviorCorrection, DiaryAction, DiaryCards


async def linked_entry(
    session: AsyncSession, card: GraphNode | FearBehaviorLog
) -> FearDiaryEntry | None:
    if card.source_message_id is None:
        return None
    entry = await session.scalar(
        select(FearDiaryEntry)
        .where(
            FearDiaryEntry.user_id == card.user_id,
            FearDiaryEntry.id == card.source_message_id,
        )
        .with_for_update()
    )
    if entry and str(card.id) in (entry.card_ids or {}).values():
        return entry
    return None


def update_link(entry: FearDiaryEntry | None, card_id: UUID, replacement: UUID | None = None) -> None:
    if entry is None:
        return
    links = dict(entry.card_ids or {})
    for slot, uid in (entry.card_ids or {}).items():
        if uid == str(card_id):
            del links[slot]
            if replacement is not None:
                links[slot] = str(replacement)
    entry.card_ids = links


def correct_card(
    entry: FearDiaryEntry | None,
    card_id: UUID,
    value: str | BehaviorCorrection,
) -> None:
    if entry is None:
        return
    ids = entry.card_ids or {}
    slot = next(key for key, uid in ids.items() if uid == str(card_id))
    cards = DiaryCards.model_validate(entry.chat_cards)
    if isinstance(value, str):
        if slot == "thought":
            cards.thought = value
        else:
            cards.feeling = value
    else:
        index = int(slot.removeprefix("action_"))
        if any(a.text == value.text for i, a in enumerate(cards.actions) if i != index):
            raise HTTPException(409, "这条日记中已经有相同的行为，请修改描述。")
        cards.actions[index] = DiaryAction(**value.model_dump())
    entry.chat_cards = cards.model_dump()
    # The original note is generated from the first nonempty field. Once the
    # user completes a reflection it becomes their own edited account.
    if entry.reflection is None:
        entry.note = cards.situation or cards.thought or cards.feeling or cards.actions[0].text


async def remove_linked_cards(session: AsyncSession, entry: FearDiaryEntry) -> None:
    nodes: list[UUID] = []
    logs: list[UUID] = []
    for slot, uid in (entry.card_ids or {}).items():
        (logs if slot.startswith("action_") else nodes).append(UUID(uid))
    if nodes:
        await session.execute(
            delete(GraphNode).where(
                GraphNode.user_id == entry.user_id,
                GraphNode.id.in_(nodes),
            )
        )
    if logs:
        await session.execute(
            update(FearBehaviorLog)
            .where(
                FearBehaviorLog.user_id == entry.user_id,
                FearBehaviorLog.id.in_(logs),
                FearBehaviorLog.deleted_at.is_(None),
            )
            .values(deleted_at=func.now())
        )
