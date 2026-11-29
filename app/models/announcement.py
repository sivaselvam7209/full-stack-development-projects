# app/models/announcement.py
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.db.base import Base
from datetime import datetime


class Announcement(Base):
    """Admin-published announcements (e.g. scheduled maintenance) shown to
    travelers/partners in Help & Support."""
    __tablename__ = "announcements"

    id              = Column(Integer, primary_key=True, index=True)
    announcement_id = Column(String(20), unique=True, nullable=False)   # e.g. "ANN001"

    title           = Column(String(200), nullable=False)
    message         = Column(Text, nullable=False)
    status          = Column(String(20), default="Active")              # Active / Inactive

    # Admin who published this. Stays NULL like FAQ.created_by (admins aren't
    # rows in the `users` table this FK points to).
    created_by      = Column(Integer, ForeignKey("users.id"), nullable=True)

    created_at      = Column(DateTime, default=datetime.utcnow)
    updated_at      = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    creator = relationship("User", foreign_keys=[created_by])
