from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from pydantic import BaseModel as PydanticBase
from typing import Optional, List
from datetime import date
import uuid

from app.db.session import get_db
from app.models.booking import Booking
from app.utils.arabic_translator import translate_to_english, translate_name_to_english, translate_name_to_arabic, is_arabic, normalize_flexible_date_text, contains_translation_garbage
from app.utils.ports import parse_ports
from app.services.booking_service import BookingService
from app.core.dependencies import require_login, require_admin, get_current_user

router = APIRouter(prefix="/bookings", tags=["Bookings"])


class TravelerItem(PydanticBase):
    full_name:      str
    age:            Optional[str] = None
    gender:         Optional[str] = None      # "Male" | "Female"
    passport_id_no: Optional[str] = None
    contact_number: Optional[str] = None
    email_id:       Optional[str] = None
    passenger_type: Optional[str] = "Adult"   # "Adult" | "Child"
    is_primary:     Optional[int] = 0


class BookingCreate(PydanticBase):
    cruise_id:         Optional[int]   = None
    cruise_name:       Optional[str]   = None
    cabin_type:        Optional[str]   = None
    cabin_price:       Optional[float] = None
    taxes:             Optional[float] = 200
    discount:          Optional[float] = 0
    departure_date:    Optional[str]   = None
    return_date:       Optional[str]   = None
    traveler_name:     Optional[str]   = None
    traveler_age:      Optional[str]   = None
    traveler_passport: Optional[str]   = None
    traveler_contact:  Optional[str]   = None
    traveler_email:    Optional[str]   = None
    # Trip planner preference snapshots
    duration_text:     Optional[str]   = None
    duration:          Optional[str]   = None
    budget_range:      Optional[str]   = None
    travel_style_text: Optional[str]   = None
    session_key:       Optional[str]   = None
    locale:            Optional[str]   = "en"
    # Multi-traveler bookings (SeShat flow). When `travelers` is sent, the
    # primary traveler fills the legacy traveler_* fields above.
    adults_count:      Optional[int]   = None
    children_count:    Optional[int]   = None
    travelers:         List[TravelerItem] = []
    # Cabins picked on the seat map (one per traveler) + the browser's hold token
    hold_token:        Optional[str]   = None
    cabin_unit_ids:    List[int]       = []


class InitiateBookingRequest(PydanticBase):
    session_key: str
    cruise_id:   int


class PaymentPayload(PydanticBase):
    payment_method: Optional[str] = "card"


class CabinSelectRequest(PydanticBase):
    booking_reference: str
    cabin_id:          int


def _booking_summary(b: Booking) -> dict:
    cruise_name = b.cruise_name
    if not cruise_name and b.cruise:
        cruise_name = b.cruise.cruiseName or b.cruise.cruise_name
    from app.services.eticket_pdf_service import format_cruise_duration
    raw_dur = getattr(b, "duration_text", None) or (b.cruise.Duration if b.cruise else None)
    formatted_dur = format_cruise_duration(raw_dur) if raw_dur else None
    return {
        "booking_reference": b.booking_reference,
        "booking_status":    b.booking_status,
        "booking_date":      str(b.booking_date),
        "total_amount":      b.total_amount,
        "cabin_type":        b.cabin_type,
        "cabin_price":       b.cabin_price,
        "departure_date":    b.departure_date,
        "return_date":       b.return_date,
        "traveler_name":     b.traveler_name,
        "cruise_name":       cruise_name,
        "cruise_id":         b.cruise_id,
        "duration":          formatted_dur,
        "cruise_duration":   formatted_dur,
    }


# ── Sprint 5 booking flow ──────────────────────────────────────────────────────

@router.post("/initiate")
def initiate_booking(
    payload: InitiateBookingRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    svc = BookingService(db)
    return svc.initiate_booking(payload.session_key, payload.cruise_id)


@router.get("/available-cabins/{cruise_id}")
def get_available_cabins(cruise_id: int, db: Session = Depends(get_db)):
    svc = BookingService(db)
    return svc.get_available_cabins(cruise_id)


@router.post("/select-cabin")
def select_cabin(
    payload: CabinSelectRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    svc = BookingService(db)
    return svc.select_cabin(payload.booking_reference, payload.cabin_id)


# ── Confirm payment (dummy payment → status = confirmed) ─────────────────────

@router.patch("/confirm-payment/{reference}")
def confirm_payment(
    reference: str,
    payload: PaymentPayload,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    booking = db.query(Booking).filter(
        func.upper(Booking.booking_reference) == reference.upper().strip()
    ).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.booking_status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot confirm a cancelled booking")
    from app.utils.commission_snapshot import snapshot_commission
    snapshot_commission(booking, db)
    booking.booking_status = "confirmed"
    if payload.payment_method:
        booking.payment_method = payload.payment_method
    try:
        from app.services.inventory_service import InventoryService
        with db.begin_nested():   # savepoint — a failure here can't poison the payment
            InventoryService(db).finalize_booking(booking)
    except Exception:
        pass  # seat bookkeeping must never block a payment confirmation
    db.commit()
    db.refresh(booking)

    from app.services.notification_service import notify_booking_status
    notify_booking_status(db, booking, "confirmed")

    # Auto-generate E-Ticket
    try:
        from app.api.eticket_api import generate_eticket
        generate_eticket(booking.booking_reference, db)
    except Exception as e:
        import logging
        logging.error(f"E-ticket auto-generation failed: {e}")

    # Send booking confirmation email (non-blocking)
    try:
        if booking.traveler_email:
            from app.services.email_service import EmailService
            _pax = list(getattr(booking, "passengers", None) or [])
            EmailService(db).send_booking_confirmation(
                to_email          = booking.traveler_email,
                traveler_name     = booking.traveler_name or "Traveler",
                booking_reference = booking.booking_reference,
                cruise_name       = booking.cruise_name or "",
                travel_dates      = f"{booking.departure_date or ''} - {booking.return_date or ''}".strip(" -"),
                cabin_type        = booking.cabin_type or "",
                cruise_id         = booking.cruise_id,
                locale            = getattr(booking, "locale", "en"),
                passenger_count   = len(_pax) or booking.number_of_guests or 1,
                passenger_names   = [p.full_name for p in _pax if p.full_name],
            )
    except Exception:
        pass  # email failure must not block payment confirmation

    return {
        "message":           "Payment confirmed",
        "booking_reference": booking.booking_reference,
        "booking_status":    booking.booking_status,
    }


# ── Simple / Seshat booking (keep all existing endpoints) ─────────────────────

@router.post("")
def create_booking(
    payload: BookingCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    ref   = f"BK-{date.today().year}-{str(uuid.uuid4().int)[:6].upper()}"

    # Multi-traveler (SeShat) bookings: every passenger is stored in
    # traveler_details and the primary one fills the legacy traveler_* fields.
    travelers = payload.travelers or []
    primary   = None
    if travelers:
        for _t in travelers:
            if (_t.passenger_type or "").lower() == "child":
                try:
                    if int(str(_t.age).strip()) >= 18:
                        raise HTTPException(status_code=400, detail="Child passengers must be under 18")
                except (TypeError, ValueError):
                    pass
        primary = next((_t for _t in travelers if _t.is_primary), travelers[0])
        # Every traveler has their own passport
        _passports = ["".join((_t.passport_id_no or "").split()).upper() for _t in travelers]
        _filled = [p for p in _passports if p]
        if len(_filled) != len(set(_filled)):
            raise HTTPException(status_code=400, detail="Each traveler needs a different passport / ID number.")
    num_guests = len(travelers) or 1
    if travelers and payload.cruise_id:
        from app.models.cruise import Cruise as _FareCruise
        from app.services.child_fares import check_child_fare_adult, fares_of
        _fare_cruise = db.query(_FareCruise).filter(_FareCruise.id == payload.cruise_id).first()
        if _fare_cruise:
            check_child_fare_adult([_t.age for _t in travelers], fares_of(_fare_cruise))

    # total_amount = cabin_price × guests + taxes − discount. Single-traveler
    # callers are unchanged (guests = 1); for multi-traveler bookings the client's
    # `taxes` already carries the base price for every traveler plus the 8% tax,
    # so the stored total matches the amount actually charged.
    total = (payload.cabin_price or 0) * num_guests + (payload.taxes or 0) - (payload.discount or 0)

    raw_name     = primary.full_name      if primary else payload.traveler_name
    raw_passport = primary.passport_id_no if primary else payload.traveler_passport
    t_age        = primary.age            if primary else payload.traveler_age
    t_contact    = primary.contact_number if primary else payload.traveler_contact
    t_email      = primary.email_id       if primary else payload.traveler_email

    t_name     = translate_name_to_english(raw_name or "")     or raw_name
    t_name_ar  = translate_name_to_arabic(t_name) if t_name else None
    t_passport = translate_to_english(raw_passport or "") or raw_passport
    # SeShat's "flexible dates" option stores its label as literal Arabic text
    # (e.g. "مواعيدي مرنة") when the traveler is browsing in Arabic — admin/partner
    # views must only ever show English, so normalize before it's ever stored.
    # The flexible-dates marker itself must be recognized and normalized to its
    # canonical English form rather than run through generic translation, since
    # the traveler dashboard re-translates it for display by exact string match.
    t_departure = normalize_flexible_date_text(payload.departure_date) or translate_to_english(payload.departure_date or "") or payload.departure_date
    t_return    = normalize_flexible_date_text(payload.return_date)    or translate_to_english(payload.return_date or "")    or payload.return_date
    # A cruise with sailing dates sails on the one on sale (the next to set
    # sail) — or the past sailing the traveler picked, when testing allows it
    if payload.cruise_id:
        from app.models.cruise import Cruise as _Cruise
        from app.services.booking_refund_service import _parse_departure_date
        from app.services.cruise_schedule import all_sailings, bookable_sailing, booking_closed_reason, sailing_starting
        _cruise = db.query(_Cruise).filter(_Cruise.id == payload.cruise_id).first()
        _picked = _parse_departure_date(payload.departure_date) if payload.departure_date else None
        _sailing = (sailing_starting(_cruise, _picked) or bookable_sailing(_cruise)) if _cruise else None
        if _cruise and not _sailing and all_sailings(_cruise):
            # Its booking has closed (or every sailing has left): nothing to book
            raise HTTPException(status_code=400, detail=booking_closed_reason(_cruise))
        if _sailing:
            t_departure, t_return = _sailing[0].isoformat(), _sailing[1].isoformat()

    # Auto-resolve trip planner preferences from session_key if provided
    duration_text     = payload.duration_text or payload.duration
    budget_range      = payload.budget_range
    travel_style_text = payload.travel_style_text
    session_id        = None

    if payload.session_key:
        from app.models.trip_planner_session import TripPlannerSession
        from app.services.booking_service import _resolve_session_prefs
        _sess = db.query(TripPlannerSession).filter(
            TripPlannerSession.session_key == payload.session_key
        ).first()
        if _sess:
            session_id = _sess.id
            _prefs = _resolve_session_prefs(db, _sess)
            duration_text     = duration_text     or _prefs["duration_text"]
            budget_range      = budget_range      or _prefs["budget_range"]
            travel_style_text = travel_style_text or _prefs["travel_style_text"]

    # Resolve user_id from traveler_email (links booking to a registered user if one exists)
    user_id = None
    if t_email:
        from app.models.user import User as _User
        _u = db.query(_User).filter(
            func.lower(_User.email) == (t_email or "").lower().strip()
        ).first()
        if _u:
            user_id = _u.id

    # Some booking flows (e.g. the SeShat AI recommendation path) can build their
    # payload from a synthetic/derived cruise object that never carried a real
    # cruise_id, even when cruise_name matches a real listing exactly. Without a
    # linked cruise_id, every Arabic (_ar) field downstream (e-ticket, booking
    # summary, confirmation) has nothing to look up and silently falls back to
    # English. Resolve it by name here as a safety net so those flows heal too.
    cruise_id = payload.cruise_id
    if not cruise_id and payload.cruise_name:
        from app.models.cruise import Cruise
        _matched = db.query(Cruise).filter(
            func.lower(func.trim(Cruise.cruiseName)) == payload.cruise_name.strip().lower(),
            Cruise.is_deleted == False,
        ).first()
        if _matched:
            cruise_id = _matched.id

    if cruise_id:
        from app.models.cruise import Cruise
        _c = db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if _c and _c.Duration:
            duration_text = _c.Duration

    booking = Booking(
        booking_reference = ref,
        booking_status    = "pending_payment",
        booking_date      = date.today(),
        total_amount      = total,
        number_of_guests  = num_guests,
        cruise_name       = payload.cruise_name,
        cabin_type        = payload.cabin_type,
        cabin_price       = payload.cabin_price,
        taxes             = payload.taxes,
        discount          = payload.discount,
        departure_date    = t_departure,
        return_date       = t_return,
        traveler_name     = t_name,
        traveler_name_ar  = t_name_ar,
        traveler_age      = t_age,
        traveler_passport = t_passport,
        traveler_contact  = t_contact,
        traveler_email    = (t_email or "").lower().strip() or None,
        cruise_id         = cruise_id,
        user_id           = user_id,
        session_id        = session_id,
        duration_text     = duration_text,
        budget_range      = budget_range,
        travel_style_text = travel_style_text,
        locale            = payload.locale,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    if travelers:
        from app.models.traveler_details import TravelerDetails
        for _t in travelers:
            db.add(TravelerDetails(
                booking_id     = booking.id,
                session_key    = payload.session_key,
                full_name      = translate_name_to_english(_t.full_name or "") or _t.full_name,
                age            = _t.age,
                gender         = _normalize_gender(_t.gender),
                passport_id_no = translate_to_english(_t.passport_id_no or "") or _t.passport_id_no,
                contact_number = _t.contact_number,
                email_id       = (_t.email_id or "").lower().strip() or None,
                passenger_type = _t.passenger_type or "Adult",
                is_primary     = 1 if _t is primary else 0,
            ))
        db.commit()

    # Reserve one cabin per traveler (the ones picked on the seat map). If a
    # picked cabin was taken in the meantime the booking is undone, so the
    # traveler can choose again instead of paying for a cabin they don't get.
    from app.services.inventory_service import InventoryService
    try:
        cabin_codes = InventoryService(db).attach_to_booking(booking, payload.hold_token, payload.cabin_unit_ids)
        db.commit()
    except HTTPException:
        db.rollback()
        from app.models.traveler_details import TravelerDetails as _TD
        db.query(_TD).filter(_TD.booking_id == booking.id).delete(synchronize_session=False)
        db.delete(booking)
        db.commit()
        raise

    created_at_val = getattr(booking, "created_at", None)
    if created_at_val is not None:
        created_at_str = created_at_val.isoformat() if hasattr(created_at_val, "isoformat") else str(created_at_val)
    else:
        created_at_str = str(booking.booking_date) if getattr(booking, "booking_date", None) else None

    return {
        "booking_reference": booking.booking_reference,
        "booking_status":    booking.booking_status,
        "total_amount":      booking.total_amount,
        "booking_date":      str(booking.booking_date),
        "created_at":        created_at_str,
        "cruise_name":       booking.cruise_name,
        "cabin_codes":       cabin_codes,
    }


@router.get("/by-email/{email}")
def get_bookings_by_email(
    email: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    bookings = (
        db.query(Booking)
        .filter(func.lower(Booking.traveler_email) == email.lower().strip())
        .order_by(Booking.created_at.desc().nullslast(), Booking.booking_date.desc().nullslast(), Booking.id.desc())
        .all()
    )
    if not bookings:
        return []
    return [_booking_summary(b) for b in bookings]


@router.get("/by-name/{name}")
def get_bookings_by_name(name: str, db: Session = Depends(get_db)):
    search_name = name.strip()
    en_name     = translate_name_to_english(search_name) if is_arabic(search_name) else search_name

    bookings = (
        db.query(Booking)
        .filter(
            or_(
                func.lower(Booking.traveler_name).contains(search_name.lower()),
                func.lower(Booking.traveler_name).contains(en_name.lower()),
            )
        )
        .all()
    )
    return [_booking_summary(b) for b in bookings]


# ── Admin: update booking status with transition validation ──────────────────
_VALID_TRANSITIONS = {
    "initiated":       ["pending", "confirmed", "cancelled"],
    "pending":         ["confirmed", "cancelled"],
    "pending_payment": ["confirmed", "cancelled", "initiated", "pending"],
    "cabin_selected":  ["confirmed", "cancelled"],
    "confirmed":       ["cancelled"],
    "cancelled":       [],
}

_TRANSITION_ERROR = {
    ("confirmed", "pending"):      "Confirmed bookings cannot be reverted to Pending. Only cancellation is allowed for confirmed bookings.",
    ("confirmed", "initiated"):    "Confirmed bookings cannot be reverted to Initiated. Only cancellation is allowed.",
    ("confirmed", "cabin_selected"): "Confirmed bookings cannot be reverted. Only cancellation is allowed.",
    ("cancelled", "*"):            "Cancelled bookings cannot be changed to any other status.",
}

class StatusUpdatePayload(PydanticBase):
    status: str

class BookingUpdatePayload(PydanticBase):
    traveler_name:    Optional[str] = None
    cruise_name:      Optional[str] = None
    cabin_type:       Optional[str] = None
    departure_date:   Optional[str] = None
    return_date:     Optional[str] = None

@router.patch("/{reference}")
def update_booking(
    reference: str,
    payload: BookingUpdatePayload,
    db: Session = Depends(get_db),
    current_user=Depends(require_admin),
):
    booking = db.query(Booking).filter(
        func.upper(Booking.booking_reference) == reference.upper().strip()
    ).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if payload.departure_date and payload.return_date and payload.return_date < payload.departure_date:
        raise HTTPException(status_code=400, detail="Return date must be on or after the departure date")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(booking, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(booking)
    return _booking_summary(booking)

@router.patch("/{reference}/status")
def update_booking_status(
    reference: str,
    payload: StatusUpdatePayload,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    booking = db.query(Booking).filter(
        func.upper(Booking.booking_reference) == reference.upper().strip()
    ).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    current    = (booking.booking_status or "").lower()
    new_status = payload.status.lower()

    if new_status == current:
        raise HTTPException(status_code=400, detail=f"Booking is already '{current}'.")

    allowed = _VALID_TRANSITIONS.get(current, [])
    if new_status not in allowed:
        msg = (
            _TRANSITION_ERROR.get((current, new_status))
            or _TRANSITION_ERROR.get((current, "*"))
            or f"Cannot change status from '{current.title()}' to '{new_status.title()}'."
        )
        raise HTTPException(status_code=400, detail=msg)

    booking.booking_status = new_status
    db.commit()
    db.refresh(booking)

    from app.services.notification_service import notify_booking_status
    notify_booking_status(db, booking, new_status)
    if new_status == "cancelled":
        # the traveler is told their booking was cancelled (push, best-effort)
        from app.services.push_service import notify_booking_cancelled
        notify_booking_cancelled(db, booking)

    # Send confirmation email when status changes to confirmed
    if new_status == "confirmed":
        # Auto-generate E-Ticket
        try:
            from app.api.eticket_api import generate_eticket
            generate_eticket(booking.booking_reference, db)
        except Exception as e:
            import logging
            logging.error(f"E-ticket auto-generation failed: {e}")

        try:
            if booking.traveler_email:
                from app.services.email_service import EmailService
                _pax = list(getattr(booking, "passengers", None) or [])
                EmailService(db).send_booking_confirmation(
                    to_email          = booking.traveler_email,
                    traveler_name     = booking.traveler_name or "Traveler",
                    booking_reference = booking.booking_reference,
                    cruise_name       = booking.cruise_name or "",
                    travel_dates      = f"{booking.departure_date or ''} - {booking.return_date or ''}".strip(" -"),
                    cabin_type        = booking.cabin_type or "",
                    cruise_id         = booking.cruise_id,
                    locale            = getattr(booking, "locale", "en"),
                    passenger_count   = len(_pax) or booking.number_of_guests or 1,
                    passenger_names   = [p.full_name for p in _pax if p.full_name],
                )
        except Exception:
            pass

    return {
        "message":           f"Booking status updated to '{new_status}'",
        "booking_reference": booking.booking_reference,
        "booking_status":    booking.booking_status,
    }


@router.get("/{reference}")
def get_booking(
    reference: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    b = db.query(Booking).filter(
        func.upper(Booking.booking_reference) == reference.upper().strip()
    ).first()
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")

    cruise = b.cruise
    if not cruise and b.cruise_id:
        from app.models.cruise import Cruise
        cruise = db.query(Cruise).filter(Cruise.id == b.cruise_id).first()

    cruise_name = b.cruise_name
    if not cruise_name and cruise:
        cruise_name = cruise.cruiseName

    ports       = parse_ports(cruise.cruisePort) if cruise else []
    destination = cruise.Destination if cruise else None

    cruise_name_ar = (cruise.cruiseName_ar or None) if cruise else None
    destination_ar = (cruise.Destination_ar or None) if cruise else None
    ship_name_ar   = (cruise.shipName_ar or None) if cruise else None
    ports_ar = ports
    if cruise and cruise.cruisePortNames_ar:
        try:
            import json
            parsed_ar = json.loads(cruise.cruisePortNames_ar)
            if isinstance(parsed_ar, list) and len(parsed_ar) == len(ports):
                ports_ar = parsed_ar
        except Exception:
            pass

    from app.services.eticket_pdf_service import format_cruise_duration
    # Snapshot-first: prefer the duration stored at booking time; fall back to
    # the live cruise setting only when no snapshot exists.
    raw_dur = getattr(b, "duration_text", None) or (cruise.Duration if cruise else None)
    formatted_dur = format_cruise_duration(raw_dur) if raw_dur else None

    return {
        "id":                b.id,
        "booking_reference": b.booking_reference,
        "booking_status":    b.booking_status,
        "booking_date":      str(b.booking_date),
        "total_amount":      b.total_amount,
        "cabin_type":        b.cabin_type,
        "cabin_price":       b.cabin_price,
        "departure_date":    b.departure_date,
        "return_date":       b.return_date,
        "traveler_name":     b.traveler_name,
        "traveler_name_ar":  b.traveler_name_ar if (b.traveler_name_ar and not contains_translation_garbage(b.traveler_name_ar)) else (translate_name_to_arabic(b.traveler_name) if b.traveler_name else None),
        "traveler_age":      b.traveler_age,
        "traveler_passport": b.traveler_passport,
        "traveler_contact":  b.traveler_contact,
        "traveler_email":    b.traveler_email,
        "cruise_name":       cruise_name,
        "cruise_name_ar":    cruise_name_ar,
        "ship_name_ar":      ship_name_ar,
        "cruise_id":         b.cruise_id,
        "destination":       destination,
        "destination_ar":    destination_ar,
        "ports":             ports,
        "ports_ar":          ports_ar,
        "departure_port":    ports[0]  if ports else None,
        "return_port":       ports[-1] if ports else None,
        "departure_port_ar": ports_ar[0]  if ports_ar else None,
        "return_port_ar":    ports_ar[-1] if ports_ar else None,
        # Multi-traveler bookings
        "number_of_guests":  b.number_of_guests or 1,
        "duration":          formatted_dur,
        "cruise_duration":   formatted_dur,
        "passengers":        _passengers(b),
        # Cabins reserved on the seat map (passenger order); [] when the cruise has no seat inventory
        "cabin_codes":       cabin_codes_of(b),
    }


def _normalize_gender(value: Optional[str]) -> Optional[str]:
    """Store gender in English ("Male"/"Female") whatever language the form used."""
    v = (value or "").strip().lower()
    if v in ("male", "m", "ذكر"):
        return "Male"
    if v in ("female", "f", "أنثى", "انثى"):
        return "Female"
    return None


def cabin_codes_of(b: Booking) -> list:
    """Cabin codes reserved for the booking on the seat map, in passenger order
    ([] for bookings on cruises without seat inventory)."""
    from sqlalchemy.orm import object_session
    from app.services.inventory_service import InventoryService
    session = object_session(b)
    if session is None or b.id is None:
        return []
    try:
        return InventoryService(session).booking_codes(b.id)
    except Exception:
        return []


def _passengers(b: Booking) -> list:
    """Every passenger of the booking; falls back to the single legacy traveler."""
    rows = list(getattr(b, "passengers", None) or [])
    codes = cabin_codes_of(b)

    def seat(i):
        return codes[i] if i < len(codes) else None

    if rows:
        # The primary traveler holds the first cabin, matching the order the
        # cabins were reserved in (passenger_index 0 = primary).
        ordered = sorted(rows, key=lambda p: (0 if p.is_primary else 1, p.id or 0))
        return [
            {
                "name":           p.full_name,
                "name_ar":        translate_name_to_arabic(p.full_name) if p.full_name else None,
                "age":            p.age,
                "gender":         p.gender,
                "passport":       p.passport_id_no,
                "contact":        p.contact_number,
                "email":          p.email_id,
                "passenger_type": p.passenger_type or "Adult",
                "is_primary":     bool(p.is_primary),
                "seat":           seat(i),
            }
            for i, p in enumerate(ordered)
        ]
    if b.traveler_name:
        return [{
            "name":           b.traveler_name,
            "name_ar":        b.traveler_name_ar if (b.traveler_name_ar and not contains_translation_garbage(b.traveler_name_ar)) else (translate_name_to_arabic(b.traveler_name) if b.traveler_name else None),
            "age":            b.traveler_age,
            "gender":         None,
            "passport":       b.traveler_passport,
            "contact":        b.traveler_contact,
            "email":          b.traveler_email,
            "passenger_type": "Adult",
            "is_primary":     True,
            "seat":           seat(0),
        }]
    return []
