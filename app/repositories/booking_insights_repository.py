from datetime import date
from typing import Optional

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.cruise import Cruise

PENDING_STATUSES = ("pending", "pending_payment", "initiated", "cabin_selected", "cancel_requested")


class BookingInsightsRepository:
    def __init__(self, db: Session, user=None):
        self.db = db
        self.user = user
        user_role = getattr(getattr(user, "role", None), "value", getattr(user, "role", None)) if user else None
        self.is_partner = str(user_role).lower() == "partner" if user_role else False
        self.partner_id = user.id if self.is_partner else None

    def _apply_partner_filter(self, query):
        if self.is_partner and self.partner_id:
            query = query.join(Cruise, Booking.cruise_id == Cruise.id).filter(
                Cruise.partner_id == self.partner_id
            )
        return query

    def get_summary(self) -> dict:
        total = self._apply_partner_filter(self.db.query(Booking)).with_entities(
            func.count(Booking.id)
        ).scalar() or 0

        completed = self._apply_partner_filter(
            self.db.query(Booking).filter(Booking.booking_status == "confirmed")
        ).with_entities(func.count(Booking.id)).scalar() or 0

        pending = self._apply_partner_filter(
            self.db.query(Booking).filter(Booking.booking_status.in_(PENDING_STATUSES))
        ).with_entities(func.count(Booking.id)).scalar() or 0

        cancelled = self._apply_partner_filter(
            self.db.query(Booking).filter(Booking.booking_status == "cancelled")
        ).with_entities(func.count(Booking.id)).scalar() or 0

        return {"total_bookings": total, "completed": completed, "pending": pending, "cancelled": cancelled}

    def get_bookings(
        self,
        status: Optional[str] = None,
        search: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> list[Booking]:
        query = self._apply_partner_filter(self.db.query(Booking))

        if status == "confirmed":
            query = query.filter(Booking.booking_status == "confirmed")
        elif status == "pending":
            query = query.filter(Booking.booking_status.in_(PENDING_STATUSES))
        elif status == "cancelled":
            query = query.filter(Booking.booking_status == "cancelled")

        if search:
            like = f"%{search}%"
            query = query.filter(or_(
                Booking.booking_reference.ilike(like),
                Booking.traveler_name.ilike(like),
                Booking.cruise_name.ilike(like),
            ))

        if start_date:
            query = query.filter(Booking.booking_date >= start_date)
        if end_date:
            query = query.filter(Booking.booking_date <= end_date)

        return query.order_by(Booking.booking_date.desc()).all()
