from sqlalchemy import Column, String, Integer, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class TravelerDetails(BaseModel):
    __tablename__ = "traveler_details"

    # One row per passenger of a booking (multi-traveler SeShat bookings), so a
    # passport can appear on more than one booking and session_key is optional.
    session_key    = Column(String(64), nullable=True, index=True)
    full_name      = Column(String(150), nullable=False)
    age            = Column(String(10), nullable=True)
    gender         = Column(String(10), nullable=True)                 # "Male" | "Female"
    passport_id_no = Column(String(100), nullable=True)
    contact_number = Column(String(50), nullable=True)
    email_id       = Column(String(150), nullable=True)
    passenger_type = Column(String(50), default="Adult")   # "Adult" | "Child"
    is_primary     = Column(Integer, default=0)            # 1 = lead passenger / contact

    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=True)
    booking    = relationship("Booking", foreign_keys=[booking_id], back_populates="passengers")
