"""Store login events for asynchronous publication."""

import sqlalchemy as sa
from alembic import op

revision = "w20bf3c46e59"
down_revision = "v19ae2b35d48"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "login_event_outbox",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "kind IN ('registered', 'signed_in', 'refreshed', 'signed_out')",
            name="ck_login_event_outbox_kind",
        ),
    )
    op.create_index(
        "ix_login_event_outbox_available", "login_event_outbox", ["available_at", "id"]
    )


def downgrade() -> None:
    op.drop_table("login_event_outbox")
