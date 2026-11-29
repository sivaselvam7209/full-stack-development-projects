"""multi-traveler bookings: traveler_details holds every passenger of a booking

Adds passenger_type / is_primary, makes session_key and passport_id_no
nullable, and drops the passport_id_no UNIQUE constraint (the same passport
can appear on more than one booking).

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-09-24 12:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d4e5f6a7b8c9"
down_revision: Union[str, Sequence[str]] = "c3d4e5f6a7b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if not inspector.has_table("traveler_details"):
        return

    cols = {c["name"] for c in inspector.get_columns("traveler_details")}
    if "passenger_type" not in cols:
        op.add_column("traveler_details", sa.Column("passenger_type", sa.String(length=50), nullable=True, server_default="Adult"))
    if "is_primary" not in cols:
        op.add_column("traveler_details", sa.Column("is_primary", sa.Integer(), nullable=True, server_default="0"))

    op.alter_column("traveler_details", "session_key", existing_type=sa.String(length=64), nullable=True)
    op.alter_column("traveler_details", "passport_id_no", existing_type=sa.String(length=100), nullable=True)

    for uc in inspector.get_unique_constraints("traveler_details"):
        if uc.get("column_names") == ["passport_id_no"] and uc.get("name"):
            op.drop_constraint(uc["name"], "traveler_details", type_="unique")


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if not inspector.has_table("traveler_details"):
        return

    cols = {c["name"] for c in inspector.get_columns("traveler_details")}
    if "is_primary" in cols:
        op.drop_column("traveler_details", "is_primary")
    if "passenger_type" in cols:
        op.drop_column("traveler_details", "passenger_type")
    # session_key / passport_id_no NOT NULL and the passport UNIQUE constraint are
    # not restored: multi-traveler rows may legitimately violate them.
