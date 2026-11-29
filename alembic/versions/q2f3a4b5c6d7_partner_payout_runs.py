"""Partner Payouts: bank verification + Stripe Connect columns, payout runs

Revision ID: q2f3a4b5c6d7
Revises: p1e2f3a4b5c6
Create Date: 2026-10-12 13:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "q2f3a4b5c6d7"
down_revision: Union[str, Sequence[str]] = "p1e2f3a4b5c6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ACCOUNT_COLUMNS = (
    ("country", sa.String(2)),
    ("bank_code", sa.String(34)),
    ("verified_snapshot", sa.Text()),
    ("verified_at", sa.DateTime(timezone=True)),
    ("details_changed_at", sa.DateTime(timezone=True)),
    ("stripe_bank_account_id", sa.String(64)),
    ("stripe_synced_signature", sa.String(64)),
    ("stripe_synced_at", sa.DateTime(timezone=True)),
    ("stripe_error", sa.Text()),
)


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    # The app also adds these on startup (main.py) — only add what's missing.
    existing = {c["name"] for c in inspector.get_columns("partner_accounts")}
    for name, type_ in ACCOUNT_COLUMNS:
        if name not in existing:
            op.add_column("partner_accounts", sa.Column(name, type_, nullable=True))
    if "country" not in existing:
        op.execute("UPDATE partner_accounts SET country = UPPER(SUBSTRING(swift_bic, 5, 2)) WHERE country IS NULL")

    if "stripe_account_id" not in {c["name"] for c in inspector.get_columns("partners")}:
        op.add_column("partners", sa.Column("stripe_account_id", sa.String(64), nullable=True))

    if "partner_payout_runs" not in inspector.get_table_names():
        op.create_table(
            "partner_payout_runs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("reference", sa.String(40), nullable=False),
            sa.Column("partner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("cruise_id", sa.Integer(), sa.ForeignKey("cruises.id"), nullable=True),
            sa.Column("sailing_start", sa.Date(), nullable=True),
            sa.Column("sailing_end", sa.Date(), nullable=True),
            sa.Column("mode", sa.String(10), nullable=False),
            sa.Column("status", sa.String(15), nullable=False),
            sa.Column("amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("booking_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("account_currency", sa.String(3), nullable=True),
            sa.Column("bank_summary", sa.String(200), nullable=True),
            sa.Column("scheduled_for", sa.Date(), nullable=True),
            sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("stripe_transfer_id", sa.String(64), nullable=True),
            sa.Column("manual_reference", sa.String(120), nullable=True),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("admin_id", sa.Integer(), sa.ForeignKey("admins.id"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_partner_payout_runs_id", "partner_payout_runs", ["id"])
        op.create_index("ix_partner_payout_runs_reference", "partner_payout_runs", ["reference"], unique=True)
        op.create_index("ix_partner_payout_runs_partner_id", "partner_payout_runs", ["partner_id"])
        op.create_index("ix_partner_payout_runs_cruise_id", "partner_payout_runs", ["cruise_id"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if "partner_payout_runs" in inspector.get_table_names():
        op.drop_table("partner_payout_runs")
    if "stripe_account_id" in {c["name"] for c in inspector.get_columns("partners")}:
        op.drop_column("partners", "stripe_account_id")
    existing = {c["name"] for c in inspector.get_columns("partner_accounts")}
    for name, _ in reversed(ACCOUNT_COLUMNS):
        if name in existing:
            op.drop_column("partner_accounts", name)
