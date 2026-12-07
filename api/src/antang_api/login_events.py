from datetime import datetime
from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.models.login_event import LoginEventOutbox
from antang_api.settings import settings

LoginEventKind = Literal["registered", "signed_in", "refreshed", "signed_out"]


def enqueue_login_event(
    session: AsyncSession, kind: LoginEventKind, now: datetime
) -> None:
    if settings.java_login_events_enabled:
        session.add(LoginEventOutbox(kind=kind, occurred_at=now, available_at=now))
