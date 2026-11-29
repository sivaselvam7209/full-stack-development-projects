"""increase payment reference length

Revision ID: 88ec12c9ee43
Revises: 186839cd53ca
Create Date: 2026-06-05 18:31:17.789512

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '88ec12c9ee43'
down_revision: Union[str, Sequence[str], None] = '186839cd53ca'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # NOTE: this migration originally also re-dropped country_list / the
    # bookings taxes,payment_method,discount columns and re-created the
    # cruise_master/destinations indexes — all of which the prior revision
    # (186839cd53ca) already does. That duplication meant this migration
    # always failed with "already exists" / "does not exist" errors when run
    # right after 186839cd53ca. Trimmed down to the one real change it adds.
    op.alter_column('wallet_topups', 'payment_reference',
               existing_type=sa.VARCHAR(length=50),
               type_=sa.String(length=255),
               existing_nullable=True)


def downgrade() -> None:
    """Downgrade schema."""
    op.alter_column('wallet_topups', 'payment_reference',
               existing_type=sa.String(length=255),
               type_=sa.VARCHAR(length=50),
               existing_nullable=True)
