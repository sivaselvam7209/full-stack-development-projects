"""traveler_details: store each passenger's gender

Revision ID: i4d5e6f7a8b9
Revises: h3c4d5e6f7a8
Create Date: 2026-09-29 17:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "i4d5e6f7a8b9"
down_revision: Union[str, Sequence[str]] = "h3c4d5e6f7a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if not inspector.has_table("traveler_details"):
        return
    cols = {c["name"] for c in inspector.get_columns("traveler_details")}
    if "gender" not in cols:
        op.add_column("traveler_details", sa.Column("gender", sa.String(length=10), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if inspector.has_table("traveler_details"):
        cols = {c["name"] for c in inspector.get_columns("traveler_details")}
        if "gender" in cols:
            op.drop_column("traveler_details", "gender")
