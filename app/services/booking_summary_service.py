from sqlalchemy.orm import Session
from app.repositories.booking_summary_repository import BookingSummaryRepository


class BookingSummaryService:
    def __init__(self, db: Session):
        self.repo = BookingSummaryRepository(db)

    def get_by_reference(self, reference: str):
        return self.repo.get_by_reference(reference)

    def get_by_email(self, email: str):
        return self.repo.get_by_email(email)

    def get_all(self, skip: int = 0, limit: int = 100):
        return self.repo.get_all_bookings(skip, limit)

    def count_all(self):
        return self.repo.count_all()

    def get_partner_bookings(self, partner_id: int, skip: int = 0, limit: int = 100):
        return self.repo.get_partner_bookings(partner_id, skip, limit)

    def count_partner_bookings(self, partner_id: int):
        return self.repo.count_partner_bookings(partner_id)
