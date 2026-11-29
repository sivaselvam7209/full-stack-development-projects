"""partner_accounts: allow multiple accounts per partner, add payout preferences + primary flag

Revision ID: g2b3c4d5e6f7
Revises: f1a2b3c4d5e6
Create Date: 2026-09-29 15:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "g2b3c4d5e6f7"
down_revision: Union[str, Sequence[str]] = "f1a2b3c4d5e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if not inspector.has_table("partner_accounts"):
        return

    uniques = {u["name"] for u in inspector.get_unique_constraints("partner_accounts")}
    if "uq_partner_accounts_partner_id" in uniques:
        op.drop_constraint("uq_partner_accounts_partner_id", "partner_accounts", type_="unique")

    cols = {c["name"] for c in inspector.get_columns("partner_accounts")}
    if "payout_method" not in cols:
        op.add_column("partner_accounts", sa.Column("payout_method", sa.String(length=30), nullable=False, server_default="Bank Transfer"))
    if "payout_currency" not in cols:
        op.add_column("partner_accounts", sa.Column("payout_currency", sa.String(length=3), nullable=False, server_default="USD"))
    if "min_payout_threshold" not in cols:
        op.add_column("partner_accounts", sa.Column("min_payout_threshold", sa.Float(), nullable=False, server_default="100"))
    if "is_primary" not in cols:
        op.add_column("partner_accounts", sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.false()))
        # Every partner had at most one account before this migration — it's their primary.
        op.execute("UPDATE partner_accounts SET is_primary = true")

    indexes = {i["name"] for i in inspector.get_indexes("partner_accounts")}
    if "ix_partner_accounts_partner_id" not in indexes:
        op.create_index("ix_partner_accounts_partner_id", "partner_accounts", ["partner_id"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if not inspector.has_table("partner_accounts"):
        return
    indexes = {i["name"] for i in inspector.get_indexes("partner_accounts")}
    if "ix_partner_accounts_partner_id" in indexes:
        op.drop_index("ix_partner_accounts_partner_id", table_name="partner_accounts")
    # Keep only each partner's primary account so the one-per-partner unique constraint can return.
    op.execute("DELETE FROM partner_accounts WHERE is_primary = false")
    for col in ("is_primary", "min_payout_threshold", "payout_currency", "payout_method"):
        op.drop_column("partner_accounts", col)
    op.create_unique_constraint("uq_partner_accounts_partner_id", "partner_accounts", ["partner_id"])
