"""Add is_configured flag to commission_rules

Revision ID: d4e1f9a2b3c7
Revises: c3a81f9b00e1
Create Date: 2026-07-17 00:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'd4e1f9a2b3c7'
down_revision: Union[str, Sequence[str], None] = 'c3a81f9b00e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # server_default=true backfills every existing rule as already configured,
    # so no currently-live cruise disappears from listings. New rows created by
    # auto-sync paths explicitly pass is_configured=False going forward.
    op.add_column(
        'commission_rules',
        sa.Column('is_configured', sa.Boolean(), nullable=False, server_default=sa.true()),
    )


def downgrade() -> None:
    op.drop_column('commission_rules', 'is_configured')
