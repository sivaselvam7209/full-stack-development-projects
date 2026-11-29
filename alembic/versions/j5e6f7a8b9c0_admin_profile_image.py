"""admins: own profile_image column (admin photo was written to users.profile_image)

Revision ID: j5e6f7a8b9c0
Revises: i4d5e6f7a8b9
Create Date: 2026-09-29 17:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "j5e6f7a8b9c0"
down_revision: Union[str, Sequence[str]] = "i4d5e6f7a8b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if not inspector.has_table("admins"):
        return
    cols = {c["name"] for c in inspector.get_columns("admins")}
    if "profile_image" not in cols:
        op.add_column("admins", sa.Column("profile_image", sa.String(length=500), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if inspector.has_table("admins"):
        cols = {c["name"] for c in inspector.get_columns("admins")}
        if "profile_image" in cols:
            op.drop_column("admins", "profile_image")
