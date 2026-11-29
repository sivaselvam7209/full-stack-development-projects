"""chat_conversations: add support-desk status (open / in_progress / completed)

Revision ID: h3c4d5e6f7a8
Revises: g2b3c4d5e6f7
Create Date: 2026-09-29 15:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "h3c4d5e6f7a8"
down_revision: Union[str, Sequence[str]] = "g2b3c4d5e6f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if not inspector.has_table("chat_conversations"):
        return
    cols = {c["name"] for c in inspector.get_columns("chat_conversations")}
    if "status" not in cols:
        op.add_column(
            "chat_conversations",
            sa.Column("status", sa.String(length=20), nullable=False, server_default="open"),
        )
        # Conversations an admin has already replied to are in progress.
        op.execute(
            "UPDATE chat_conversations SET status = 'in_progress' "
            "WHERE id IN (SELECT DISTINCT conversation_id FROM chat_messages WHERE sender_role = 'admin')"
        )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if inspector.has_table("chat_conversations"):
        cols = {c["name"] for c in inspector.get_columns("chat_conversations")}
        if "status" in cols:
            op.drop_column("chat_conversations", "status")
