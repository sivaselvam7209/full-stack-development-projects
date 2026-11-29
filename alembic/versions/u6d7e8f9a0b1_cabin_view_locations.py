"""Cabin types' View / Location choices

Revision ID: u6d7e8f9a0b1
Revises: t5c6d7e8f9a0
Create Date: 2026-10-14 09:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "u6d7e8f9a0b1"
down_revision: Union[str, Sequence[str]] = "t5c6d7e8f9a0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    # The app also adds this on startup (main.py) — only add it when missing.
    if "cabins" in inspector.get_table_names() and "view_locations" not in {c["name"] for c in inspector.get_columns("cabins")}:
        op.add_column("cabins", sa.Column("view_locations", sa.Text(), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "cabins" in inspector.get_table_names() and "view_locations" in {c["name"] for c in inspector.get_columns("cabins")}:
        op.drop_column("cabins", "view_locations")
