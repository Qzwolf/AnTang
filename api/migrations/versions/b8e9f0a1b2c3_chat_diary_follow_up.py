"""Confirm cards from a chat turn and opt into a one-off diary follow-up."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "b8e9f0a1b2c3"
down_revision = ("a7d8e9f0a1b2", "y5b6c7d8e9f0")
branch_labels = None
depends_on = None

SOURCE = (
    "(kind = 'health_event' AND wearable_import_id IS NOT NULL "
    "AND care_plan_id IS NULL AND care_plan_revision IS NULL) OR "
    "(kind = 'routine_check_in' AND wearable_import_id IS NULL "
    "AND care_plan_id IS NULL AND care_plan_revision IS NULL) OR "
    "(kind = 'plan_follow_up' AND wearable_import_id IS NULL "
    "AND care_plan_id IS NOT NULL AND care_plan_revision IS NOT NULL) OR "
    "(kind = 'behavior_signal' AND wearable_import_id IS NULL "
    "AND care_plan_id IS NULL AND care_plan_revision IS NULL) OR "
    "(kind IN ('dual_risk_follow_up', 'diary_follow_up') AND wearable_import_id IS NULL "
    "AND care_plan_id IS NULL AND care_plan_revision IS NULL)"
)


def _source(condition):
    op.drop_constraint("ck_proactive_care_tasks_source", "proactive_care_tasks")
    op.create_check_constraint("ck_proactive_care_tasks_source", "proactive_care_tasks", condition)


def upgrade():
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE proactive_care_task_kind ADD VALUE IF NOT EXISTS 'diary_follow_up'")
    _source(SOURCE)
    op.add_column("proactive_care_settings", sa.Column(
        "psychological_signals_enabled", sa.Boolean(), nullable=False, server_default=sa.false()
    ))
    op.add_column("fear_diary_entries", sa.Column("chat_cards", JSONB()))
    op.add_column("fear_diary_entries", sa.Column(
        "follow_up_task_id", sa.Uuid(),
        sa.ForeignKey("proactive_care_tasks.id", ondelete="SET NULL")
    ))
    op.create_unique_constraint("uq_diary_followup", "fear_diary_entries", ["follow_up_task_id"])


def downgrade():
    # PostgreSQL keeps the unused enum label after this downgrade.
    op.drop_column("fear_diary_entries", "follow_up_task_id")
    op.drop_column("fear_diary_entries", "chat_cards")
    op.drop_column("proactive_care_settings", "psychological_signals_enabled")
    op.execute("DELETE FROM proactive_care_tasks WHERE kind = 'diary_follow_up'")
    _source(SOURCE.replace("IN ('dual_risk_follow_up', 'diary_follow_up')", "= 'dual_risk_follow_up'"))
