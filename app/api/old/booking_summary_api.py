from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date

from app.db.session import get_db
from app.services.booking_summary_service import BookingSummaryService
from app.core.dependencies import require_login, get_current_user
from app.models.rating import Rating
from app.utils.ports import parse_ports

router = APIRouter(prefix="/booking-summary", tags=["Booking Summary"])


def _ports_ar(cruise) -> list:
    if not cruise or not cruise.cruisePort or not getattr(cruise, "cruisePortNames_ar", None):
        return []
    ports, ports_ar = parse_ports(cruise.cruisePort), parse_ports(cruise.cruisePortNames_ar)
    return ports_ar if len(ports_ar) == len(ports) else []


def _fmt(b, db: Session, codes_map: dict | None = None) -> dict:
    """codes_map: {booking_id: [cabin codes]} preloaded for list endpoints so
    a page of bookings doesn't run one seat query per row."""
    # Prefer the live cruise/travel-style name so a rename in Listings / Smart
    # Trip Planner shows up immediately, even on bookings made before the rename.
    # Falls back to the snapshot taken at booking time if the cruise/session was
    # since deleted.
    cruise_name = b.cruise.cruiseName if b.cruise else b.cruise_name

    travel_style = b.travel_style_text
    if b.session and b.session.travel_style:
        travel_style = b.session.travel_style.name

    cruise_image = None
    if b.cruise and b.cruise.images:
        cruise_image = next(
            (img.image_url for img in b.cruise.images if img.is_primary),
            b.cruise.images[0].image_url,
        )

    # Completed one full day after the trip's last day (return date, or
    # departure + cruise duration) — same rule the rating API applies.
    from app.utils.trip_dates import trip_completed
    is_completed = bool(
        trip_completed(b)
        and (b.booking_status or "").lower() in ("confirmed", "completed")
    )
    is_rated = db.query(Rating.id).filter(Rating.booking_id == b.id).first() is not None

    # Multi-traveler bookings store every passenger in traveler_details
    passengers = list(getattr(b, "passengers", None) or [])
    primary    = next((p for p in passengers if p.is_primary), passengers[0] if passengers else None)
    # payment_method is only set once a payment succeeds (wallet / stripe)
    payment_status = "Paid" if b.payment_method or (b.booking_status or "").lower() == "confirmed" else "Pending"

    # Cabins reserved on the seat map — first one belongs to the primary traveler
    if codes_map is not None:
        cabin_codes = codes_map.get(b.id, [])
    else:
        from app.api.booking_api import cabin_codes_of
        cabin_codes = cabin_codes_of(b)
    _seat_order = sorted(passengers, key=lambda p: (0 if p.is_primary else 1, p.id or 0))
    seat_of = {p.id: cabin_codes[i] for i, p in enumerate(_seat_order) if i < len(cabin_codes)}

    return {
        "booking_reference": b.booking_reference,
        "booking_status":    b.booking_status,
        "booking_date":      str(b.booking_date) if b.booking_date else None,
        "total_amount":      b.total_amount,
        "cruise_name":       cruise_name,
        "cruise_name_ar":    (b.cruise.cruiseName_ar or None) if b.cruise else None,
        "destination":       b.cruise.Destination if b.cruise else None,
        "destination_ar":    (b.cruise.Destination_ar or None) if b.cruise else None,
        "cruise_id":         b.cruise_id,
        "cruise_image":      cruise_image,
        "ship_name":         b.cruise.shipName if b.cruise else None,
        "ship_name_ar":      (b.cruise.shipName_ar or None) if b.cruise else None,
        "partner_name":      (b.cruise.partner.full_name if b.cruise and b.cruise.partner else None),
        "cabin_type":        b.cabin_type,
        "cabin_price":       b.cabin_price,
        "cabin_codes":       cabin_codes,
        "payment_method":    b.payment_method,
        "payment_status":    payment_status,
        "departure_date":    b.departure_date,
        "return_date":       b.return_date,
        "number_of_guests":  b.number_of_guests or len(passengers) or 1,
        "traveler_name":     b.traveler_name,
        "traveler_email":    b.traveler_email,
        "traveler_contact":  b.traveler_contact,
        "traveler_age":      b.traveler_age,
        "traveler_passport": b.traveler_passport or (primary.passport_id_no if primary else None),
        "cruise_duration":   b.cruise.Duration if b.cruise else None,
        "ports_of_call":     parse_ports(b.cruise.cruisePort) if b.cruise and b.cruise.cruisePort else [],
        # Arabic port names, in the same order (empty when they don't line up)
        "ports_of_call_ar":  _ports_ar(b.cruise),
        "guests": [
            {
                "name":            p.full_name,
                "age":             p.age,
                "gender":          p.gender,
                "passenger_type":  p.passenger_type or "Adult",
                "is_primary":      p.is_primary,
                "passport_number": p.passport_id_no,
                "seat":            seat_of.get(p.id),
            }
            for p in passengers
        ],
        "trip_status":       "completed" if is_completed else "upcoming",
        "is_rated":          is_rated,
        # Trip planner preference snapshots
        "duration":          getattr(b, "duration_text",     None),
        "budget_range":      getattr(b, "budget_range",      None),
        "travel_style":      travel_style,
    }


def _codes_map(db: Session, bookings) -> dict:
    from app.services.inventory_service import InventoryService
    try:
        return InventoryService(db).booking_codes_map([b.id for b in bookings])
    except Exception:
        return {}


@router.get("/all")
def get_all_bookings(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    # Admin → every booking. Partner → only bookings on cruises they own
    # (Partner "Booking Management Dashboard" table). Anyone else → 403.
    role = str(getattr(current_user.role, "value", current_user.role) or "").lower()
    svc  = BookingSummaryService(db)
    if role == "admin":
        bookings = svc.get_all(skip, limit)
        total    = svc.count_all()
    elif role == "partner":
        bookings = svc.get_partner_bookings(current_user.id, skip, limit)
        total    = svc.count_partner_bookings(current_user.id)
    else:
        raise HTTPException(status_code=403, detail="Admin or partner access required")
    codes_map = _codes_map(db, bookings)
    return {"total": total, "bookings": [_fmt(b, db, codes_map) for b in bookings]}


@router.get("/by-reference/{reference}")
def get_by_reference(
    reference: str,
    db: Session = Depends(get_db),
    _user=Depends(require_login),           # any logged-in traveler
):
    svc     = BookingSummaryService(db)
    booking = svc.get_by_reference(reference)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    return _fmt(booking, db)


@router.get("/by-email/{email}")
def get_by_email(
    email: str,
    db: Session = Depends(get_db),
    _user=Depends(require_login),           # any logged-in traveler
):
    svc      = BookingSummaryService(db)
    bookings = svc.get_by_email(email)
    codes_map = _codes_map(db, bookings)
    return [_fmt(b, db, codes_map) for b in bookings]
