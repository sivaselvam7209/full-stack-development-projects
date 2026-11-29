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


def _fmt(b, db: Session, codes_map: dict | None = None, refunds_map: dict | None = None) -> dict:
    """codes_map: {booking_id: [cabin codes]} preloaded for list endpoints so
    a page of bookings doesn't run one seat query per row; refunds_map the
    same for {booking_id: Refund}."""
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
    # Paid only when a real payment was recorded (Stripe/wallet set payment_reference)
    # or the booking was confirmed (admin manual confirm / agency confirm).
    # payment_method is NOT proof of payment: it's set at creation ("card", "agency").
    paid = bool(b.payment_reference) or (b.booking_status or "").lower() in ("confirmed", "completed")
    payment_status = "Paid" if paid else "Pending"

    # Cabins reserved on the seat map — first one belongs to the primary traveler
    if codes_map is not None:
        cabin_codes = codes_map.get(b.id, [])
    else:
        from app.api.booking_api import cabin_codes_of
        cabin_codes = cabin_codes_of(b)
    _seat_order = sorted(passengers, key=lambda p: (0 if p.is_primary else 1, p.id or 0))
    seat_of = {p.id: cabin_codes[i] for i, p in enumerate(_seat_order) if i < len(cabin_codes)}

    created_at_val = getattr(b, "created_at", None)
    if created_at_val is not None:
        created_at_str = created_at_val.isoformat() if hasattr(created_at_val, "isoformat") else str(created_at_val)
    else:
        created_at_str = str(b.booking_date) if getattr(b, "booking_date", None) else None

    cruise = b.cruise
    if not cruise and b.cruise_id:
        from app.models.cruise import Cruise
        cruise = db.query(Cruise).filter(Cruise.id == b.cruise_id).first()

    # A cancelled booking's refund: amount, status, % and the policy rule behind it
    if refunds_map is not None:
        refund = refunds_map.get(b.id)
    else:
        from app.models.refund import Refund
        refund = db.query(Refund).filter(Refund.booking_id == b.id).first()
    refund_out = None
    if refund:
        from app.services.booking_refund_service import BookingRefundService
        refund_out = BookingRefundService(db)._to_response(refund).model_dump()

    from app.services.eticket_pdf_service import format_cruise_duration
    raw_dur = getattr(b, "duration_text", None) or (cruise.Duration if cruise else None)
    formatted_dur = format_cruise_duration(raw_dur) if raw_dur else None

    return {
        "booking_reference": b.booking_reference,
        "booking_status":    b.booking_status,
        "booking_date":      str(b.booking_date) if b.booking_date else None,
        "created_at":        created_at_str,
        "total_amount":      b.total_amount,
        "cruise_name":       cruise_name,
        "cruise_name_ar":    (cruise.cruiseName_ar or None) if cruise else None,
        "destination":       cruise.Destination if cruise else None,
        "destination_ar":    (cruise.Destination_ar or None) if cruise else None,
        "cruise_id":         b.cruise_id,
        "cruise_image":      cruise_image,
        "ship_name":         cruise.shipName if cruise else None,
        "ship_name_ar":      (cruise.shipName_ar or None) if cruise else None,
        "partner_name":      (cruise.partner.full_name if cruise and cruise.partner else None),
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
        "duration":          formatted_dur,
        "cruise_duration":   formatted_dur,
        "ports_of_call":     parse_ports(cruise.cruisePort) if cruise and cruise.cruisePort else [],
        # Arabic port names, in the same order (empty when they don't line up)
        "ports_of_call_ar":  _ports_ar(cruise) if cruise else [],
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
        "refund":            refund_out,
        # Trip planner preference snapshots
        "budget_range":      getattr(b, "budget_range",      None),
        "travel_style":      travel_style,
    }


def _refunds_map(db: Session, bookings) -> dict:
    from app.models.refund import Refund
    ids = [b.id for b in bookings]
    if not ids:
        return {}
    return {r.booking_id: r for r in db.query(Refund).filter(Refund.booking_id.in_(ids)).all()}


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
    codes_map, refunds_map = _codes_map(db, bookings), _refunds_map(db, bookings)
    return {"total": total, "bookings": [_fmt(b, db, codes_map, refunds_map) for b in bookings]}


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
    codes_map, refunds_map = _codes_map(db, bookings), _refunds_map(db, bookings)
    return [_fmt(b, db, codes_map, refunds_map) for b in bookings]
