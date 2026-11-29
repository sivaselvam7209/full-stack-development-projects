from sqlalchemy.orm import Session
from fastapi import HTTPException
from datetime import date
import uuid

from app.models.booking import Booking
from app.models.cruise import Cruise
from app.models.cabin import Cabin
from app.models.trip_planner_session import TripPlannerSession
from app.repositories.booking_repository import BookingRepository


def _resolve_session_prefs(db: Session, session: TripPlannerSession) -> dict:
    """Pull duration / budget_range / travel_style text from the session's FK relations."""
    duration_text     = None
    budget_range      = None
    travel_style_text = None

    # Duration
    if session.duration_id:
        from app.models.duration import Duration
        dur = db.query(Duration).filter(Duration.id == session.duration_id).first()
        if dur:
            duration_text = dur.category_name

    # Budget — save range_price (e.g. "200-500") or fall back to category_name
    if session.budget_category_id:
        from app.models.budget_category import BudgetCategory
        bc = db.query(BudgetCategory).filter(BudgetCategory.id == session.budget_category_id).first()
        if bc:
            budget_range = getattr(bc, "range_price", None) or bc.category_name

    # Travel style
    if session.travel_style_id:
        from app.models.travel_style import TravelStyle
        ts = db.query(TravelStyle).filter(TravelStyle.id == session.travel_style_id).first()
        if ts:
            travel_style_text = ts.name

    return {
        "duration_text":     duration_text,
        "budget_range":      budget_range,
        "travel_style_text": travel_style_text,
    }


class BookingService:
    def __init__(self, db: Session):
        self.db   = db
        self.repo = BookingRepository(db)

    def initiate_booking(self, session_key: str, cruise_id: int) -> dict:
        session = (
            self.db.query(TripPlannerSession)
            .filter(TripPlannerSession.session_key == session_key)
            .first()
        )
        if not session:
            raise HTTPException(status_code=404, detail="Session not found")

        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise not found")

        # Pull trip planner preferences to snapshot in the booking
        prefs = _resolve_session_prefs(self.db, session)

        ref = f"BK-{date.today().year}-{str(uuid.uuid4().int)[:6].upper()}"
        booking = Booking(
            booking_reference = ref,
            booking_status    = "initiated",
            booking_date      = date.today(),
            total_amount      = cruise.base_price or 0.0,
            cruise_id         = cruise_id,
            cruise_name       = cruise.cruiseName,
            session_id        = session.id,
            duration_text     = cruise.Duration or prefs["duration_text"],
            budget_range      = prefs["budget_range"],
            travel_style_text = prefs["travel_style_text"],
        )
        self.db.add(booking)
        session.booking_reference = ref
        self.db.commit()
        self.db.refresh(booking)

        return {
            "booking_reference": booking.booking_reference,
            "session_key":       session_key,
            "cruise_id":         cruise_id,
            "cruise_name":       cruise.cruiseName,
            "duration":          prefs["duration_text"],
            "budget_range":      prefs["budget_range"],
            "travel_style":      prefs["travel_style_text"],
            "status":            booking.booking_status,
        }

    def get_available_cabins(self, cruise_id: int) -> dict:
        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise not found")

        cabins = self.db.query(Cabin).filter(Cabin.cruise_id == cruise_id).all()
        return {
            "cruise_id":   cruise_id,
            "cruise_name": cruise.cruiseName,
            "cabins": [
                {"id": c.id, "cabin_type": c.cabin_type, "price": c.price, "inclusions": c.inclusions}
                for c in cabins
            ],
        }

    def select_cabin(self, booking_reference: str, cabin_id: int) -> dict:
        booking = (
            self.db.query(Booking)
            .filter(Booking.booking_reference == booking_reference.upper().strip())
            .first()
        )
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")

        cabin = self.db.query(Cabin).filter(Cabin.id == cabin_id).first()
        if not cabin:
            raise HTTPException(status_code=404, detail="Cabin not found")

        booking.cabin_id       = cabin_id
        booking.cabin_type     = cabin.cabin_type
        booking.cabin_price    = cabin.price
        booking.total_amount   = cabin.price
        booking.booking_status = "cabin_selected"
        self.db.commit()
        self.db.refresh(booking)

        return {
            "booking_reference": booking.booking_reference,
            "cabin_type":        booking.cabin_type,
            "cabin_price":       booking.cabin_price,
            "status":            booking.booking_status,
        }
