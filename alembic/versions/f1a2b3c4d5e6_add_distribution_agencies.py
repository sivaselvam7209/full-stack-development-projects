"""add distribution_agencies (Agency Management — B2B API-key distribution partners)

Revision ID: f1a2b3c4d5e6
Revises: e5f6a7b8c9d0
Create Date: 2026-09-29 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, Sequence[str]] = "e5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if not inspector.has_table("distribution_agencies"):
        op.create_table(
            "distribution_agencies",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("agency_code", sa.String(length=20), nullable=False),
            sa.Column("name", sa.String(length=150), nullable=False),
            sa.Column("contact_phone", sa.String(length=30), nullable=False),
            sa.Column("contact_email", sa.String(length=150), nullable=False),
            sa.Column("status", sa.Enum("ACTIVE", "INACTIVE", name="agencystatus"), nullable=False, server_default="ACTIVE"),
            sa.Column("commission_rate", sa.Float(), nullable=False, server_default="0"),
            sa.Column("total_users", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("api_key_hash", sa.String(length=128), nullable=True),
            sa.Column("api_key_last4", sa.String(length=4), nullable=True),
            sa.Column("created_by_admin_id", sa.Integer(), sa.ForeignKey("admins.id"), nullable=True),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("agency_code", name="uq_distribution_agencies_agency_code"),
        )
        op.create_index("ix_distribution_agencies_id", "distribution_agencies", ["id"])
        op.create_index("ix_distribution_agencies_agency_code", "distribution_agencies", ["agency_code"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if inspector.has_table("distribution_agencies"):
        op.drop_table("distribution_agencies")
    op.execute("DROP TYPE IF EXISTS agencystatus")
