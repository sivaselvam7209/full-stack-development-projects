"""chat_messages: live translation (language, translation, translation_status)

Revision ID: p1e2f3a4b5c6
Revises: c6d4a81e9f20
Create Date: 2026-10-08 21:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "p1e2f3a4b5c6"
down_revision: Union[str, Sequence[str]] = "c6d4a81e9f20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = (
    ("language", sa.String(5)),
    ("translation", sa.Text()),
    ("translation_status", sa.String(10)),
)


def upgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("chat_messages")}
    # The app also adds them on startup (main.py) — only add what's missing.
    for name, type_ in COLUMNS:
        if name not in existing:
            op.add_column("chat_messages", sa.Column(name, type_, nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("chat_messages")}
    for name, _ in reversed(COLUMNS):
        if name in existing:
            op.drop_column("chat_messages", name)
