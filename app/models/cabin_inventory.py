from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class CabinUnit(BaseModel):
    """One bookable cabin ("seat") of a cabin type on a cruise, e.g. SUI-001.

    A cabin type with a seat capacity of 47 owns 47 of these rows. Whether a
    unit is available / held / booked is never stored here — it is derived
    from its reservations (see app/services/inventory_service.py).
    """
    __tablename__ = "cabin_units"
    __table_args__ = (
        UniqueConstraint("cruise_id", "cabin_code", name="uq_cabin_units_cruise_code"),
    )

    cruise_id  = Column(Integer, ForeignKey("cruises.id", ondelete="CASCADE"), nullable=False, index=True)
    cabin_id   = Column(Integer, ForeignKey("cabins.id", ondelete="CASCADE"), nullable=False, index=True)
    cabin_code = Column(String(30), nullable=False)
    position   = Column(Integer, nullable=False, default=1)   # 1-based order within its cabin type

    cabin = relationship("Cabin", back_populates="units")
    reservations = relationship("CabinUnitReservation", back_populates="unit", cascade="all, delete-orphan")


class CabinUnitReservation(BaseModel):
    """A traveler's claim on a cabin unit.

    Life cycle:
      * hold      — booking_id NULL, expires_at a few minutes out. Created when
                    a traveler picks the unit on the seat map.
      * attached  — booking_id set when the booking is created; expires_at is
                    pushed out to cover the payment window.
      * booked    — the attached booking is confirmed. No separate flag: the
                    unit's state always follows the booking's current status,
                    so a cancelled/refunded booking frees its units by itself.
      * released  — the traveler let go of a hold (status="released").
    """
    __tablename__ = "cabin_unit_reservations"

    unit_id    = Column(Integer, ForeignKey("cabin_units.id", ondelete="CASCADE"), nullable=False, index=True)
    cruise_id  = Column(Integer, ForeignKey("cruises.id", ondelete="CASCADE"), nullable=False, index=True)
    # Opaque per-browser token — holds work for guests too, no login needed.
    holder_key = Column(String(64), nullable=False, index=True)
    user_id    = Column(Integer, ForeignKey("users.id"), nullable=True)
    booking_id = Column(Integer, ForeignKey("bookings.id", ondelete="CASCADE"), nullable=True, index=True)
    status     = Column(String(20), nullable=False, default="held")   # held | released
    expires_at = Column(DateTime(timezone=True), nullable=True)
    # Which passenger of the booking sits here (0 = primary traveler)
    passenger_index = Column(Integer, nullable=True)

    unit = relationship("CabinUnit", back_populates="reservations")
    booking = relationship("Booking", foreign_keys=[booking_id])
