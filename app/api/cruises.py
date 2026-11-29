from app.models.user import User
from app.schemas.cruise import CruiseAvailabilityUpdate, SetStatus, set_date
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import Optional
from datetime import date

from app.core.dependencies import get_current_user, get_db, get_optional_traveler
from app.services.cruise_service import CruiseService

router = APIRouter()

@router.get("/public")
def get_public_cruises(
    destination: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    max_price: Optional[float] = Query(None),
    db: Session = Depends(get_db),
    traveler: Optional[User] = Depends(get_optional_traveler),
):
    """Get all active cruises for public viewing"""
    service = CruiseService(db)
    results = service.get_public_cruises(destination, start_date, max_price)

    # Push notification rule 6 targeting: only counts as "search interest" when
    # a destination filter is actually applied — an unfiltered "show me
    # everything" listing isn't a signal that the traveler wants each of
    # possibly dozens of cruises, which would defeat the "only travelers who
    # actually searched" requirement.
    if traveler and destination:
        try:
            from app.services.push_service import log_cruise_search
            for row in results:
                log_cruise_search(db, traveler.id, row.get("id"), source="search")
        except Exception:
            pass

    return results

@router.get("/public/{cruise_id}")
def get_public_cruise(
    cruise_id: int,
    db: Session = Depends(get_db),
    traveler: Optional[User] = Depends(get_optional_traveler),
):
    """Get public cruise details"""
    service = CruiseService(db)
    result = service.get_public_cruise(cruise_id)

    # Push notification rule 6 targeting — opening a specific cruise's detail
    # page is the clearest "interested in this one" signal there is.
    if traveler:
        try:
            from app.services.push_service import log_cruise_search
            log_cruise_search(db, traveler.id, cruise_id, source="search")
        except Exception:
            pass

    return result

@router.get("/featured")
def get_featured_cruises(
    limit: int = Query(10, ge=1, le=20),
    db: Session = Depends(get_db)
):
    """Get featured cruises"""
    service = CruiseService(db)
    return service.get_featured_cruises(limit)


@router.get("/home-stats")
def get_home_stats(db: Session = Depends(get_db)):
    """Public landing-page counters: active cruises + customers who completed a booking"""
    service = CruiseService(db)
    return service.get_home_stats()


@router.get("/most-booked")
def get_most_booked_cruises(
    limit: int = Query(4, ge=1, le=12),
    db: Session = Depends(get_db)
):
    """Public: cruises ranked by completed (confirmed) bookings, with image + price"""
    service = CruiseService(db)
    return service.get_most_booked_cruises(limit)


def _require_admin_or_partner(current_user) -> None:
    from fastapi import HTTPException

    role = str(getattr(current_user.role, "value", current_user.role) or "").lower()
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Admin or partner access required")


@router.get("/form-options")
def get_cruise_form_options(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    """Dropdown data for the Add/Edit Cruise form (admin + partner): deck types,
    the amenities checklist, cabin view/location types, and the starting points
    and ports already used on other cruises (type-ahead suggestions)."""
    from app.models.cruise import Cruise
    from app.services.cruise_form_service import VIEW_LABELS, amenity_options, deck_options, view_location_options
    from app.utils.ports import parse_ports

    _require_admin_or_partner(current_user)

    starting_points, ports, cabin_types = {}, {}, {}
    rows = db.query(Cruise.starting_point, Cruise.cruisePort).filter(Cruise.is_deleted == False).all()  # noqa: E712
    for starting_point, cruise_port in rows:
        if starting_point and starting_point.strip():
            starting_points.setdefault(starting_point.strip().lower(), starting_point.strip())
        for port in parse_ports(cruise_port):
            ports.setdefault(port.lower(), port)

    from app.models.cabin import Cabin
    for (name,) in db.query(Cabin.cabin_type).filter(Cabin.cabin_type.isnot(None)).distinct():
        if name and name.strip():
            cabin_types.setdefault(name.strip().lower(), name.strip())

    return {
        "decks": deck_options(db),
        "amenities": amenity_options(db),
        "view_types": [{"value": key, "label": label} for key, label in VIEW_LABELS.items()],
        "view_locations": view_location_options(db),
        # Ports double as starting-point suggestions — most cruises leave from one
        "starting_points": sorted({**ports, **starting_points}.values(), key=str.lower),
        "ports": sorted(ports.values(), key=str.lower),
        "cabin_types": sorted(cabin_types.values(), key=str.lower),
    }


@router.get("/form-options/check-port")
def check_cruise_port_location(
    port: str = Query(..., max_length=150),
    location: str = Query(..., max_length=150),
    role: str = Query("departure", pattern="^(departure|destination)$"),
    label: Optional[str] = Query(None, max_length=60),
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Live check for the Add/Edit Cruise form: is the departure port in the
    starting point / the destination port in the destination?
    status: ok | far | port_not_found | location_not_found | unavailable | skipped"""
    from app.services.port_route_service import check_port_location, port_location_message

    _require_admin_or_partner(current_user)
    result = check_port_location(db, port, location)
    return {
        **result,
        "message": port_location_message(db, port, location, role, label or "") if result["status"] not in ("ok", "unavailable", "skipped") else "",
    }


@router.get("/form-options/check-city")
def check_cruise_city_port(
    city: str = Query(..., max_length=150),
    role: str = Query("departure", pattern="^(departure|destination)$"),
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Live check for the Add/Edit Cruise form: does the starting point /
    destination have a port? status: ok | no_port | not_found | unavailable | skipped"""
    from app.services.port_route_service import city_port_message, city_port_status

    _require_admin_or_partner(current_user)
    result = city_port_status(db, city)
    return {**result, "message": city_port_message(db, city, role) if result["status"] in ("no_port", "not_found") else ""}


class _AmenityIn(BaseModel):
    name: str = Field(..., max_length=80)


@router.get("/name-check")
def check_cruise_name_available(
    name: str,
    exclude_id: Optional[int] = None,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add/Edit Cruise form: is this cruise name free? exclude_id: the cruise
    being edited (it doesn't count against itself, but another cruise with
    the same name does)."""
    from app.services.cruise_form_service import cruise_name_taken, duplicate_name_message

    _require_admin_or_partner(current_user)
    taken = cruise_name_taken(db, name, exclude_cruise_id=exclude_id)
    return {"available": not taken, "message": duplicate_name_message(name) if taken else ""}


@router.post("/form-options/amenities", status_code=201)
def add_cruise_form_amenity(
    body: _AmenityIn,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Store an amenity typed into the Add/Edit Cruise form in the catalog, so
    it appears as a checkbox for every admin and partner from now on."""
    from app.services.cruise_form_service import add_amenity, amenity_options

    _require_admin_or_partner(current_user)
    amenity, created = add_amenity(db, body.name)
    return {"name": amenity.name, "created": created, "amenities": amenity_options(db)}


@router.post("/{cruise_id}/status_mark")
def create_status(cruise_id: int, status: SetStatus, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    service = CruiseService(db)
    return service.set_status(cruise_id, status, current_user)


@router.patch("/{cruise_id}/sailing_availability_dates")
def update_dates(cruise_id: int, date: set_date, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    service = CruiseService(db)
    return service.update_date(cruise_id, date, current_user)


@router.patch("/{cruise_id}/availability")
def update_cruise_availability(
    cruise_id: int,
    data: CruiseAvailabilityUpdate,
    db: Session = Depends(get_db)
):
    service = CruiseService(db)
    return service.update_cruise_availability(cruise_id, data)


@router.delete("/{cruise_id}")
def soft_delete_cruise(
    cruise_id: int,
    db: Session = Depends(get_db)
):
    service = CruiseService(db)
    return service.soft_delete_cruise(cruise_id)