"""Keep opt-in, user-written reflections with the corresponding diary entry."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "a7d8e9f0a1b2"
down_revision = "z6c7d8e9f0a1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("fear_diary_entries", sa.Column("reflection", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("fear_diary_entries", "reflection")
