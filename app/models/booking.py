from sqlalchemy import Column, Integer, Float, String, Text, ForeignKey, Date, DateTime
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Booking(BaseModel):
    __tablename__ = "bookings"

    booking_reference   = Column(String(50), unique=True, nullable=False)
    booking_status      = Column(String(20), default="pending")
    booking_date        = Column(Date, nullable=False)
    total_amount        = Column(Float, nullable=False)
    number_of_guests    = Column(Integer, default=1)

    # Cruise name snapshot (stored at booking time)
    cruise_name         = Column(String(200), nullable=True)

    # Trip planner preferences snapshot (saved at booking initiation)
    duration_text       = Column(String(100), nullable=True)   # e.g. "3-5 Days"
    budget_range        = Column(String(50),  nullable=True)   # e.g. "200-500"
    travel_style_text   = Column(String(100), nullable=True)   # e.g. "Adventure"

    # Cabin
    cabin_type          = Column(String(50), nullable=True)
    cabin_price         = Column(Float, nullable=True)

    # Pricing breakdown (snapshot at booking time)
    taxes               = Column(Float, nullable=True)
    discount            = Column(Float, nullable=True)

    # Commission snapshot — locked in at booking confirmation time (never changed retroactively)
    commission_pct      = Column(Float, nullable=True)   # % rate active when this booking was confirmed
    commission_amount   = Column(Float, nullable=True)   # computed = total_amount × pct/100 (or flat amount)

    # How the booking was paid for — "wallet" or "stripe" (set on successful payment)
    payment_method      = Column(String(50), nullable=True)

    # Canonical transaction reference for payment reconciliation —
    # the WalletTransaction.transaction_reference for wallet payments,
    # or the Stripe Checkout Session id for stripe payments.
    payment_reference   = Column(String(120), nullable=True)

    # Travel dates
    departure_date      = Column(String(50), nullable=True)
    return_date         = Column(String(50), nullable=True)

    # Traveler info (guest booking — no login required)
    traveler_name       = Column(String(150), nullable=True)
    # Pre-computed at booking creation so the confirmation screen doesn't
    # depend on a live translation call succeeding on every read.
    traveler_name_ar    = Column(String(150), nullable=True)
    traveler_age        = Column(String(10),  nullable=True)
    traveler_passport   = Column(String(100), nullable=True)
    traveler_contact    = Column(String(50),  nullable=True)
    traveler_email      = Column(String(150), nullable=True)
    # Stored in English regardless of the script it was typed in (same policy as
    # traveler_name) — translated on save, shown translated to Arabic on read.
    special_requests    = Column(Text, nullable=True)
    # Language the traveller used when creating the booking ("en" or "ar").
    # Drives confirmation-email language: en → English only; ar → Arabic + English.
    locale              = Column(String(10), nullable=True, default="en")

    # Dedup ledger for the departure-reminder push job — NULL means "never sent
    # one yet"; updated to "now" every time a reminder actually goes out, so the
    # every-8-hours job can tell "due again" apart from "just sent".
    last_departure_reminder_at = Column(DateTime(timezone=True), nullable=True)

    # Booked by a B2B distribution agency through the Distribution API (NULL for
    # bookings made on iCruise itself). The agency's own reference and its
    # commission — locked in when the agency confirms the booking.
    agency_id                = Column(Integer, ForeignKey("distribution_agencies.id", ondelete="SET NULL"), nullable=True, index=True)
    agency_reference         = Column(String(80), nullable=True)
    agency_commission_pct    = Column(Float, nullable=True)
    agency_commission_amount = Column(Float, nullable=True)

    # Foreign keys
    cruise_id          = Column(Integer, ForeignKey("cruises.id"),          nullable=True)
    user_id            = Column(Integer, ForeignKey("users.id"),            nullable=True)
    session_id         = Column(Integer, ForeignKey("trip_planner_sessions.id"), nullable=True)
    cabin_id           = Column(Integer, ForeignKey("cabins.id"),           nullable=True)
    traveler_detail_id = Column(Integer, ForeignKey("traveler_details.id"), nullable=True)

    # Relationships
    cruise          = relationship("Cruise",          back_populates="bookings")
    user            = relationship("User",            back_populates="bookings")
    session         = relationship("TripPlannerSession", back_populates="bookings", foreign_keys=[session_id])
    cabin           = relationship("Cabin",           foreign_keys=[cabin_id])
    traveler_details = relationship("TravelerDetails", foreign_keys=[traveler_detail_id])
    # Every passenger of a multi-traveler booking (traveler_details.booking_id)
    passengers      = relationship(
        "TravelerDetails",
        back_populates="booking",
        foreign_keys="[TravelerDetails.booking_id]",
        order_by="TravelerDetails.id",
    )
