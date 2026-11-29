from sqlalchemy import Column, Integer, Float, String, Text, DateTime, ForeignKey, func
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class PartnerPayout(BaseModel):
    """A processed payout of a booking's partner share (booking total − iCruise
    commission) to the partner who owns the cruise. One row per booking; a
    booking with no row here is still awaiting payout."""
    __tablename__ = "partner_payouts"

    booking_id            = Column(Integer, ForeignKey("bookings.id"), nullable=False, unique=True, index=True)
    partner_id            = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    booking_amount        = Column(Float, nullable=False, default=0)
    commission_amount     = Column(Float, nullable=False, default=0)
    payout_amount         = Column(Float, nullable=False, default=0)   # what reached the partner
    fee_amount            = Column(Float, nullable=True)   # payout fees taken from this booking's share
    status                = Column(String(20), nullable=False, default="processed")
    reference             = Column(String(120), nullable=True)   # bank transfer / transaction reference
    notes                 = Column(Text, nullable=True)
    processed_by_admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
    processed_at          = Column(DateTime(timezone=True), server_default=func.now())

    booking = relationship("Booking", foreign_keys=[booking_id])
