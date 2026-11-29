"""bookings: made by a B2B distribution agency (Distribution API)

Revision ID: m8b9c0d1e2f3
Revises: l7a8b9c0d1e2
Create Date: 2026-10-05 10:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "m8b9c0d1e2f3"
down_revision: Union[str, Sequence[str]] = "l7a8b9c0d1e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = (
    ("agency_id", sa.Integer()),
    ("agency_reference", sa.String(80)),
    ("agency_commission_pct", sa.Float()),
    ("agency_commission_amount", sa.Float()),
)


def upgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("bookings")}
    # The app also adds these on startup (main.py) — only add what's missing.
    for name, type_ in COLUMNS:
        if name not in existing:
            op.add_column("bookings", sa.Column(name, type_, nullable=True))
    if "agency_id" not in existing:
        op.create_index("ix_bookings_agency_id", "bookings", ["agency_id"])
        op.create_foreign_key(
            "fk_bookings_agency_id", "bookings", "distribution_agencies",
            ["agency_id"], ["id"], ondelete="SET NULL",
        )


def downgrade() -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns("bookings")}
    if "agency_id" in existing:
        op.drop_constraint("fk_bookings_agency_id", "bookings", type_="foreignkey")
        op.drop_index("ix_bookings_agency_id", table_name="bookings")
    for name, _ in reversed(COLUMNS):
        if name in existing:
            op.drop_column("bookings", name)
