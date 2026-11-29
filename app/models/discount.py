from sqlalchemy import Column, String, Float, Integer, ForeignKey, Date, DateTime
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class Discount(BaseModel):
    __tablename__ = "cruise_discount"

    cruise_id       = Column(Integer, ForeignKey("cruises.id"), nullable=False)
    discount        = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)   # fixed USD amount, 1–100
    status          = Column(String(20), default="inactive")
    start_date      = Column(Date, nullable=True)
    end_date        = Column(Date, nullable=True)

    # Dedup for the "discount activated" push (scenario 6) — same idea as
    # PriceOverride.notified_at.
    notified_at     = Column(DateTime(timezone=True), nullable=True)

    cruise = relationship("Cruise", back_populates="discounts")
