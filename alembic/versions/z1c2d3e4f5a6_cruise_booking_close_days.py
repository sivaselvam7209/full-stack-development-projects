"""Cruise booking_close_days: booking closes N days before each sailing

Revision ID: z1c2d3e4f5a6
Revises: y0b1c2d3e4f5
Create Date: 2026-11-13 12:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "z1c2d3e4f5a6"
down_revision: Union[str, Sequence[str]] = "y0b1c2d3e4f5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "cruises" not in inspector.get_table_names():
        return
    # The app also adds it on startup (main.py) — only when missing. Cruises
    # saved before it keep closing the day before departure (NULL).
    if "booking_close_days" not in {c["name"] for c in inspector.get_columns("cruises")}:
        op.add_column("cruises", sa.Column("booking_close_days", sa.Integer(), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "cruises" in inspector.get_table_names() and \
            "booking_close_days" in {c["name"] for c in inspector.get_columns("cruises")}:
        op.drop_column("cruises", "booking_close_days")
