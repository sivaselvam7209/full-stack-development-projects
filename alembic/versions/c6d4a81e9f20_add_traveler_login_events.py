"""Add successful traveler login events.

Revision ID: c6d4a81e9f20
Revises: o0d1e2f3a4b5
"""

from alembic import op
import sqlalchemy as sa


revision = "c6d4a81e9f20"
down_revision = "o0d1e2f3a4b5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # app.main calls Base.metadata.create_all at startup, which can create this
    # model's table before Alembic runs. Bring either starting state to the same schema.
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("traveler_login_events"):
        op.create_table(
            "traveler_login_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True)),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("login_method", sa.String(length=20), nullable=False),
        )
        existing_indexes = set()
    else:
        existing_indexes = {
            index["name"] for index in sa.inspect(op.get_bind()).get_indexes("traveler_login_events")
        }
    for name, columns in (
        ("ix_traveler_login_events_id", ["id"]),
        ("ix_traveler_login_events_created_user", ["created_at", "user_id"]),
        ("ix_traveler_login_events_user_created", ["user_id", "created_at"]),
    ):
        if name not in existing_indexes:
            op.create_index(name, "traveler_login_events", columns)


def downgrade() -> None:
    op.drop_index("ix_traveler_login_events_user_created", table_name="traveler_login_events")
    op.drop_index("ix_traveler_login_events_created_user", table_name="traveler_login_events")
    op.drop_index("ix_traveler_login_events_id", table_name="traveler_login_events")
    op.drop_table("traveler_login_events")
