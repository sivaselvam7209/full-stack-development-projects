from typing import List, Optional
from sqlalchemy.orm import Session, joinedload, selectinload
from app.models.booking import Booking
from app.models.cruise import Cruise
from app.repositories.base_repository import BaseRepository

# Both _fmt()'s live cruise/travel-style lookups need these eager-loaded,
# otherwise every booking row triggers its own extra query. `passengers`
# (multi-traveler guests list) is a collection, so it's select-in loaded.
_EAGER = (joinedload(Booking.cruise), joinedload(Booking.session), selectinload(Booking.passengers))


class BookingSummaryRepository(BaseRepository[Booking]):
    def __init__(self, db: Session):
        super().__init__(Booking, db)

    def get_by_reference(self, reference: str) -> Optional[Booking]:
        return (
            self.db.query(Booking)
            .options(*_EAGER)
            .filter(Booking.booking_reference == reference.upper().strip())
            .first()
        )

    def get_by_email(self, email: str) -> List[Booking]:
        return (
            self.db.query(Booking)
            .options(*_EAGER)
            .filter(Booking.traveler_email == email.lower().strip())
            .order_by(Booking.created_at.desc().nullslast(), Booking.booking_date.desc().nullslast(), Booking.id.desc())
            .all()
        )

    def get_all_bookings(self, skip: int = 0, limit: int = 100) -> List[Booking]:
        return (
            self.db.query(Booking)
            .options(*_EAGER)
            .order_by(Booking.created_at.desc().nullslast(), Booking.booking_date.desc().nullslast(), Booking.id.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    def count_all(self) -> int:
        return self.db.query(Booking).count()

    # ── Partner-scoped: bookings on cruises the partner owns ──────────────
    def _partner_query(self, partner_id: int):
        return (
            self.db.query(Booking)
            .join(Cruise, Booking.cruise_id == Cruise.id)
            .filter(Cruise.partner_id == partner_id)
        )

    def get_partner_bookings(self, partner_id: int, skip: int = 0, limit: int = 100) -> List[Booking]:
        return (
            self._partner_query(partner_id)
            .options(*_EAGER)
            .order_by(Booking.created_at.desc().nullslast(), Booking.booking_date.desc().nullslast(), Booking.id.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    def count_partner_bookings(self, partner_id: int) -> int:
        return self._partner_query(partner_id).count()
