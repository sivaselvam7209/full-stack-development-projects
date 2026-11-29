"""cruise_distributions: cruises offered to B2B distribution agencies (External Distribution)

Revision ID: l7a8b9c0d1e2
Revises: k6f7a8b9c0d1
Create Date: 2026-10-01 10:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "l7a8b9c0d1e2"
down_revision: Union[str, Sequence[str]] = "k6f7a8b9c0d1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # The app also creates this table on startup (Base.metadata.create_all) —
    # only create it here when it isn't there yet.
    if not inspector.has_table("cruise_distributions"):
        op.create_table(
            "cruise_distributions",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("cruise_id", sa.Integer(), nullable=False),
            sa.Column("agency_id", sa.Integer(), nullable=False),
            sa.Column("assigned_by_admin_id", sa.Integer(), nullable=True),
            sa.PrimaryKeyConstraint("id"),
            sa.ForeignKeyConstraint(["cruise_id"], ["cruises.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["agency_id"], ["distribution_agencies.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["assigned_by_admin_id"], ["admins.id"]),
            sa.UniqueConstraint("cruise_id", "agency_id", name="uq_cruise_distribution"),
        )
        op.create_index("ix_cruise_distributions_id", "cruise_distributions", ["id"])
        op.create_index("ix_cruise_distributions_cruise_id", "cruise_distributions", ["cruise_id"])
        op.create_index("ix_cruise_distributions_agency_id", "cruise_distributions", ["agency_id"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if inspector.has_table("cruise_distributions"):
        op.drop_table("cruise_distributions")
