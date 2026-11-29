from datetime import datetime, timezone
from sqlalchemy import Column, String, Boolean, Text, Table, ForeignKey, Integer, DateTime, Index
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
from app.db.base import Base

cruise_travel_styles = Table(
    "cruise_travel_styles",
    Base.metadata,
    Column("cruise_id", Integer, ForeignKey("cruises.id", ondelete="CASCADE"), primary_key=True),
    Column("travel_style_id", Integer, ForeignKey("travel_style_tags.id", ondelete="CASCADE"), primary_key=True),
)


class TravelStyle(BaseModel):
    __tablename__ = "travel_style_tags"

    name = Column(String(50), unique=True, nullable=False, index=True)
    name_ar = Column(String(100), nullable=True)
    description = Column(String(500), nullable=True)
    icon = Column(String(100), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    is_deleted = Column(Boolean, default=False, nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("ix_travel_style_name_lower", "name", postgresql_using="btree"),
    )
