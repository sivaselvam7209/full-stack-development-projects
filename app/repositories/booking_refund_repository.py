from typing import Optional
from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from app.models.refund import Refund
from app.models.booking import Booking
from app.repositories.base_repository import BaseRepository


class BookingRefundRepository(BaseRepository[Refund]):
    def __init__(self, db: Session):
        super().__init__(Refund, db)

    def get_booking_by_reference(self, booking_reference: str) -> Optional[Booking]:
        return (
            self.db.query(Booking)
            .filter(func.upper(Booking.booking_reference) == booking_reference.upper().strip())
            .first()
        )

    def get_by_booking_id(self, booking_id: int) -> Optional[Refund]:
        return self.get_by(booking_id=booking_id)

    def list_all(self, search: Optional[str] = None, status: Optional[str] = None) -> list[Refund]:
        query = self.db.query(Refund).join(Booking, Refund.booking_id == Booking.id)

        if status and status.lower() != "all":
            query = query.filter(Refund.refund_status.ilike(status))

        if search:
            term = f"%{search}%"
            query = query.filter(or_(
                Booking.booking_reference.ilike(term),
                Booking.traveler_name.ilike(term),
                Booking.cruise_name.ilike(term),
            ))

        return query.order_by(Refund.created_at.desc()).all()
