"""cruises: next sailings after the first (JSON list of start / return dates)

Revision ID: n9c0d1e2f3a4
Revises: m8b9c0d1e2f3
Create Date: 2026-10-07 12:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "n9c0d1e2f3a4"
down_revision: Union[str, Sequence[str]] = "m8b9c0d1e2f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("cruises")}
    # The app also adds it on startup (main.py) — only add it when missing.
    if "next_sailings" not in existing:
        op.add_column("cruises", sa.Column("next_sailings", sa.Text(), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("cruises")}
    if "next_sailings" in existing:
        op.drop_column("cruises", "next_sailings")
