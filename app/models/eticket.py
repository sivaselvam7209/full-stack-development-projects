from sqlalchemy import Column, Integer, String, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class ETicket(BaseModel):
    __tablename__ = "etickets"

    ticket_id     = Column(String(50), unique=True, nullable=False, index=True)
    qr_code_path  = Column(String(255), nullable=True)
    pdf_path      = Column(String(255), nullable=True)

    booking_id    = Column(Integer, ForeignKey("bookings.id"), nullable=False, unique=True)
    booking       = relationship("Booking", foreign_keys=[booking_id])
