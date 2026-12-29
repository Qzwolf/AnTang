"""Optional user-selected invitation topic and one-time device reminder reservation."""

import sqlalchemy as sa
from alembic import op

revision = "d0a1b2c3d4e5"
down_revision = "c9f0a1b2c3d4"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("fear_diary_entries", sa.Column("follow_up_topic", sa.String(80)))
    op.add_column("proactive_care_settings", sa.Column("local_reminder_at", sa.DateTime(timezone=True)))


def downgrade():
    op.drop_column("proactive_care_settings", "local_reminder_at")
    op.drop_column("fear_diary_entries", "follow_up_topic")
