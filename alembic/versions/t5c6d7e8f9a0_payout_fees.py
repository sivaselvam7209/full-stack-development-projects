"""Payout fees taken from the partner's share

Revision ID: t5c6d7e8f9a0
Revises: s4b5c6d7e8f9
Create Date: 2026-10-13 17:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "t5c6d7e8f9a0"
down_revision: Union[str, Sequence[str]] = "s4b5c6d7e8f9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ADD = (
    ("partner_payout_runs", "provider", sa.String(10)),
    ("partner_payout_runs", "gross_amount", sa.Float()),
    ("partner_payout_runs", "fee_amount", sa.Float()),
    ("partner_payout_runs", "fee_breakdown", sa.Text()),
    ("partner_payouts", "fee_amount", sa.Float()),
)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    # The app also adds these on startup (main.py) — only add what's missing.
    for table, column, type_ in ADD:
        if table in inspector.get_table_names() and column not in {c["name"] for c in inspector.get_columns(table)}:
            op.add_column(table, sa.Column(column, type_, nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    for table, column, _ in reversed(ADD):
        if table in inspector.get_table_names() and column in {c["name"] for c in inspector.get_columns(table)}:
            op.drop_column(table, column)
