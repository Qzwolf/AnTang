"""A single experience, proposed from the user's own words and editable before saving."""
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Excerpt = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]


ActionKind = Literal[
    "extra_check", "night_check", "comfort_meal", "exercise_avoidance",
    "insulin_hold", "insulin_change",
]


class NodeCorrection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    original: Excerpt
    text: Excerpt


class ActionDescription(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class DiaryAction(ActionDescription):
    kind: ActionKind | None = None
    count: int = Field(default=1, ge=1, le=50)


class BehaviorCorrection(ActionDescription):
    kind: ActionKind
    count: int = Field(ge=1, le=50, strict=True)


class DiaryCards(BaseModel):
    model_config = ConfigDict(extra="forbid")
    situation: Excerpt | None = None
    thought: Excerpt | None = None
    feeling: Excerpt | None = None
    actions: list[DiaryAction] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def validate_cards(self):
        if not (self.thought or self.feeling or self.actions):
            raise ValueError("请保留至少一项念头、感受或行为")
        if len({a.text for a in self.actions}) != len(self.actions):
            raise ValueError("请合并同一行为")
        return self

    def quoted_in(self, message: str) -> bool:
        phrases = [self.situation, self.thought, self.feeling, *(a.text for a in self.actions)]
        return all(part in message for part in phrases if part)


class ChatDiaryProposal(DiaryCards):
    source_message_id: UUID
