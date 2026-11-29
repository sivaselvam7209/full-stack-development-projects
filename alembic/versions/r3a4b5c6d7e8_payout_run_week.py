"""partner_payout_runs.week_start: payments per payout week (Friday → Thursday)

Revision ID: r3a4b5c6d7e8
Revises: q2f3a4b5c6d7
Create Date: 2026-10-12 18:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "r3a4b5c6d7e8"
down_revision: Union[str, Sequence[str]] = "q2f3a4b5c6d7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if "partner_payout_runs" not in inspector.get_table_names():
        return
    # The app also adds it on startup (main.py) — only add it if missing.
    if "week_start" not in {c["name"] for c in inspector.get_columns("partner_payout_runs")}:
        op.add_column("partner_payout_runs", sa.Column("week_start", sa.Date(), nullable=True))
        op.create_index("ix_partner_payout_runs_week_start", "partner_payout_runs", ["week_start"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if "partner_payout_runs" in inspector.get_table_names() and \
            "week_start" in {c["name"] for c in inspector.get_columns("partner_payout_runs")}:
        op.drop_index("ix_partner_payout_runs_week_start", table_name="partner_payout_runs")
        op.drop_column("partner_payout_runs", "week_start")
