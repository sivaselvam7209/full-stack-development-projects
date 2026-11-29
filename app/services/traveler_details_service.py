from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.models.traveler_details import TravelerDetails
from app.models.booking import Booking
from app.repositories.traveler_details_repository import TravelerDetailsRepository


class TravelerDetailsService:
    def __init__(self, db: Session):
        self.repo = TravelerDetailsRepository(db)
        self.db   = db

    def save_traveler(
        self,
        session_key: str,
        full_name: str,
        age: str,
        passport_id_no: str,
        contact_number: str,
        email_id: str,
        booking_reference: str,
    ) -> TravelerDetails:
        # Validate session has an active booking
        booking = (
            self.db.query(Booking)
            .filter(Booking.booking_reference == booking_reference.upper().strip())
            .first()
        )
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")

        # Passport uniqueness check
        existing = self.repo.get_by_passport(passport_id_no)
        if existing and existing.booking_id != booking.id:
            raise HTTPException(
                status_code=400,
                detail="Passport number already used in another booking",
            )

        traveler = self.repo.get_by_session(session_key)
        if traveler:
            traveler.full_name      = full_name
            traveler.age            = age
            traveler.passport_id_no = passport_id_no
            traveler.contact_number = contact_number
            traveler.email_id       = email_id
            traveler.booking_id     = booking.id
            self.db.commit()
            self.db.refresh(traveler)
        else:
            traveler = TravelerDetails(
                session_key    = session_key,
                full_name      = full_name,
                age            = age,
                passport_id_no = passport_id_no,
                contact_number = contact_number,
                email_id       = email_id,
                booking_id     = booking.id,
            )
            self.db.add(traveler)
            self.db.commit()
            self.db.refresh(traveler)

        # Link traveler to booking
        booking.traveler_name       = full_name
        booking.traveler_age        = age
        booking.traveler_passport   = passport_id_no
        booking.traveler_contact    = contact_number
        booking.traveler_email      = email_id
        booking.traveler_detail_id  = traveler.id
        self.db.commit()

        return traveler

    def get_by_session(self, session_key: str):
        return self.repo.get_by_session(session_key)
