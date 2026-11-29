# app/models/Faq.py
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.db.base import Base
from datetime import datetime
import enum


class FAQStatus(str, enum.Enum):
    active   = "Active"
    inactive = "Inactive"


class FAQ(Base):
    """Admin-managed FAQ entries shown to travelers/partners in Help & Support."""
    __tablename__ = "faqs"

    id          = Column(Integer, primary_key=True, index=True)
    faq_id      = Column(String(20), unique=True, nullable=False)   # e.g. "FAQ001"

    category    = Column(String(100), nullable=False)               # e.g. "Booking", "Payment"
    question    = Column(Text, nullable=False)
    answer      = Column(Text, nullable=False)
    status      = Column(String(20), default=FAQStatus.active.value)  # Active / Inactive

    # Auto-translated on create/update (see faq_service) — shown instead of the
    # English fields when the traveler's UI is set to Arabic.
    category_ar = Column(String(100), nullable=True)
    question_ar = Column(Text, nullable=True)
    answer_ar   = Column(Text, nullable=True)

    # "Was this helpful?" votes from the traveler-facing FAQ widget.
    helpful_yes = Column(Integer, default=0)
    helpful_no  = Column(Integer, default=0)

    # Admin who created/last published this FAQ.
    # NOTE: stays NULL like resolved_by/escalated_by on tickets -- admins
    # aren't rows in the `users` table that this FK points to.
    created_by  = Column(Integer, ForeignKey("users.id"), nullable=True)

    created_at  = Column(DateTime, default=datetime.utcnow)
    updated_at  = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    creator = relationship("User", foreign_keys=[created_by])
