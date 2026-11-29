"""add decks, amenities, cabin_amenities, partner_accounts tables and cabin builder columns

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-09-23 13:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c3d4e5f6a7b8"
down_revision: Union[str, Sequence[str]] = "b2c3d4e5f6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if not inspector.has_table("decks"):
        op.create_table(
            "decks",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="Active"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("name", name="uq_decks_name"),
        )

    if not inspector.has_table("amenities"):
        op.create_table(
            "amenities",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("name", sa.String(length=150), nullable=False),
            sa.Column("amenity_type", sa.String(length=100), nullable=True),
            sa.Column("category", sa.String(length=50), nullable=True, server_default="CABIN_AMENITY"),
            sa.Column("tier", sa.String(length=50), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("name", name="uq_amenities_name"),
        )

    if not inspector.has_table("cabin_amenities"):
        op.create_table(
            "cabin_amenities",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("cabin_id", sa.Integer(), nullable=False),
            sa.Column("amenity_id", sa.Integer(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.ForeignKeyConstraint(["cabin_id"], ["cabins.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["amenity_id"], ["amenities.id"], ondelete="CASCADE"),
            sa.UniqueConstraint("cabin_id", "amenity_id", name="uq_cabin_amenities_cabin_amenity"),
        )

    if not inspector.has_table("partner_accounts"):
        op.create_table(
            "partner_accounts",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("partner_id", sa.Integer(), nullable=False),
            sa.Column("account_holder_name", sa.String(length=100), nullable=False),
            sa.Column("account_type", sa.String(length=30), nullable=False),
            sa.Column("bank_name", sa.String(length=100), nullable=False),
            sa.Column("account_number", sa.String(length=18), nullable=False),
            sa.Column("swift_bic", sa.String(length=11), nullable=False),
            sa.Column("currency", sa.String(length=3), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.ForeignKeyConstraint(["partner_id"], ["users.id"]),
            sa.UniqueConstraint("partner_id", name="uq_partner_accounts_partner_id"),
        )

    # `cabins` already exists — add the new builder columns idempotently,
    # all nullable so the pre-existing /cabins API and booking flow (which
    # rely on cabin_type/price/inclusions/cruise_id) are unaffected.
    existing_cabin_cols = {c["name"] for c in inspector.get_columns("cabins")}
    cabin_additions = [
        ("deck_id", sa.Integer(), None),
        ("admin_id", sa.Integer(), None),
        ("partner_id", sa.Integer(), None),
        ("capacity", sa.Integer(), None),
        ("description", sa.Text(), None),
        ("baseprice", sa.Float(), None),
        ("totalprice", sa.Float(), None),
        ("totalcabins", sa.Integer(), None),
        ("availablecabins", sa.Integer(), None),
        ("status", sa.String(length=20), "Active"),
    ]
    for col_name, col_type, default in cabin_additions:
        if col_name not in existing_cabin_cols:
            op.add_column(
                "cabins",
                sa.Column(col_name, col_type, nullable=True, server_default=default),
            )
    if "deck_id" not in existing_cabin_cols:
        op.create_foreign_key("fk_cabins_deck_id", "cabins", "decks", ["deck_id"], ["id"])
    if "admin_id" not in existing_cabin_cols:
        op.create_foreign_key("fk_cabins_admin_id", "cabins", "admins", ["admin_id"], ["id"])
    if "partner_id" not in existing_cabin_cols:
        op.create_foreign_key("fk_cabins_partner_id", "cabins", "users", ["partner_id"], ["id"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if "cabins" in inspector.get_table_names():
        existing_cabin_cols = {c["name"] for c in inspector.get_columns("cabins")}
        for fk_name, col in (
            ("fk_cabins_deck_id", "deck_id"),
            ("fk_cabins_admin_id", "admin_id"),
            ("fk_cabins_partner_id", "partner_id"),
        ):
            if col in existing_cabin_cols:
                op.drop_constraint(fk_name, "cabins", type_="foreignkey")
        for col_name in (
            "deck_id", "admin_id", "partner_id", "capacity", "description",
            "baseprice", "totalprice", "totalcabins", "availablecabins", "status",
        ):
            if col_name in existing_cabin_cols:
                op.drop_column("cabins", col_name)

    if inspector.has_table("partner_accounts"):
        op.drop_table("partner_accounts")
    if inspector.has_table("cabin_amenities"):
        op.drop_table("cabin_amenities")
    if inspector.has_table("amenities"):
        op.drop_table("amenities")
    if inspector.has_table("decks"):
        op.drop_table("decks")
