from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, UniqueConstraint, func
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class CruiseSearchEvent(BaseModel):
    """
    Tracks "this logged-in traveler is interested in this cruise" — the only
    purpose is targeting scenario 6 (price-override / discount push): when a
    cruise's price changes, only travelers who actually looked at that cruise
    should be notified, never the whole user base.

    One row per (user, cruise) — UniqueConstraint below means a repeat search
    just bumps `searched_at` rather than growing the table unbounded, and
    "most recently interested" is always a single indexed lookup away.
    `source` records which surface produced the interest (SeShat AI chat vs.
    the plain cruise search/listing) purely for admin/debug visibility.
    """
    __tablename__ = "cruise_search_events"
    __table_args__ = (UniqueConstraint("user_id", "cruise_id", name="uq_search_user_cruise"),)

    user_id     = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    cruise_id   = Column(Integer, ForeignKey("cruises.id", ondelete="CASCADE"), nullable=False, index=True)
    source      = Column(String(20), nullable=True)   # "seshat" | "search"
    searched_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user   = relationship("User")
    cruise = relationship("Cruise")
