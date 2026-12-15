"""Patient-confirmed fear diary, independent of chat and clinical records."""

from alembic import op
import sqlalchemy as sa

revision = "z6c7d8e9f0a1"
down_revision = "x4a5b6c7d8e9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "fear_diary_entries",
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("note", sa.String(2000), nullable=False),
        sa.Column("question", sa.String(128)),
        sa.Column("answer", sa.String(2000)),
        sa.Column("summary", sa.String(4002)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )


def downgrade() -> None:
    op.drop_table("fear_diary_entries")
