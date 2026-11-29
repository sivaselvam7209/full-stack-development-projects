from sqlalchemy.orm import Session, joinedload
from app.models.booking import Booking
from app.utils.ports import parse_ports


class BookingDashboardService:
    def __init__(self, db: Session):
        self.db = db

    def get_dashboard(self, skip: int = 0, limit: int = 100) -> dict:
        total    = self.db.query(Booking).count()
        bookings = (
            self.db.query(Booking)
            .options(joinedload(Booking.cruise))
            .offset(skip)
            .limit(limit)
            .all()
        )

        items = []
        for b in bookings:
            cruise_name = b.cruise_name
            if not cruise_name and b.cruise:
                cruise_name = b.cruise.cruiseName
            items.append({
                "id":                b.id,
                "booking_reference": b.booking_reference,
                "booking_status":    b.booking_status,
                "booking_date":      str(b.booking_date) if b.booking_date else None,
                "total_amount":      b.total_amount,
                "cruise_name":       cruise_name,
                "traveler_name":     b.traveler_name,
                "traveler_email":    b.traveler_email,
                "number_of_guests":  b.number_of_guests,
                "cabin_type":        b.cabin_type,
                "departure_date":    b.departure_date,
                "return_date":       b.return_date,
                "traveler_age":      b.traveler_age,
                "traveler_passport": b.traveler_passport,
                "traveler_contact":  b.traveler_contact,
                "ports":             parse_ports(b.cruise.cruisePort) if b.cruise else [],
                "ports_ar":          parse_ports(b.cruise.cruisePortNames_ar) if b.cruise and b.cruise.cruisePortNames_ar else [],
            })
        return {"total": total, "bookings": items}

    def get_payment_data(self, skip: int = 0, limit: int = 100) -> dict:
        bookings = (
            self.db.query(Booking)
            .filter(Booking.booking_status == "confirmed")
            .offset(skip).limit(limit).all()
        )
        items = []
        for b in bookings:
            cruise_name = b.cruise_name
            if not cruise_name and b.cruise:
                cruise_name = b.cruise.cruiseName
            items.append({
                "id":                b.id,
                "booking_reference": b.booking_reference,
                "total_amount":      b.total_amount,
                "cabin_type":        b.cabin_type,
                "cruise_name":       cruise_name,
                "traveler_name":     b.traveler_name,
                "booking_date":      str(b.booking_date) if b.booking_date else None,
                "status":            b.booking_status,
            })
        return {"total": len(items), "payments": items}

    def get_refund_data(self, skip: int = 0, limit: int = 100) -> dict:
        bookings = (
            self.db.query(Booking)
            .filter(Booking.booking_status == "cancelled")
            .offset(skip).limit(limit).all()
        )
        items = []
        for b in bookings:
            cruise_name = b.cruise_name
            if not cruise_name and b.cruise:
                cruise_name = b.cruise.cruiseName
            items.append({
                "id":                b.id,
                "booking_reference": b.booking_reference,
                "total_amount":      b.total_amount,
                "cruise_name":       cruise_name,
                "traveler_name":     b.traveler_name,
                "booking_date":      str(b.booking_date) if b.booking_date else None,
                "status":            b.booking_status,
            })
        return {"total": len(items), "refunds": items}
