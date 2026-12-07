"""Index active glucose observations in clinical cursor order."""

import sqlalchemy as sa
from alembic import op

revision = "x31ce4d57f60"
down_revision = "w20bf3c46e59"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.create_index(
            "ix_glucose_active_patient_cursor",
            "glucose_readings",
            ["user_id", sa.text("measured_at DESC"), sa.text("id DESC")],
            postgresql_where=sa.text("revoked_at IS NULL"),
            postgresql_concurrently=True,
        )


def downgrade() -> None:
    with op.get_context().autocommit_block():
        op.drop_index(
            "ix_glucose_active_patient_cursor",
            table_name="glucose_readings",
            postgresql_concurrently=True,
        )
