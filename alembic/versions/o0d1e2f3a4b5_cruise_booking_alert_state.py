"""cruises: booking state last pushed to travelers who saved the cruise

Revision ID: o0d1e2f3a4b5
Revises: n9c0d1e2f3a4
Create Date: 2026-10-07 13:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "o0d1e2f3a4b5"
down_revision: Union[str, Sequence[str]] = "n9c0d1e2f3a4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("cruises")}
    # The app also adds it on startup (main.py) — only add it when missing.
    if "booking_alert_state" not in existing:
        op.add_column("cruises", sa.Column("booking_alert_state", sa.String(10), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("cruises")}
    if "booking_alert_state" in existing:
        op.drop_column("cruises", "booking_alert_state")
