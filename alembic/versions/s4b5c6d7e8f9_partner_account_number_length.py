"""partner_accounts.account_number: VARCHAR(40) for IBANs and long local numbers (worldwide partners)

Revision ID: s4b5c6d7e8f9
Revises: r3a4b5c6d7e8
Create Date: 2026-10-13 09:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "s4b5c6d7e8f9"
down_revision: Union[str, Sequence[str]] = "r3a4b5c6d7e8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The app also widens it on startup (main.py); widening twice is harmless.
    op.alter_column("partner_accounts", "account_number", type_=sa.String(40), existing_nullable=False)


def downgrade() -> None:
    op.alter_column("partner_accounts", "account_number", type_=sa.String(18), existing_nullable=False)
