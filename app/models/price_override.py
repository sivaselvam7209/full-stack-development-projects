from sqlalchemy import Column, Integer, Float, Date, DateTime, ForeignKey, Boolean, String
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class PriceOverride(BaseModel):
    __tablename__ = "price_overrides"

    cruise_id = Column(Integer, ForeignKey("cruises.id", ondelete="CASCADE"), nullable=False)
    created_by_admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)

    override_amount = Column(Float, nullable=False)
    override_type = Column(String(10), nullable=False)  # "increase" | "decrease"

    is_active = Column(Boolean, default=True, nullable=False)

    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)

    # Dedup for the "price changed" push (scenario 6) — set the moment travelers
    # who searched this cruise have been notified for THIS override; a decrease
    # is only worth notifying once per period, not on every date-rollover check.
    notified_at = Column(DateTime(timezone=True), nullable=True)

    cruise = relationship("Cruise", back_populates="price_overrides")
    created_by = relationship("Admin", foreign_keys=[created_by_admin_id])
