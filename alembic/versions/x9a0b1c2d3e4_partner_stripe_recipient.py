"""Partner Stripe recipient: the partner on Stripe Global Payouts

Revision ID: x9a0b1c2d3e4
Revises: w8f9a0b1c2d3
Create Date: 2026-10-16 12:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "x9a0b1c2d3e4"
down_revision: Union[str, Sequence[str]] = "w8f9a0b1c2d3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "partners" not in inspector.get_table_names():
        return
    # The app also adds it on startup (main.py) — only when missing
    if "stripe_recipient_id" not in {c["name"] for c in inspector.get_columns("partners")}:
        op.add_column("partners", sa.Column("stripe_recipient_id", sa.String(64), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "partners" in inspector.get_table_names() and \
            "stripe_recipient_id" in {c["name"] for c in inspector.get_columns("partners")}:
        op.drop_column("partners", "stripe_recipient_id")
