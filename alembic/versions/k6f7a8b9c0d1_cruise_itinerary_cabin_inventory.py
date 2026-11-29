"""cruises: starting point + itinerary; cabins: view type + unit prefix; cabin seat inventory

Revision ID: k6f7a8b9c0d1
Revises: j5e6f7a8b9c0
Create Date: 2026-09-30 10:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "k6f7a8b9c0d1"
down_revision: Union[str, Sequence[str]] = "j5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if inspector.has_table("cruises"):
        cols = {c["name"] for c in inspector.get_columns("cruises")}
        if "starting_point" not in cols:
            op.add_column("cruises", sa.Column("starting_point", sa.String(length=150), nullable=True))
        if "itinerary" not in cols:
            op.add_column("cruises", sa.Column("itinerary", sa.Text(), nullable=True))

    if inspector.has_table("cabins"):
        cols = {c["name"] for c in inspector.get_columns("cabins")}
        if "view_type" not in cols:
            op.add_column("cabins", sa.Column("view_type", sa.String(length=30), nullable=True))
        if "code_prefix" not in cols:
            op.add_column("cabins", sa.Column("code_prefix", sa.String(length=10), nullable=True))

    if not inspector.has_table("cabin_units"):
        op.create_table(
            "cabin_units",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("cruise_id", sa.Integer(), nullable=False),
            sa.Column("cabin_id", sa.Integer(), nullable=False),
            sa.Column("cabin_code", sa.String(length=30), nullable=False),
            sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
            sa.PrimaryKeyConstraint("id"),
            sa.ForeignKeyConstraint(["cruise_id"], ["cruises.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["cabin_id"], ["cabins.id"], ondelete="CASCADE"),
            sa.UniqueConstraint("cruise_id", "cabin_code", name="uq_cabin_units_cruise_code"),
        )
        op.create_index("ix_cabin_units_id", "cabin_units", ["id"])
        op.create_index("ix_cabin_units_cruise_id", "cabin_units", ["cruise_id"])
        op.create_index("ix_cabin_units_cabin_id", "cabin_units", ["cabin_id"])

    if not inspector.has_table("cabin_unit_reservations"):
        op.create_table(
            "cabin_unit_reservations",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("unit_id", sa.Integer(), nullable=False),
            sa.Column("cruise_id", sa.Integer(), nullable=False),
            sa.Column("holder_key", sa.String(length=64), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=True),
            sa.Column("booking_id", sa.Integer(), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="held"),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("passenger_index", sa.Integer(), nullable=True),
            sa.PrimaryKeyConstraint("id"),
            sa.ForeignKeyConstraint(["unit_id"], ["cabin_units.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["cruise_id"], ["cruises.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
            sa.ForeignKeyConstraint(["booking_id"], ["bookings.id"], ondelete="CASCADE"),
        )
        op.create_index("ix_cabin_unit_reservations_id", "cabin_unit_reservations", ["id"])
        op.create_index("ix_cabin_unit_reservations_unit_id", "cabin_unit_reservations", ["unit_id"])
        op.create_index("ix_cabin_unit_reservations_cruise_id", "cabin_unit_reservations", ["cruise_id"])
        op.create_index("ix_cabin_unit_reservations_holder_key", "cabin_unit_reservations", ["holder_key"])
        op.create_index("ix_cabin_unit_reservations_booking_id", "cabin_unit_reservations", ["booking_id"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if inspector.has_table("cabin_unit_reservations"):
        op.drop_table("cabin_unit_reservations")
    if inspector.has_table("cabin_units"):
        op.drop_table("cabin_units")

    if inspector.has_table("cabins"):
        cols = {c["name"] for c in inspector.get_columns("cabins")}
        for col in ("code_prefix", "view_type"):
            if col in cols:
                op.drop_column("cabins", col)

    if inspector.has_table("cruises"):
        cols = {c["name"] for c in inspector.get_columns("cruises")}
        for col in ("itinerary", "starting_point"):
            if col in cols:
                op.drop_column("cruises", col)
