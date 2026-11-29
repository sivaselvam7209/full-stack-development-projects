from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class Refund(BaseModel):
    __tablename__ = "refunds"

    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=False, unique=True)
    refund_reference = Column(String(50), unique=True, nullable=False)

    reason = Column(String(255), nullable=True)
    eligibility = Column(String(20), default="Eligible")  # "Eligible" | "Not Eligible"

    original_amount = Column(Float, nullable=False)
    cancellation_fee = Column(Float, default=0.0)
    refund_amount = Column(Float, nullable=True)
    refund_method = Column(String(30), nullable=True)     # "original" | "manual"
    refund_status = Column(String(20), default="Pending")  # "Pending" | "Completed" | "Rejected"
    transaction_id = Column(String(50), unique=True, nullable=True)
    refunded_at = Column(DateTime(timezone=True), nullable=True)  # when the admin completed it (money sent)

    booking = relationship("Booking")
