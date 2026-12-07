from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, Index, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from antang_api.database import Base


class LoginEventOutbox(Base):
    __tablename__ = "login_event_outbox"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('registered', 'signed_in', 'refreshed', 'signed_out')",
            name="ck_login_event_outbox_kind",
        ),
        Index("ix_login_event_outbox_available", "available_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    kind: Mapped[str] = mapped_column(String(24))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    available_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
