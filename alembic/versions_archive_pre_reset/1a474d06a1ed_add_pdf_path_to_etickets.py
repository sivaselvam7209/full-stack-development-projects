"""Add pdf_path to etickets

Revision ID: 1a474d06a1ed
Revises: f8f20dced686
Create Date: 2026-06-08 17:19:18.387018

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '1a474d06a1ed'
down_revision: Union[str, Sequence[str], None] = 'f8f20dced686'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('etickets', sa.Column('pdf_path', sa.String(length=255), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('etickets', 'pdf_path')
    # ### end Alembic commands ###
