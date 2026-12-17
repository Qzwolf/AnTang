"""Remember the patient's pause independently of cadence and agreed appointments."""

from alembic import op

revision = "y5b6c7d8e9f0"
down_revision = "x4a5b6c7d8e9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Local prototypes already had these columns before the published diary
    # revision. Preserve existing opt-outs when the two histories converge.
    op.execute(
        "ALTER TABLE proactive_care_settings "
        "ADD COLUMN IF NOT EXISTS psychological_contacts_paused BOOLEAN NOT NULL DEFAULT FALSE, "
        "ADD COLUMN IF NOT EXISTS last_psychological_pause_at TIMESTAMPTZ"
    )


def downgrade() -> None:
    op.drop_column("proactive_care_settings", "last_psychological_pause_at")
    op.drop_column("proactive_care_settings", "psychological_contacts_paused")
