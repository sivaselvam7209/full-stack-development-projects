from datetime import date
from typing import Optional

from sqlalchemy.orm import Session

from app.repositories.booking_insights_repository import BookingInsightsRepository
from app.schemas.booking_insights import BookingInsightSummary, BookingInsightRow


class BookingInsightsService:
    def __init__(self, db: Session, user=None):
        self.db = db
        self.user = user
        self.repo = BookingInsightsRepository(db, user)

    def get_summary(self) -> BookingInsightSummary:
        return BookingInsightSummary(**self.repo.get_summary())

    def get_bookings(
        self,
        status: Optional[str] = None,
        search: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> list[BookingInsightRow]:
        bookings = self.repo.get_bookings(
            status=status, search=search, start_date=start_date, end_date=end_date
        )
        return [
            BookingInsightRow(
                booking_reference=b.booking_reference,
                traveler_name=b.traveler_name,
                cruise_name=b.cruise_name,
                departure_date=b.departure_date,
                booking_date=str(b.booking_date) if b.booking_date else None,
                booking_status=b.booking_status,
            )
            for b in bookings
        ]
