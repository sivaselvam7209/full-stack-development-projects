"""add partner_payouts (Revenue & Commission payouts) and port_locations (route geocode cache)

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-09-24 16:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5f6a7b8c9d0"
down_revision: Union[str, Sequence[str]] = "d4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if not inspector.has_table("partner_payouts"):
        op.create_table(
            "partner_payouts",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("booking_id", sa.Integer(), sa.ForeignKey("bookings.id"), nullable=False),
            sa.Column("partner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("booking_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("commission_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("payout_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="processed"),
            sa.Column("reference", sa.String(length=120), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("processed_by_admin_id", sa.Integer(), sa.ForeignKey("admins.id"), nullable=True),
            sa.Column("processed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("booking_id", name="uq_partner_payouts_booking_id"),
        )
        op.create_index("ix_partner_payouts_id", "partner_payouts", ["id"])
        op.create_index("ix_partner_payouts_booking_id", "partner_payouts", ["booking_id"])
        op.create_index("ix_partner_payouts_partner_id", "partner_payouts", ["partner_id"])

    if not inspector.has_table("port_locations"):
        op.create_table(
            "port_locations",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("name_key", sa.String(length=150), nullable=False),
            sa.Column("name", sa.String(length=150), nullable=False),
            sa.Column("latitude", sa.Float(), nullable=True),
            sa.Column("longitude", sa.Float(), nullable=True),
            sa.Column("source", sa.String(length=20), nullable=False, server_default="geocoder"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_port_locations_id", "port_locations", ["id"])
        op.create_index("ix_port_locations_name_key", "port_locations", ["name_key"], unique=True)


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if inspector.has_table("port_locations"):
        op.drop_table("port_locations")
    if inspector.has_table("partner_payouts"):
        op.drop_table("partner_payouts")
