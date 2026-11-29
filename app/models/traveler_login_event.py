from sqlalchemy import Column, ForeignKey, Index, Integer, String

from app.models.base import BaseModel


class TravelerLoginEvent(BaseModel):
    __tablename__ = "traveler_login_events"
    __table_args__ = (
        Index("ix_traveler_login_events_created_user", "created_at", "user_id"),
        Index("ix_traveler_login_events_user_created", "user_id", "created_at"),
    )

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    login_method = Column(String(20), nullable=False)
