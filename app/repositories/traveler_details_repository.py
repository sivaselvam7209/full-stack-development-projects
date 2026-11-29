from typing import Optional
from sqlalchemy.orm import Session
from app.models.traveler_details import TravelerDetails
from app.repositories.base_repository import BaseRepository


class TravelerDetailsRepository(BaseRepository[TravelerDetails]):
    def __init__(self, db: Session):
        super().__init__(TravelerDetails, db)

    def get_by_session(self, session_key: str) -> Optional[TravelerDetails]:
        return (
            self.db.query(TravelerDetails)
            .filter(TravelerDetails.session_key == session_key)
            .first()
        )

    def get_by_passport(self, passport_id: str) -> Optional[TravelerDetails]:
        return (
            self.db.query(TravelerDetails)
            .filter(TravelerDetails.passport_id_no == passport_id)
            .first()
        )

    def get_by_booking(self, booking_id: int) -> Optional[TravelerDetails]:
        return (
            self.db.query(TravelerDetails)
            .filter(TravelerDetails.booking_id == booking_id)
            .first()
        )
