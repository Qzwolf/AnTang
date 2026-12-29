"""Link delivered diary invitations to their actual opening messages."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "e1b2c3d4e5f6"
down_revision = "d0a1b2c3d4e5"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "conversations",
        sa.Column(
            "is_diary_visit", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )
    op.create_table(
        "diary_visits",
        sa.Column(
            "task_id",
            sa.Uuid(),
            sa.ForeignKey("proactive_care_tasks.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("user_id", sa.Uuid(), nullable=False, index=True),
        sa.Column("entry_id", sa.Uuid(), nullable=False),
        sa.Column(
            "opening_id",
            sa.Uuid(),
            sa.ForeignKey("messages.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("topic", sa.String(80)),
        sa.Column(
            "marked_ids", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.ForeignKeyConstraint(
            ["user_id", "entry_id"],
            ["fear_diary_entries.user_id", "fear_diary_entries.id"],
            ondelete="CASCADE",
        ),
    )
    op.add_column("fear_diary_entries", sa.Column("grouped_visit_id", sa.Uuid()))
    op.create_foreign_key(
        "fk_diary_group_visit",
        "fear_diary_entries",
        "diary_visits",
        ["grouped_visit_id"],
        ["task_id"],
        ondelete="SET NULL",
    )
    # Restore only proven links. Do not move, delete, or hide historical entries.
    op.execute("""
        INSERT INTO diary_visits (task_id, user_id, entry_id, opening_id, topic)
        SELECT DISTINCT ON (t.id) t.id, d.user_id, d.id, m.id, d.follow_up_topic
          FROM fear_diary_entries d
          JOIN proactive_care_tasks t ON t.id = d.follow_up_task_id AND t.user_id = d.user_id
          JOIN agent_runs r ON r.trigger_care_task_id = t.id AND r.user_id = d.user_id
          JOIN messages m ON m.id = r.result_message_id AND m.user_id = d.user_id
          JOIN conversations c ON c.id = m.conversation_id AND c.user_id = d.user_id
         WHERE t.kind = 'diary_follow_up' AND t.status = 'completed'
           AND r.parent_run_id IS NULL AND r.status = 'completed'
           AND m.role = 'assistant' AND m.status = 'completed' AND c.kind = 'care'
         ORDER BY t.id, m.id
    """)


def downgrade():
    op.drop_constraint("fk_diary_group_visit", "fear_diary_entries", type_="foreignkey")
    op.drop_column("fear_diary_entries", "grouped_visit_id")
    op.drop_table("diary_visits")
    op.drop_column("conversations", "is_diary_visit")
