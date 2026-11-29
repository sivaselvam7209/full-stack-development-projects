"""increase wallet transaction payment reference length

Revision ID: f8f20dced686
Revises: 88ec12c9ee43
Create Date: 2026-06-05 18:43:04.973045

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'f8f20dced686'
down_revision: Union[str, Sequence[str], None] = '88ec12c9ee43'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # NOTE: see 88ec12c9ee43 — this migration originally repeated the same
    # already-applied country_list/bookings/index changes a third time.
    # Trimmed down to the one real change it adds.
    op.alter_column('wallet_transactions', 'payment_reference',
               existing_type=sa.VARCHAR(length=50),
               type_=sa.String(length=255),
               existing_nullable=True)


def downgrade() -> None:
    """Downgrade schema."""
    op.alter_column('wallet_transactions', 'payment_reference',
               existing_type=sa.String(length=255),
               type_=sa.VARCHAR(length=50),
               existing_nullable=True)
