"""
Traveler-facing (no-login) booking API.
All listing/detail/filter endpoints are public.
Save/unsave endpoints require login.
"""

from datetime import date, datetime
from typing import List, Optional
import uuid
import json
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel as PydanticBase
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.booking import Booking
from app.models.cabin import Cabin
from app.models.saved_cruise import SavedCruise
from app.core.dependencies import get_current_user, get_optional_traveler
from app.utils.arabic_translator import translate_name_to_english, translate_name_to_arabic, translate_to_english
from app.utils.ports import parse_ports

router = APIRouter(prefix="/traveler", tags=["Traveler Booking"])


# ─────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────

def _fmt_price(val) -> str:
    if val is None:
        return "$0"
    return f"${int(val):,}"


def _parse_duration(duration_str: Optional[str]) -> tuple[int, int]:
    """Return (days, nights) parsed from duration_str without hardcoded assumptions.
    '1' or '1 Day' -> (1, 0)
    '3' or '3 Days' -> (3, 2)
    '5 Nights / 6 Days' -> (6, 5)
    """
    if not duration_str:
        return (1, 0)
    text = str(duration_str).strip()
    m_nd = re.fullmatch(r"(\d+)\s*nights?\s*[/,-]\s*(\d+)\s*days?", text, re.IGNORECASE)
    if m_nd:
        return (int(m_nd.group(2)), int(m_nd.group(1)))
    m_dn = re.fullmatch(r"(\d+)\s*days?\s*[/,-]\s*(\d+)\s*nights?", text, re.IGNORECASE)
    if m_dn:
        return (int(m_dn.group(1)), int(m_dn.group(2)))
    m_day = re.search(r"(\d+)\s*days?", text, re.IGNORECASE)
    if m_day:
        d = int(m_day.group(1))
        return (d, max(0, d - 1))
    m_night = re.search(r"(\d+)\s*nights?", text, re.IGNORECASE)
    if m_night:
        n = int(m_night.group(1))
        return (n + 1, n)
    m_digit = re.search(r"\d+", text)
    if m_digit:
        d = int(m_digit.group(0))
        return (d, max(0, d - 1))
    return (1, 0)


def _parse_days(duration_str: Optional[str]) -> int:
    return _parse_duration(duration_str)[0]


def _cruise_highlights(c: Cruise) -> tuple:
    """(highlights, highlights_ar) for the cruise card and the Overview tab —
    summarised from the programmes entered per port in the listing, plus one
    point with the cabins' views / locations. Arabic is translated on the
    page, so highlights_ar stays empty here."""
    from app.services.child_fares import child_fare_highlight
    from app.services.cruise_form_service import cabin_views_highlight, route_highlights
    views = cabin_views_highlight(c)
    # Child fares lead, so the card's top three always show the offer
    offer = child_fare_highlight(c)
    lines = route_highlights(c, limit=8 - bool(views) - bool(offer))
    return ([offer] if offer else []) + lines + ([views] if views else []), []


def _views_notes(c: Cruise) -> dict:
    from app.services.cruise_form_service import cabin_views_highlight
    return {"cabin_views_note": cabin_views_highlight(c), "cabin_views_note_ar": cabin_views_highlight(c, lang="ar")}


def _cruise_amenities(c: Cruise) -> list:
    """Amenities of the cruise's active cabin types (amenities catalog)."""
    from app.services.cruise_form_service import cabin_amenities, is_active_cabin
    names, seen = [], set()
    for cabin in sorted(c.cabins or [], key=lambda x: x.id or 0):
        if not is_active_cabin(cabin):
            continue
        for name in cabin_amenities(cabin):
            if name.lower() not in seen:
                seen.add(name.lower())
                names.append(name)
    return names


from app.services.child_fares import (  # noqa: E402
    check_child_fare_adult, child_fare_discount, child_fare_fields, child_fare_highlight, fares_of,
)
from app.services.cruise_schedule import (  # noqa: E402
    bookable_sailing, booking_closed_reason, schedule_fields, traveler_listed, upcoming_clause,
)
from app.services.cruise_ratings import NO_RATING, cruise_rating, rating_stats  # noqa: E402

TAX_RATE = 0.08  # 8% tax applied to every booking, after any discount


# Discount rules and the traveler price per person live in cruise_pricing —
# shared with the booking charge below, SeShat AI and the price pushes.
from app.services.cruise_pricing import (  # noqa: E402
    active_discount as _get_active_discount,
    apply_discount as _apply_discount,
    effective_base_price,
    traveler_price,
)


_UNSET = object()


def _cruise_to_card(c: Cruise, rating=_UNSET) -> dict:
    """rating: (average, review count) from the ratings table — looked up here
    when not passed (a list passes them in, read in one query)."""
    images = [img.image_url for img in c.images] if c.images else []
    img = images[0] if images else None

    # The admin's base price with today's override, struck through when a
    # discount is active, then less the discount (cruise_pricing)
    pricing        = traveler_price(c)
    price          = pricing["price"]
    old_price      = pricing["before_discount"]
    savings        = pricing["savings"]
    discount_type  = pricing["discount_type"]
    discount_value = pricing["discount_value"]

    num_days, nights = _parse_duration(c.Duration)

    confirmed_bookings = len([b for b in c.bookings if b.booking_status == "confirmed"])
    highlights, highlights_ar = _cruise_highlights(c)
    if rating is _UNSET:
        from sqlalchemy.orm import object_session
        rating = cruise_rating(object_session(c), c.id)
    avg_rating, review_count = rating or NO_RATING

    if c.travel_styles:
        tag    = c.travel_styles[0].name
        tag_ar = c.travel_styles[0].name_ar or ""
    else:
        tag    = "Luxury"
        tag_ar = "فاخر"

    # Ports of call — Arabic list only when it lines up 1:1 with the English one
    _ports    = parse_ports(c.cruisePort)
    _ports_ar = parse_ports(c.cruisePortNames_ar) if c.cruisePortNames_ar else []
    if len(_ports_ar) != len(_ports):
        _ports_ar = []

    return {
        "id":            c.id,
        "badge":         c.cruiseLine or "Nile Cruise",
        "badge_ar":      c.cruiseLine_ar or "",
        "tag":           tag,
        "tag_ar":        tag_ar,
        "title":         c.cruiseName,
        "title_ar":      c.cruiseName_ar or "",
        "location":      c.Destination or c.cruisePort or "",
        "location_ar":   c.Destination_ar or c.cruisePort_ar or "",
        "starting_point": c.starting_point or "",
        # Travelers' reviews (ratings table): None until someone rates it
        "rating":        avg_rating,
        "reviews":       review_count,
        "days":          "1 Day" if num_days == 1 else f"{num_days} Days",
        "nights":        "0 Nights" if nights == 0 else ("1 Night" if nights == 1 else f"{nights} Nights"),
        "num_days":      num_days,
        "num_nights":    nights,
        "Duration":      c.Duration,
        "duration":      c.Duration,
        "highlights":    highlights,
        "highlights_ar": highlights_ar,
        # Child fares: free / half price up to an age (None = no offer)
        **child_fare_fields(c),
        "child_fare_note":    child_fare_highlight(c),
        "child_fare_note_ar": child_fare_highlight(c, "ar"),
        # The cabin views / locations highlight, with its Arabic when it has one
        **_views_notes(c),
        "guests":        f"Up to {c.capacity or 0} guests" if c.capacity else "Limited spots available",
        "capacity":      c.capacity or 0,
        "price":         _fmt_price(price),
        "oldPrice":      _fmt_price(old_price),
        # The cruise's base price with today's price override applied. A booking
        # is charged base + cabin price per person (see create_direct_booking),
        # so the booking page needs this rather than the card's price above.
        "base_price":    pricing["base_price"],
        "list_base_price": pricing["list_base_price"],
        "savings":       savings,
        "discount_type":  discount_type,
        "discount_value": discount_value,
        "price_raw":     float(price),
        "image":         img,
        "images":        images,
        "description":    c.Description or "",
        "description_ar": c.Description_ar or "",
        "ports":          _ports,
        "ports_ar":       _ports_ar,
        "booking_count": confirmed_bookings,
        # Start / return sailing, and whether it can still be booked (from tomorrow on)
        **schedule_fields(c),
    }


def _seat_fields(db: Session, cruise_id: int) -> dict:
    """Seats of the sailing on sale, for the Explore cards. Sold out = every seat
    is booked; a seat held by someone still in checkout may free up, so it
    doesn't count. A cruise without seat inventory is never sold out."""
    from app.services.inventory_service import InventoryService
    seats = InventoryService(db).seat_summary(cruise_id)
    return {
        "seats_total": seats["total"],
        "seats_available": seats["available"],
        "sold_out": seats["total"] > 0 and seats["booked"] >= seats["total"],
    }


def _parse_itinerary(c: Cruise) -> list:
    """The cruise's itinerary exactly as listed: one stop per port in sailing
    order, with the description and programmes entered for that port."""
    from app.services.cruise_form_service import itinerary_for_form

    stops = itinerary_for_form(c)
    if not stops:
        return []
    try:
        ports_ar = json.loads(c.cruisePortNames_ar or "[]")
        if not isinstance(ports_ar, list) or len(ports_ar) != len(stops):
            ports_ar = []
    except Exception:
        ports_ar = []

    return [
        {
            "day":            i + 1,
            "title":          stop["port"],
            "title_ar":       ports_ar[i] if ports_ar else stop["port"],
            "description":    stop["description"],
            "description_ar": "",
            "tags":           stop["programs"],
            "tags_ar":        [],
        }
        for i, stop in enumerate(stops)
    ]


def _cabin_to_dict(cab, seats: Optional[dict] = None) -> dict:
    """seats: {"total", "available"} for cabin types with seat inventory."""
    from app.services.cruise_form_service import cabin_amenities, cabin_deck_name, cabin_view_locations, normalize_view_type
    features = cabin_amenities(cab) or ["Private Bathroom", "Air Conditioning", "TV"]
    return {
        "id":        cab.id,
        "name":      cab.cabin_type,
        "sleeps":    cab.capacity or 2,
        # Live count from the seat inventory; 20 is the legacy placeholder for
        # cabin types that were never given a seat capacity.
        "available": seats["available"] if seats else 20,
        "total":     seats["total"] if seats else None,
        "sold_out":  bool(seats and seats["available"] <= 0),
        "view_type": cab.view_type or normalize_view_type(None, cab.cabin_type),
        "deck":      cabin_deck_name(cab) if getattr(cab, "deck", None) else None,
        "features":  features,
        "description": (cab.description or "").strip() or None,
        "view_locations": cabin_view_locations(cab),
        "price":     _fmt_price(cab.price),
        "price_raw": float(cab.price or 0),
    }


# ─────────────────────────────────────────────────────────────
# GET /traveler/cruise-types
# ─────────────────────────────────────────────────────────────

@router.get("/cruise-types")
def get_cruise_types(db: Session = Depends(get_db)):
    rows = (
        db.query(Cruise.cruiseLine, Cruise.cruiseLine_ar)
        .filter(
            Cruise.Status == CruiseStatusEnum.ACTIVE,
            Cruise.is_deleted == False,
            Cruise.cruiseLine != None,
        )
        .distinct()
        .all()
    )
    seen = {}
    for name, name_ar in rows:
        if name and name not in seen:
            seen[name] = name_ar or ""
    return [{"name": name, "name_ar": name_ar} for name, name_ar in seen.items()]


# ─────────────────────────────────────────────────────────────
# GET /traveler/view-locations
# ─────────────────────────────────────────────────────────────

@router.get("/view-locations")
def get_view_locations(db: Session = Depends(get_db)):
    """The explore page's View / Location filter: every view / location set on
    the active cabin types of the cruises travelers can see — the standard
    ones first, in their usual order, then the rest A–Z. name_ar: the
    standard ones' Arabic (others are translated on the page)."""
    from app.services.cruise_form_service import VIEW_LOCATION_AR, cruise_view_location_names, view_location_sort_key
    cruises = db.query(Cruise).filter(
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,  # noqa: E712
        upcoming_clause(),
    ).all()
    names = {}
    for cruise in cruises:
        if not traveler_listed(cruise):
            continue
        for name in cruise_view_location_names(cruise):
            names.setdefault(name.lower(), name)
    ordered = sorted(names.values(), key=view_location_sort_key)
    return [{"name": name, "name_ar": VIEW_LOCATION_AR.get(name.lower(), "")} for name in ordered]


# ─────────────────────────────────────────────────────────────
# GET /traveler/amenities
# ─────────────────────────────────────────────────────────────

FALLBACK_AMENITIES = ["Wi-Fi", "Pool", "Spa", "Restaurant", "Bar", "Sun Deck", "Jacuzzi", "Gym", "Entertainment", "Recreation Area"]

@router.get("/amenities")
def get_amenities(db: Session = Depends(get_db)):
    rows = db.query(Cabin.inclusions).filter(Cabin.inclusions != None).all()
    amenities: set = set()
    for (inc,) in rows:
        for a in (inc or "").split(","):
            a = a.strip()
            if a and len(a) > 1:
                amenities.add(a)
    return sorted(amenities) if amenities else FALLBACK_AMENITIES


# ─────────────────────────────────────────────────────────────
# GET /traveler/cruises  — list with sort + filter
# ─────────────────────────────────────────────────────────────

@router.get("/cruises")
def list_traveler_cruises(
    search:           Optional[str]   = Query(None),
    sort:             Optional[str]   = Query("most_popular"),
    cruise_type:      Optional[str]   = Query(None),
    view_location:    Optional[str]   = Query(None),  # a cabin type with this View / Location
    price_min:        Optional[float] = Query(None),
    price_max:        Optional[float] = Query(None),
    duration_ranges:  Optional[str]   = Query(None),  # "3-4,4-6,6-8,8plus"
    amenities_filter: Optional[str]   = Query(None),  # "Wi-Fi,Pool"
    db:               Session         = Depends(get_db),
    traveler                          = Depends(get_optional_traveler),
):
    # Upcoming sailings only — today's still show (booking closed), earlier
    # ones and cruises without sailing dates don't
    q = db.query(Cruise).filter(
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
        upcoming_clause(),
    )

    if search:
        term = f"%{search.lower()}%"
        q = q.filter(
            (Cruise.cruiseName.ilike(term)) |
            (Cruise.Destination.ilike(term)) |
            (Cruise.cruiseLine.ilike(term))
        )

    if cruise_type and cruise_type.lower() not in ("all", "all cruise types", "all types", ""):
        q = q.filter(Cruise.cruiseLine.ilike(f"%{cruise_type}%"))

    # The cruises with a sailing still to come (tomorrow or later) — one that
    # has set sail gives way to its next sailing — or, with none left to book,
    # one under way right now ("Sailing now", booking closed, listed last)
    cruises = [c for c in q.all() if traveler_listed(c)]
    ratings = rating_stats(db, [c.id for c in cruises])
    cards   = [{**_cruise_to_card(c, ratings.get(c.id, NO_RATING)), **_seat_fields(db, c.id)} for c in cruises]

    # ── Client-side filtering ──────────────────────────────────────
    # Quick cruise: 1-3 days
    if sort == "quick_cruise":
        cards = [c for c in cards if c["num_days"] <= 3]

    # Duration range filter
    if duration_ranges:
        ranges = [r.strip() for r in duration_ranges.split(",")]
        def _in_range(days: int) -> bool:
            for r in ranges:
                if r == "3-4"  and 3 <= days <= 4:  return True
                if r == "4-6"  and 4 < days <= 6:   return True
                if r == "6-8"  and 6 < days <= 8:   return True
                if r == "8plus" and days > 8:        return True
            return False
        cards = [c for c in cards if _in_range(c["num_days"])]

    # View / Location filter — a cruise with a cabin type that has it
    if view_location and view_location.strip().lower() not in ("all", ""):
        from app.services.cruise_form_service import cruise_view_location_names
        wanted = view_location.strip().lower()
        keep = {c.id for c in cruises if wanted in {n.lower() for n in cruise_view_location_names(c)}}
        cards = [c for c in cards if c["id"] in keep]

    # Price filter
    if price_min is not None:
        cards = [c for c in cards if c["price_raw"] >= price_min]
    if price_max is not None:
        cards = [c for c in cards if c["price_raw"] <= price_max]

    # Amenities filter — check cabin inclusions via matching cruise objects
    if amenities_filter:
        filter_list = [a.strip().lower() for a in amenities_filter.split(",") if a.strip()]
        cruise_map  = {c.id: c for c in cruises}
        def _has_amenities(card: dict) -> bool:
            cruise = cruise_map.get(card["id"])
            if not cruise:
                return False
            all_inc = " ".join((cab.inclusions or "").lower() for cab in cruise.cabins)
            return all(a in all_inc for a in filter_list)
        cards = [c for c in cards if _has_amenities(c)]

    # ── Sorting ────────────────────────────────────────────────────
    if sort == "price_low":
        cards.sort(key=lambda c: c["price_raw"])
    elif sort == "price_high":
        cards.sort(key=lambda c: c["price_raw"], reverse=True)
    elif sort == "highest_rated":
        cards.sort(key=lambda c: (c["rating"] or 0, c["reviews"], c["booking_count"]), reverse=True)
    else:  # most_popular or quick_cruise
        cards.sort(key=lambda c: (c["booking_count"] * 0.7 + (c["rating"] or 0) * 0.3), reverse=True)
    # Sold-out cruises after the ones with seats left, and cruises sailing now
    # (nothing left to book) last
    cards.sort(key=lambda c: (not c["booking_open"], c["sold_out"]))

    # Remove internal fields before returning
    for c in cards:
        c.pop("price_raw",     None)
        c.pop("booking_count", None)

    # A signed-in traveler who searched by name / destination is interested in
    # what it found → their price-drop and discount pushes (push_service rule 6).
    # An unfiltered "show everything" listing isn't a signal of interest.
    if traveler and search and search.strip():
        from app.services.push_service import log_cruise_search
        for c in cards:
            log_cruise_search(db, traveler.id, c["id"], source="search")

    return cards


# ─────────────────────────────────────────────────────────────
# GET /traveler/cruises/{cruise_id}
# ─────────────────────────────────────────────────────────────

@router.get("/cruises/{cruise_id}")
def get_traveler_cruise(cruise_id: int, db: Session = Depends(get_db), traveler=Depends(get_optional_traveler)):
    c = db.query(Cruise).filter(
        Cruise.id == cruise_id,
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
    ).first()
    if not c:
        raise HTTPException(status_code=404, detail="Cruise not found")

    from app.services.cruise_form_service import is_active_cabin
    from app.services.inventory_service import InventoryService

    seats = InventoryService(db).cabin_type_seats(c.id)
    base               = {**_cruise_to_card(c), **_seat_fields(db, c.id)}
    base["cabins"]     = [
        _cabin_to_dict(cab, seats.get(cab.id))
        for cab in sorted(c.cabins, key=lambda x: x.id)
        if is_active_cabin(cab)
    ]
    base["has_seat_map"] = bool(seats)
    base["itinerary"]  = _parse_itinerary(c)
    base["amenities"]  = _cruise_amenities(c)
    # Opening a cruise is the clearest "interested in this one" signal → the
    # signed-in traveler gets its price-drop / discount pushes (rule 6)
    if traveler:
        from app.services.push_service import log_cruise_search
        log_cruise_search(db, traveler.id, c.id, source="search")
    return base


@router.get("/cruises/{cruise_id}/route")
def get_traveler_cruise_route(cruise_id: int, db: Session = Depends(get_db)):
    """Ports of call with coordinates, per-leg distance and approximate total km
    (drives the route map / "Total route" on the cruise details page)."""
    c = db.query(Cruise).filter(
        Cruise.id == cruise_id,
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
    ).first()
    if not c:
        raise HTTPException(status_code=404, detail="Cruise not found")

    from app.services.port_route_service import build_route
    return build_route(db, parse_ports(c.cruisePort))


# ─────────────────────────────────────────────────────────────
# Save / Unsave cruise  (login required)
# ─────────────────────────────────────────────────────────────

@router.post("/save-cruise/{cruise_id}")
def save_cruise(cruise_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    if current_user is None:
        raise HTTPException(status_code=401, detail="Login required to save cruises")
    existing = db.query(SavedCruise).filter(
        SavedCruise.user_id == current_user.id,
        SavedCruise.cruise_id == cruise_id,
    ).first()
    if existing:
        return {"saved": True, "message": "Already saved"}
    sc = SavedCruise(user_id=current_user.id, cruise_id=cruise_id, saved_at=datetime.utcnow())
    db.add(sc)
    db.commit()
    return {"saved": True}


@router.delete("/save-cruise/{cruise_id}")
def unsave_cruise(cruise_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    if current_user is None:
        raise HTTPException(status_code=401, detail="Login required")
    db.query(SavedCruise).filter(
        SavedCruise.user_id == current_user.id,
        SavedCruise.cruise_id == cruise_id,
    ).delete()
    db.commit()
    return {"saved": False}


@router.get("/saved-cruises")
def list_saved_cruises(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    if current_user is None:
        raise HTTPException(status_code=401, detail="Login required")
    rows = db.query(SavedCruise).filter(SavedCruise.user_id == current_user.id).all()
    result = []
    for row in rows:
        if row.cruise and not row.cruise.is_deleted:
            card = _cruise_to_card(row.cruise)
            card["saved_at"] = row.saved_at.isoformat() if row.saved_at else None
            result.append(card)
    return result


@router.get("/saved-cruises/ids")
def saved_cruise_ids(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    if current_user is None:
        return []
    rows = db.query(SavedCruise.cruise_id).filter(SavedCruise.user_id == current_user.id).all()
    return [r[0] for r in rows]


# ─────────────────────────────────────────────────────────────
# POST /traveler/book
# ─────────────────────────────────────────────────────────────

class DirectTravelerItem(PydanticBase):
    """One passenger on the direct-booking flow. Every passenger carries the
    same field set (name, age, passport, email, phone) — only travel_date and
    special_requests stay booking-level (primary-only), not per-passenger."""
    first_name:     str
    last_name:      Optional[str] = ""
    age:            Optional[str] = None
    gender:         Optional[str] = None      # "Male" | "Female"
    passport_id_no: Optional[str] = None
    email:          Optional[str] = None
    phone:          Optional[str] = None


class DirectBookingRequest(PydanticBase):
    cruise_id:        int
    passengers:       int = 1
    first_name:       str
    last_name:        str
    email:            str
    phone:            Optional[str] = None
    travel_date:      Optional[str] = None
    special_requests: Optional[str] = None
    cabin_name:       Optional[str] = None
    cabin_price:      Optional[float] = None
    payment_method:   Optional[str] = "card"
    locale:           Optional[str] = "en"
    # Every passenger on this booking — index 0 is the primary traveler (same
    # person as first_name/last_name above). Optional for backward compat with
    # older frontend builds that only ever sent the single primary traveler.
    travelers:        List[DirectTravelerItem] = []
    # Cabins picked on the seat map (one per passenger) and the browser's hold
    # token that reserved them. Optional — a cruise with seat inventory assigns
    # free cabins itself when nothing was picked.
    hold_token:       Optional[str] = None
    cabin_unit_ids:   List[int] = []


@router.post("/book")
def create_direct_booking(
    payload: DirectBookingRequest,
    db: Session = Depends(get_db),
    traveler=Depends(get_optional_traveler),
):
    cruise = db.query(Cruise).filter(
        Cruise.id == payload.cruise_id,
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
    ).first()
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found or unavailable")
    # Booking without AI books sailings from tomorrow on
    closed = booking_closed_reason(cruise)
    if closed:
        raise HTTPException(status_code=400, detail=closed)
    # Every traveler on the booking has their own passport
    _passports = [
        "".join((t.passport_id_no or "").split()).upper() for t in payload.travelers
    ]
    _filled = [p for p in _passports if p]
    if len(_filled) != len(set(_filled)):
        raise HTTPException(status_code=400, detail="Each traveler needs a different passport / ID number.")

    sailing = bookable_sailing(cruise)   # the sailing on sale: the booking's dates

    cabin_price = payload.cabin_price
    if cabin_price is None:
        cabin_prices = [cab.price for cab in cruise.cabins if cab.price]
        cabin_price  = min(cabin_prices) if cabin_prices else 0

    base_price       = effective_base_price(cruise)  # with today's price override
    price_per_person = base_price + cabin_price
    subtotal         = price_per_person * payload.passengers

    # Child fares (free / half price up to an age) come off before any discount
    ages = [t.age for t in payload.travelers]
    fares = fares_of(cruise)
    check_child_fare_adult(ages, fares)
    child = child_fare_discount(price_per_person, ages, fares)
    after_child = max(0, subtotal - child["amount"])

    discount_type, discount_value = _get_active_discount(cruise)
    discount = _apply_discount(after_child, discount_type, discount_value)

    taxable_amount = max(0, after_child - discount)
    tax            = round(taxable_amount * TAX_RATE, 2)
    total          = taxable_amount + tax

    ref = f"TRV-{uuid.uuid4().hex[:8].upper()}"

    t_name = translate_name_to_english(f"{payload.first_name} {payload.last_name}".strip())
    # The primary's age/passport live on travelers[0]; mirror them onto the
    # booking's legacy traveler_* columns so every screen that still reads those
    # (confirmation, admin/partner booking views) shows them instead of "—".
    primary = payload.travelers[0] if payload.travelers else None
    t_passport = (translate_to_english(primary.passport_id_no or "") or primary.passport_id_no) if primary else None

    booking = Booking(
        booking_reference = ref,
        booking_status    = "pending",
        booking_date      = date.today(),
        total_amount      = total,
        number_of_guests  = payload.passengers,
        # This endpoint doesn't require login (guest checkout is intentional —
        # SeShat AI never gates booking on having an account), but when the
        # person filling it out DOES happen to have a session, the booking
        # should still be linked to it — otherwise nothing tied to their
        # account (traveler push notifications, "My Bookings" by account
        # rather than by email, etc.) can ever pick this booking up. A truly
        # anonymous visitor still books fine; user_id just stays NULL for them.
        user_id           = traveler.id if traveler else None,
        cruise_id         = cruise.id,
        duration_text     = cruise.Duration,
        cruise_name       = cruise.cruiseName,
        cabin_type        = payload.cabin_name,
        cabin_price       = cabin_price,
        # The cruise's sailing on sale (the traveler doesn't pick a date)
        departure_date    = sailing[0].isoformat(),
        return_date       = sailing[1].isoformat(),
        traveler_name     = t_name,
        traveler_name_ar  = translate_name_to_arabic(t_name) if t_name else None,
        traveler_age      = primary.age if primary else None,
        traveler_passport = t_passport,
        traveler_email    = payload.email,
        traveler_contact  = payload.phone,
        payment_method    = payload.payment_method,
        special_requests  = translate_to_english(payload.special_requests) if payload.special_requests else None,
        locale            = payload.locale,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    # One TravelerDetails row per passenger — same table/shape the SeShat AI
    # flow's multi-traveler bookings use, so the e-ticket, confirmation email
    # and admin booking views all pick these up automatically. Every passenger
    # carries the same field set; only the primary's (index 0) email/phone
    # additionally get mirrored onto the booking's own traveler_email/contact
    # columns above (that's what confirmation email / payment use).
    if payload.travelers:
        from app.models.traveler_details import TravelerDetails
        from app.api.booking_api import _normalize_gender
        for i, _t in enumerate(payload.travelers):
            full_name = f"{_t.first_name} {_t.last_name or ''}".strip()
            db.add(TravelerDetails(
                booking_id     = booking.id,
                full_name      = translate_name_to_english(full_name) or full_name,
                age            = _t.age,
                gender         = _normalize_gender(_t.gender),
                passport_id_no = translate_to_english(_t.passport_id_no or "") or _t.passport_id_no,
                contact_number = _t.phone or None,
                email_id       = (_t.email or "").lower().strip() or None,
                passenger_type = "Adult",
                is_primary     = 1 if i == 0 else 0,
            ))
        db.commit()

    # Reserve one cabin per passenger (the ones picked on the seat map). If a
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

    # No confirmation email here — this booking is only "pending" until the
    # traveler actually completes payment (Stripe or wallet). Sending it now
    # would confirm a booking nobody has paid for yet. The Stripe webhook/verify
    # step and wallet_service.pay_booking() already send this exact email the
    # moment booking_status actually flips to "confirmed".

    return {
        "booking_reference": ref,
        "status":            "pending",
        "cruise_name":       cruise.cruiseName,
        "total_amount":      total,
        "passengers":        payload.passengers,
        "travel_date":       sailing[0].isoformat(),
        "return_date":       sailing[1].isoformat(),
        "cruise_id":         cruise.id,
        "cabin_type":        payload.cabin_name,
        "cabin_price":       cabin_price,
        "destination":       cruise.Destination or "",
        "duration":          cruise.Duration or "",
        "cabin_codes":       cabin_codes,
    }
