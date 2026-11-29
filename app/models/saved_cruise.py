from sqlalchemy import Column, Integer, ForeignKey, DateTime, UniqueConstraint
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
from datetime import datetime


class SavedCruise(BaseModel):
    __tablename__ = "saved_cruises"
    __table_args__ = (UniqueConstraint("user_id", "cruise_id", name="uq_saved_user_cruise"),)

    user_id   = Column(Integer, ForeignKey("users.id"),    nullable=False)
    cruise_id = Column(Integer, ForeignKey("cruises.id"),  nullable=False)
    saved_at  = Column(DateTime, default=datetime.utcnow)

    user   = relationship("User",   backref="saved_cruises")
    cruise = relationship("Cruise", backref="saved_by_users")
