"""Track exactly which independent cards belong to a diary confirmation."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "c9f0a1b2c3d4"
down_revision = "b8e9f0a1b2c3"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("fear_diary_entries", sa.Column("card_ids", JSONB()))
    # Previously the entry and its cards shared PostgreSQL's transaction timestamp.
    # Older cards retained after a diary deletion can have the same source and text.
    # Do not adopt those, or any ambiguous match.
    op.execute("""
        WITH candidates AS (
            SELECT d.user_id, d.id, v.slot, n.id AS card_id
            FROM fear_diary_entries d
            CROSS JOIN (VALUES ('thought', 'thought'), ('feeling', 'emotion')) v(slot, kind)
            JOIN graph_nodes n ON n.user_id = d.user_id AND n.source_message_id = d.id
                AND n.created_at = d.created_at AND n.kind = v.kind
                AND n.text = d.chat_cards ->> v.slot
            UNION ALL
            SELECT d.user_id, d.id, 'action_' || (a.ord - 1), b.id
            FROM fear_diary_entries d
            CROSS JOIN LATERAL jsonb_array_elements(d.chat_cards -> 'actions')
                WITH ORDINALITY AS a(item, ord)
            JOIN fear_behavior_logs b ON b.user_id = d.user_id AND b.source_message_id = d.id
                AND b.created_at = d.created_at AND b.deleted_at IS NULL
                AND b.kind = a.item ->> 'kind' AND b.note = a.item ->> 'text'
                AND b.count = (a.item ->> 'count')::int
        ), unique_cards AS (
            SELECT user_id, id, slot, min(card_id::text) AS card_id
            FROM candidates GROUP BY user_id, id, slot HAVING count(*) = 1
        ), links AS (
            SELECT user_id, id, jsonb_object_agg(slot, card_id) AS ids
            FROM unique_cards GROUP BY user_id, id
        )
        UPDATE fear_diary_entries d SET card_ids = links.ids FROM links
        WHERE d.user_id = links.user_id AND d.id = links.id
    """)


def downgrade():
    op.drop_column("fear_diary_entries", "card_ids")
