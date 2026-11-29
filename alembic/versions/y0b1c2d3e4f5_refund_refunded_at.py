"""Refund refunded_at: when the admin completed the refund

Revision ID: y0b1c2d3e4f5
Revises: x9a0b1c2d3e4
Create Date: 2026-11-10 12:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y0b1c2d3e4f5"
down_revision: Union[str, Sequence[str]] = "x9a0b1c2d3e4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "refunds" not in inspector.get_table_names():
        return
    # The app also adds it on startup (main.py) — only when missing
    if "refunded_at" not in {c["name"] for c in inspector.get_columns("refunds")}:
        op.add_column("refunds", sa.Column("refunded_at", sa.DateTime(timezone=True), nullable=True))
        # Refunds completed before this column: their last update is when they were completed
        op.execute("UPDATE refunds SET refunded_at = COALESCE(updated_at, created_at) WHERE refund_status = 'Completed'")


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "refunds" in inspector.get_table_names() and \
            "refunded_at" in {c["name"] for c in inspector.get_columns("refunds")}:
        op.drop_column("refunds", "refunded_at")
