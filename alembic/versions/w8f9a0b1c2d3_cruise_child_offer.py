"""Cruise child offer: a percentage or an amount off (was always half price)

Revision ID: w8f9a0b1c2d3
Revises: v7e8f9a0b1c2
Create Date: 2026-10-14 15:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "w8f9a0b1c2d3"
down_revision: Union[str, Sequence[str]] = "v7e8f9a0b1c2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "cruises" not in inspector.get_table_names():
        return
    have = {c["name"] for c in inspector.get_columns("cruises")}
    # The app also adds these on startup (main.py) — only add the missing ones;
    # cruises saved while the offer was always half price keep 50 %.
    if "child_offer_type" not in have:
        op.add_column("cruises", sa.Column("child_offer_type", sa.String(10), nullable=True))
        op.execute("UPDATE cruises SET child_offer_type = 'percent' WHERE child_half_max_age IS NOT NULL")
    if "child_offer_value" not in have:
        op.add_column("cruises", sa.Column("child_offer_value", sa.Float(), nullable=True))
        op.execute("UPDATE cruises SET child_offer_value = 50 WHERE child_half_max_age IS NOT NULL")


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "cruises" not in inspector.get_table_names():
        return
    have = {c["name"] for c in inspector.get_columns("cruises")}
    for name in ("child_offer_value", "child_offer_type"):
        if name in have:
            op.drop_column("cruises", name)
