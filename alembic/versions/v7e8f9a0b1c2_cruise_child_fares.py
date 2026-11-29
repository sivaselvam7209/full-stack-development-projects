"""Cruise child fares: free up to an age, half price up to another

Revision ID: v7e8f9a0b1c2
Revises: u6d7e8f9a0b1
Create Date: 2026-10-14 14:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "v7e8f9a0b1c2"
down_revision: Union[str, Sequence[str]] = "u6d7e8f9a0b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = ("child_free_max_age", "child_half_max_age")


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "cruises" not in inspector.get_table_names():
        return
    have = {c["name"] for c in inspector.get_columns("cruises")}
    # The app also adds these on startup (main.py) — only add the missing ones.
    for name in COLUMNS:
        if name not in have:
            op.add_column("cruises", sa.Column(name, sa.Integer(), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "cruises" not in inspector.get_table_names():
        return
    have = {c["name"] for c in inspector.get_columns("cruises")}
    for name in COLUMNS:
        if name in have:
            op.drop_column("cruises", name)
