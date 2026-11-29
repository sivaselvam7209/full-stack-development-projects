"""Make commission_rules.partner_id nullable for admin-created rules

Revision ID: c3a81f9b00e1
Revises: 1a474d06a1ed
Create Date: 2026-07-16 00:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'c3a81f9b00e1'
down_revision: Union[str, Sequence[str], None] = '1a474d06a1ed'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column('commission_rules', 'partner_id', nullable=True)


def downgrade() -> None:
    op.alter_column('commission_rules', 'partner_id', nullable=False)
