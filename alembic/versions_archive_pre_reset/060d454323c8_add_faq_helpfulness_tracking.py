"""Add FAQ helpfulness tracking

Revision ID: 060d454323c8
Revises: d4e1f9a2b3c7
Create Date: 2026-08-12 15:04:44.838396

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '060d454323c8'
down_revision: Union[str, Sequence[str], None] = 'd4e1f9a2b3c7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('faqs', sa.Column('helpful_yes', sa.Integer(), nullable=True))
    op.add_column('faqs', sa.Column('helpful_no', sa.Integer(), nullable=True))

    # Optionally update existing rows to 0
    op.execute("UPDATE faqs SET helpful_yes = 0 WHERE helpful_yes IS NULL")
    op.execute("UPDATE faqs SET helpful_no = 0 WHERE helpful_no IS NULL")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('faqs', 'helpful_no')
    op.drop_column('faqs', 'helpful_yes')
