"""add ratings table

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-09-23 12:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, Sequence[str]] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if sa.inspect(op.get_bind()).has_table("ratings"):
        return

    op.create_table(
        "ratings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("booking_id", sa.Integer(), nullable=False),
        sa.Column("cruise_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("overall_rating", sa.Integer(), nullable=False),
        sa.Column("experience_rating", sa.Integer(), nullable=False),
        sa.Column("cabin_rating", sa.Integer(), nullable=False),
        sa.Column("food_rating", sa.Integer(), nullable=False),
        sa.Column("crew_rating", sa.Integer(), nullable=False),
        sa.Column("cleanliness_rating", sa.Integer(), nullable=False),
        sa.Column("likes_feedback", sa.Text(), nullable=True),
        sa.Column("recommend_cruise", sa.Boolean(), server_default=sa.true(), nullable=True),
        sa.Column(
            "status",
            sa.Enum("PENDING", "PUBLISHED", "REJECTED", name="ratingstatusenum"),
            server_default="PENDING",
            nullable=True,
        ),
        sa.ForeignKeyConstraint(["booking_id"], ["bookings.id"]),
        sa.ForeignKeyConstraint(["cruise_id"], ["cruises.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("booking_id", name="uq_ratings_booking_id"),
    )
    op.create_index("ix_ratings_id", "ratings", ["id"])
    op.create_index("ix_ratings_cruise_id", "ratings", ["cruise_id"])
    op.create_index("ix_ratings_user_id", "ratings", ["user_id"])


def downgrade() -> None:
    if sa.inspect(op.get_bind()).has_table("ratings"):
        op.drop_table("ratings")
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        sa.Enum(name="ratingstatusenum").drop(bind, checkfirst=True)
