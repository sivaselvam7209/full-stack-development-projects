"""
Partner → submit cruise add/edit/delete requests
Admin   → list requests, accept, reject
"""
import json
import os
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Form, File, UploadFile, HTTPException
from pydantic import BaseModel as _PydanticBase
from sqlalchemy.orm import Session

from app.core.dependencies import get_db, get_current_user, require_admin, ensure_partner_write_access
from app.models.cruise_change_request import CruiseChangeRequest
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.cruise_image import CruiseImage
from app.utils.arabic_translator import translate_cruise_to_arabic, translate_ports_to_arabic
from app.utils.ports import ports_to_json
from app.services.child_fares import (
    apply_child_fares, child_fare_fields, fares_from_request, parse_child_fares, request_fields,
)
from app.services.cruise_form_service import (
    CommissionDetails, apply_route, cabins_for_form, check_commission, check_cruise_images, check_cruise_name,
    check_route_locations, itinerary_for_display, itinerary_for_form, itinerary_ports, load_itinerary,
    normalize_cabins, normalize_itinerary, sync_cabins,
)
from app.services.cruise_schedule import (
    all_sailings, check_booking_close, check_next_close_days, check_next_sailings, check_sailing_dates, date_fields,
    next_sailings_json, sailings_out,
)


def _decode_request_data(raw) -> dict:
    """A stored request's cruise_data, with its itinerary in the current
    port-by-port shape (requests made before it stored itinerary legs)."""
    try:
        data = json.loads(raw) if raw else {}
    except Exception:
        return {}
    if not isinstance(data, dict):
        return {}
    if "itinerary" in data:
        data["itinerary"] = itinerary_for_display(data.get("itinerary"))
    return data

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

partner_router = APIRouter()   # registered at /partner prefix
admin_router   = APIRouter()   # registered at /admin   prefix
router = partner_router        # legacy alias (not used after refactor)


# ── helpers ────────────────────────────────────────────────────────────────

def _require_partner(user):
    role = getattr(getattr(user, "role", None), "value", getattr(user, "role", None))
    if str(role).lower() != "partner":
        raise HTTPException(status_code=403, detail="Partner access required")


def _cruise_current_data(cruise) -> dict:
    """Snapshot of a Cruise row's editable fields for frontend diff comparison."""
    if not cruise:
        return {}
    try:
        port_raw = cruise.cruisePort or ""
        return {
            "cruiseName":  cruise.cruiseName  or "",
            "cruiseLine":  cruise.cruiseLine  or "",
            "Destination": cruise.Destination or "",
            "Duration":    str(cruise.Duration) if cruise.Duration else "",
            "shipName":    cruise.shipName    or "",
            "Status":      str(cruise.Status.value) if hasattr(cruise.Status, "value") else str(cruise.Status or ""),
            "Description": cruise.Description or "",
            "base_price":  str(cruise.base_price) if cruise.base_price is not None else None,
            "cruisePort":  port_raw,
            "starting_point": cruise.starting_point or "",
            "itinerary":   itinerary_for_form(cruise),
            "cabins":      _current_cabins(cruise),
            **date_fields(cruise),
            **child_fare_fields(cruise),
        }
    except Exception:
        return {}


def _current_cabins(cruise) -> list:
    from sqlalchemy.orm import object_session
    session = object_session(cruise)
    return cabins_for_form(session, cruise) if session is not None else []


def _form_payload(cruiseName, cruisePort, cruiseLine, shipName, starting_point, itinerary, cabins) -> dict:
    """Validate + normalize the parts of the Add/Edit Cruise form that both the
    add and the edit request share. Ports come from the itinerary blocks; cruise
    line and ship name are no longer asked for and default to the cruise name."""
    legs = normalize_itinerary(itinerary, require_programs=True)
    cabin_list = normalize_cabins(cabins, require_choices=True)

    ports = []
    if cruisePort:
        try:
            parsed = json.loads(cruisePort)
            ports = parsed if isinstance(parsed, list) else [cruisePort]
        except Exception:
            ports = [part.strip() for part in cruisePort.split(",") if part.strip()]
    if legs:
        ports = itinerary_ports(legs) or ports
    if not ports:
        raise HTTPException(status_code=400, detail="Add at least one port to the cruise itinerary.")

    return {
        "cruisePort": ports_to_json(ports),
        "cruiseLine": (cruiseLine or "").strip(),
        "shipName": (shipName or "").strip(),
        "starting_point": (starting_point or "").strip(),
        "itinerary": legs,       # None = not sent
        "cabins": cabin_list,    # None = not sent
    }


def _save_images(images) -> list[str]:
    """Store the files in uploads/cruise_images/ (disk or S3), return their /api/uploads/cruise_images/<file> paths."""
    from app.services import storage
    urls = []
    files = [img for img in images if img and img.filename]
    check_cruise_images(files)   # type, at most 10 MB — all checked before any is saved
    for img in files:
        unique = f"{uuid.uuid4()}_{img.filename}"
        urls.append(storage.save_cruise_image(unique, img.file.read(), img.content_type))
    return urls


def _pending_edits(db: Session, cruise_ids, partner_id: int) -> list:
    """Edit requests still waiting for the admin on these cruises, newest first."""
    ids = list(cruise_ids)
    if not ids:
        return []
    return (
        db.query(CruiseChangeRequest)
        .filter(
            CruiseChangeRequest.cruise_id.in_(ids),
            CruiseChangeRequest.partner_user_id == partner_id,
            CruiseChangeRequest.request_type == "edit",
            CruiseChangeRequest.status == "pending",
        )
        .order_by(CruiseChangeRequest.created_at.desc(), CruiseChangeRequest.id.desc())
        .all()
    )


def pending_edits_by_cruise(db: Session, cruise_ids, partner_id: int, with_data: bool = False) -> dict:
    """{cruise id: the edit request waiting for the admin} for the partner's
    cruise list / edit form (with_data: what the request asks for)."""
    out = {}
    for req in _pending_edits(db, cruise_ids, partner_id):
        if req.cruise_id in out:
            continue
        out[req.cruise_id] = {
            "id": req.id,
            "created_at": req.created_at.isoformat() if req.created_at else None,
            **({"cruise_data": _decode_request_data(req.cruise_data)} if with_data else {}),
        }
    return out


def _split_urls(raw) -> list:
    return [u.strip() for u in str(raw or "").split(",") if u.strip()]


def _carry_image_changes(previous: dict, data: dict) -> dict:
    """A new edit request replacing a waiting one keeps that one's photo
    changes: the photos it uploaded (unless removed now) and the cruise photos
    it removed."""
    before_uploads = list(previous.get("image_urls") or [])
    removed_now = _split_urls(data.get("remove_image_urls"))
    uploads = [u for u in before_uploads if u not in removed_now] + list(data.get("image_urls") or [])
    removed = _split_urls(previous.get("remove_image_urls")) + [u for u in removed_now if u not in before_uploads]
    return {**data, "image_urls": uploads, "remove_image_urls": ",".join(dict.fromkeys(removed))}


# ── PARTNER: list own requests ───────────────────────────────────────────

@partner_router.get("/cruise-requests")
def partner_list_own_requests(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    requests = (
        db.query(CruiseChangeRequest)
        .filter(CruiseChangeRequest.partner_user_id == current_user.id)
        .order_by(CruiseChangeRequest.created_at.desc())
        .all()
    )
    result = []
    for r in requests:
        data = _decode_request_data(r.cruise_data)
        # For edit requests include the current saved values so the UI can highlight diffs
        current = _cruise_current_data(r.cruise) if r.request_type == "edit" else {}
        result.append({
            "id": r.id,
            "request_type": r.request_type,
            "status": r.status,
            "cruise_id": r.cruise_id,
            "cruise_name": data.get("cruiseName") or (r.cruise.cruiseName if r.cruise else ""),
            "cruise_data": data,
            "current_cruise_data": current,
            "reject_reason": r.reject_reason,
            "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })
    return result


# ── PARTNER: submit a cruise ADD request ──────────────────────────────────

@partner_router.post("/cruise-requests/add")
def partner_request_add_cruise(
    cruiseName:  str = Form(...),
    cruisePort:  Optional[str] = Form(None),   # JSON array string (derived from the itinerary when omitted)
    cruiseLine:  Optional[str] = Form(None),
    Destination: str = Form(...),
    Duration:    str = Form(...),
    shipName:    Optional[str] = Form(None),
    Status:      str = Form("active"),
    Description: str = Form(""),
    base_price:  Optional[str] = Form(None),
    starting_point: Optional[str] = Form(None),
    itinerary:   Optional[str] = Form(None),   # JSON array of {port, description, programs[]}
    cabins:      Optional[str] = Form(None),   # JSON array of cabin types
    sailing_start_date: Optional[str] = Form(None),   # YYYY-MM-DD
    sailing_end_date:   Optional[str] = Form(None),   # YYYY-MM-DD
    next_sailings:      Optional[str] = Form(None),   # JSON [{"start", "end"}] in order
    booking_close_days: Optional[str] = Form(None),   # booking closes N days before each sailing
    child_fares:        Optional[str] = Form(None),   # JSON {"free", "offer_age", "offer_type", "offer_value"}
    images: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    ensure_partner_write_access(current_user, db)
    form = _form_payload(cruiseName, cruisePort, cruiseLine, shipName, starting_point, itinerary, cabins)
    add_child_fares = parse_child_fares(child_fares) or parse_child_fares("{}")
    check_cruise_name(db, cruiseName)   # no two cruises share a name
    sail_start, sail_end = check_sailing_dates(sailing_start_date, sailing_end_date, Duration)
    next_list = check_next_sailings(next_sailings, (sail_start, sail_end), Duration)
    close_days = check_booking_close(booking_close_days, [(sail_start, sail_end)])
    next_close = check_next_close_days(next_sailings, next_list, default=close_days)
    # Port 1 must be in the starting point, the last port in the destination
    check_route_locations(db, form["starting_point"], Destination, form["itinerary"])
    image_urls = _save_images(images)
    cruise_data = {
        "cruiseName": cruiseName,
        "cruisePort": form["cruisePort"],
        "cruiseLine": form["cruiseLine"] or cruiseName,
        "Destination": Destination,
        "Duration": Duration,
        "shipName": form["shipName"] or cruiseName,
        "Status": Status,
        "Description": Description,
        "base_price": base_price,
        "image_urls": image_urls,
        "starting_point": form["starting_point"],
        "itinerary": form["itinerary"] or [],
        "cabins": form["cabins"] or [],
        "sailing_start_date": sail_start.isoformat(),
        "sailing_end_date": sail_end.isoformat(),
        "next_sailings": sailings_out(next_list, next_close),
        "booking_close_days": close_days,
        **request_fields(add_child_fares),
    }
    req = CruiseChangeRequest(
        partner_user_id=current_user.id,
        cruise_id=None,
        request_type="add",
        status="pending",
        cruise_data=json.dumps(cruise_data),
    )
    db.add(req)
    db.commit()
    db.refresh(req)

    # Notify admin
    try:
        from app.services.notification_service import NotificationService
        NotificationService(db).create(
            type="cruise_request_submitted",
            title="New Cruise Request",
            message=f"{current_user.full_name} requested to add cruise '{cruiseName}'",
            reference=str(req.id),
            section="cruise_requests",
            partner_id=None,  # admin notification
        )
    except Exception:
        pass

    return {"id": req.id, "status": "pending"}


# ── PARTNER: submit a cruise EDIT request ─────────────────────────────────

@partner_router.post("/cruise-requests/edit/{cruise_id}")
def partner_request_edit_cruise(
    cruise_id:   int,
    cruiseName:  str = Form(...),
    cruisePort:  Optional[str] = Form(None),
    cruiseLine:  Optional[str] = Form(None),
    Destination: str = Form(...),
    Duration:    str = Form(...),
    shipName:    Optional[str] = Form(None),
    Status:      str = Form("active"),
    Description: str = Form(""),
    base_price:  Optional[str] = Form(None),
    starting_point: Optional[str] = Form(None),
    itinerary:   Optional[str] = Form(None),
    cabins:      Optional[str] = Form(None),
    sailing_start_date: Optional[str] = Form(None),
    sailing_end_date:   Optional[str] = Form(None),
    next_sailings:      Optional[str] = Form(None),
    booking_close_days: Optional[str] = Form(None),   # not sent = unchanged
    child_fares:        Optional[str] = Form(None),   # JSON {"free", "offer_age", ...}; not sent = unchanged
    remove_image_urls: Optional[str] = Form(None),
    images: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    ensure_partner_write_access(current_user, db)
    cruise = db.query(Cruise).filter(
        Cruise.id == cruise_id,
        Cruise.partner_id == current_user.id,
        Cruise.is_deleted == False,
    ).first()
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")

    form = _form_payload(
        cruiseName, cruisePort or cruise.cruisePort, cruiseLine, shipName, starting_point, itinerary, cabins,
    )
    check_cruise_name(db, cruiseName, exclude_cruise_id=cruise_id)
    new_child_fares = parse_child_fares(child_fares)
    sail_dates = None
    if sailing_start_date is not None or sailing_end_date is not None:
        sail_dates = check_sailing_dates(
            sailing_start_date, sailing_end_date, Duration, current_start=cruise.sailing_start_date,
        )
    check_route_locations(
        db,
        form["starting_point"] if starting_point is not None else cruise.starting_point,
        Destination,
        form["itinerary"] if form["itinerary"] is not None else load_itinerary(cruise),
    )
    image_urls = _save_images(images)
    cruise_data = {
        "cruiseName": cruiseName,
        "cruisePort": form["cruisePort"],
        # The form no longer edits these — keep what the cruise already has
        "cruiseLine": form["cruiseLine"] or cruise.cruiseLine,
        "Destination": Destination,
        "Duration": Duration,
        "shipName": form["shipName"] or cruise.shipName,
        "Status": Status,
        "Description": Description,
        "base_price": base_price,
        "image_urls": image_urls,
        "remove_image_urls": remove_image_urls or "",
    }
    # Only carry the form sections the partner actually sent, so approving an
    # edit never wipes cabins/itinerary it didn't touch.
    if starting_point is not None:
        cruise_data["starting_point"] = form["starting_point"]
    if form["itinerary"] is not None:
        cruise_data["itinerary"] = form["itinerary"]
    if form["cabins"] is not None:
        cruise_data["cabins"] = form["cabins"]
    if new_child_fares is not None:
        cruise_data.update(request_fields(new_child_fares))
    if sail_dates:
        cruise_data["sailing_start_date"] = sail_dates[0].isoformat()
        cruise_data["sailing_end_date"] = sail_dates[1].isoformat()
    # Booking close, each sailing its own (one saved before may have closed)
    first = sail_dates or (cruise.sailing_start_date, cruise.sailing_end_date)
    first_close = None
    if booking_close_days is not None or sail_dates:
        first_close = check_booking_close(booking_close_days, [first] if first[0] else [],
                                          kept=all_sailings(cruise), current=cruise.booking_close_days)
        if first_close is not None:
            cruise_data["booking_close_days"] = first_close
    if next_sailings is not None:
        nexts = check_next_sailings(next_sailings, first, Duration, kept=all_sailings(cruise))
        cruise_data["next_sailings"] = sailings_out(nexts, check_next_close_days(
            next_sailings, nexts, kept=all_sailings(cruise), default=first_close or cruise.booking_close_days,
        ))
    # One edit request per cruise waits for the admin: a new one replaces it
    # (approving the older one after the newer would undo the newer changes)
    waiting = _pending_edits(db, [cruise_id], current_user.id)
    now = datetime.now(timezone.utc)
    if waiting:
        req = waiting[0]
        cruise_data = _carry_image_changes(_decode_request_data(req.cruise_data), cruise_data)
        req.cruise_data = json.dumps(cruise_data)
        req.created_at = now   # sent again
        for older in waiting[1:]:
            older.status = "rejected"
            older.reject_reason = "Replaced by a newer edit request."
            older.reviewed_at = now
    else:
        req = CruiseChangeRequest(
            partner_user_id=current_user.id,
            cruise_id=cruise_id,
            request_type="edit",
            status="pending",
            cruise_data=json.dumps(cruise_data),
        )
        db.add(req)
    db.commit()
    db.refresh(req)

    try:
        from app.services.notification_service import NotificationService
        NotificationService(db).create(
            type="cruise_request_submitted",
            title="Cruise Edit Request",
            message=(
                f"{current_user.full_name} updated the edit request for cruise '{cruise.cruiseName}'"
                if waiting else
                f"{current_user.full_name} requested to edit cruise '{cruise.cruiseName}'"
            ),
            reference=str(req.id),
            section="cruise_requests",
            partner_id=None,
        )
    except Exception:
        pass

    return {"id": req.id, "status": "pending"}


# ── PARTNER: submit a cruise DELETE request ───────────────────────────────

@partner_router.post("/cruise-requests/delete/{cruise_id}")
def partner_request_delete_cruise(
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    ensure_partner_write_access(current_user, db)
    cruise = db.query(Cruise).filter(
        Cruise.id == cruise_id,
        Cruise.partner_id == current_user.id,
        Cruise.is_deleted == False,
    ).first()
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")

    req = CruiseChangeRequest(
        partner_user_id=current_user.id,
        cruise_id=cruise_id,
        request_type="delete",
        status="pending",
        cruise_data=json.dumps({"cruiseName": cruise.cruiseName}),
    )
    db.add(req)
    db.commit()
    db.refresh(req)

    try:
        from app.services.notification_service import NotificationService
        NotificationService(db).create(
            type="cruise_request_submitted",
            title="Cruise Delete Request",
            message=f"{current_user.full_name} requested to delete cruise '{cruise.cruiseName}'",
            reference=str(req.id),
            section="cruise_requests",
            partner_id=None,
        )
    except Exception:
        pass

    return {"id": req.id, "status": "pending"}


# ── ADMIN: list all cruise change requests ───────────────────────────────

@admin_router.get("/cruise-change-requests")
def admin_list_cruise_requests(
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    requests = (
        db.query(CruiseChangeRequest)
        .order_by(CruiseChangeRequest.created_at.desc())
        .all()
    )
    result = []
    for r in requests:
        data = _decode_request_data(r.cruise_data)
        result.append({
            "id": r.id,
            "request_type": r.request_type,
            "status": r.status,
            "partner_name": r.partner.full_name if r.partner else "",
            "partner_email": r.partner.email if r.partner else "",
            "cruise_id": r.cruise_id,
            "cruise_name": (
                data.get("cruiseName")
                or (r.cruise.cruiseName if r.cruise else "")
            ),
            "cruise_data": data,
            "current_cruise_data": _cruise_current_data(r.cruise) if r.request_type == "edit" else {},
            "reject_reason": r.reject_reason,
            "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })
    return result


# ── ADMIN: accept a request ───────────────────────────────────────────────

def _requested_next(data: dict, first, kept=(), close_default=None):
    """The request's next sailings with their booking close, checked again at
    approval time (stored form)."""
    try:
        nexts = check_next_sailings(data.get("next_sailings"), first, data.get("Duration"), kept=kept)
        return next_sailings_json(nexts, check_next_close_days(
            data.get("next_sailings"), nexts, kept=kept, default=close_default,
        ))
    except HTTPException as exc:
        raise HTTPException(
            status_code=400,
            detail=f"{exc.detail} Reject this request so the partner can send new sailing dates.",
        )


def _requested_close(data: dict, sailings, kept=(), current=None):
    """The request's booking close, checked again at approval time (its
    sailings may have come closer since); None keeps the cruise's own."""
    try:
        return check_booking_close(data.get("booking_close_days"), sailings, kept=kept, current=current)
    except HTTPException as exc:
        raise HTTPException(
            status_code=400,
            detail=f"{exc.detail} Reject this request so the partner can send a new booking close.",
        )


def _requested_dates(data: dict, current_start=None):
    """The request's sailing dates, checked again at approval time."""
    try:
        return check_sailing_dates(
            data.get("sailing_start_date"), data.get("sailing_end_date"), data.get("Duration"),
            current_start=current_start,
        )
    except HTTPException as exc:
        raise HTTPException(
            status_code=400,
            detail=f"{exc.detail} Reject this request so the partner can send new sailing dates.",
        )


# Commission the admin must enter, in the same step as approving an 'add cruise' request
_CommissionDetails = CommissionDetails


class AcceptWithCommissionBody(_PydanticBase):
    commission: Optional[_CommissionDetails] = None


@admin_router.put("/cruise-change-requests/{request_id}/accept")
def admin_accept_cruise_request(
    request_id: int,
    body: Optional[AcceptWithCommissionBody] = None,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    req = db.query(CruiseChangeRequest).filter(CruiseChangeRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail="Request already reviewed")

    data = {}
    if req.cruise_data:
        try:
            data = json.loads(req.cruise_data)
        except Exception:
            pass

    cruise_name = data.get("cruiseName", "")

    # A commission must be set before an "add" request can be approved — the cruise
    # only becomes visible in listings once this is provided (no separate step later).
    commission = (body.commission if body else None) or _CommissionDetails()
    if req.request_type == "add":
        check_commission(commission, "approve this cruise")

    cruise = None
    price_before = None  # (base price, traveler price) before an approved edit
    listing_before = (None, None)  # (destination, card price) before it — cheaper-cruise alert
    if req.request_type == "add":
        try:
            status_enum = CruiseStatusEnum(data.get("Status", "active").lower())
        except Exception:
            status_enum = CruiseStatusEnum.ACTIVE

        cruise = Cruise(
            cruiseName=data.get("cruiseName", ""),
            cruisePort=data.get("cruisePort", ""),
            cruiseLine=data.get("cruiseLine") or data.get("cruiseName", ""),
            Destination=data.get("Destination", ""),
            Duration=data.get("Duration", ""),
            shipName=data.get("shipName") or data.get("cruiseName", ""),
            Status=status_enum,
            Description=data.get("Description", ""),
            base_price=float(data["base_price"]) if data.get("base_price") else None,
            partner_id=req.partner_user_id,
        )
        apply_child_fares(cruise, fares_from_request(data))
        if data.get("sailing_start_date"):
            # Re-checked now: the start date may have passed since the request
            cruise.sailing_start_date, cruise.sailing_end_date = _requested_dates(data)
            cruise.booking_close_days = _requested_close(data, [(cruise.sailing_start_date, cruise.sailing_end_date)])
            cruise.next_sailings = _requested_next(data, (cruise.sailing_start_date, cruise.sailing_end_date),
                                                   close_default=cruise.booking_close_days)
        db.add(cruise)
        db.flush()
        # Starting point, itinerary and cabin types (+ seat inventory) from the form
        apply_route(cruise, data.get("starting_point"), data.get("itinerary"))
        sync_cabins(db, cruise, normalize_cabins(data.get("cabins")), "partner", req.partner_user_id)

        for i, url in enumerate(data.get("image_urls", [])):
            db.add(CruiseImage(cruise_id=cruise.id, image_url=url, is_primary=(i == 0)))

        try:
            ar = translate_cruise_to_arabic(
                cruise.cruiseName, cruise.cruiseLine, cruise.Destination, cruise.cruisePort,
                cruise.Description, cruise.shipName
            )
            cruise.cruiseName_ar  = ar["cruise_name_ar"]
            cruise.cruiseLine_ar  = ar["cruise_line_ar"]
            cruise.Destination_ar = ar["destination_ar"]
            cruise.cruisePort_ar  = ar["port_ar"]
            cruise.Description_ar = ar["description_ar"]
            cruise.shipName_ar    = ar["ship_name_ar"]
            cruise.cruisePortNames_ar = translate_ports_to_arabic(cruise.cruisePort or "")
        except Exception:
            pass

    elif req.request_type == "edit" and req.cruise_id:
        cruise = db.query(Cruise).filter(Cruise.id == req.cruise_id).first()
        if cruise:
            from app.services.cruise_pricing import traveler_price
            from app.services.cruise_alternative_alerts import listing_snapshot
            price_before = (cruise.base_price, traveler_price(cruise)["price"])
            listing_before = listing_snapshot(cruise)
            if data.get("cruiseName"): cruise.cruiseName = data["cruiseName"]
            if data.get("cruisePort"): cruise.cruisePort = data["cruisePort"]
            if data.get("cruiseLine"): cruise.cruiseLine = data["cruiseLine"]
            if data.get("Destination"): cruise.Destination = data["Destination"]
            if data.get("Duration"): cruise.Duration = data["Duration"]
            if data.get("shipName"): cruise.shipName = data["shipName"]
            if data.get("Status"):
                try:
                    cruise.Status = CruiseStatusEnum(data["Status"].lower())
                except Exception:
                    pass
            if data.get("Description") is not None: cruise.Description = data["Description"]
            if data.get("base_price"): cruise.base_price = float(data["base_price"])
            apply_child_fares(cruise, fares_from_request(data))   # None: the edit didn't send them
            kept_sailings = all_sailings(cruise)
            if data.get("sailing_start_date"):
                cruise.sailing_start_date, cruise.sailing_end_date = _requested_dates(
                    data, current_start=cruise.sailing_start_date,
                )
            if "booking_close_days" in data or data.get("sailing_start_date"):
                first = (cruise.sailing_start_date, cruise.sailing_end_date)
                close_days = _requested_close(data, [first] if first[0] else [], kept=kept_sailings,
                                              current=cruise.booking_close_days)
                if close_days is not None:
                    cruise.booking_close_days = close_days
            if "next_sailings" in data:
                cruise.next_sailings = _requested_next(
                    data, (cruise.sailing_start_date, cruise.sailing_end_date), kept=kept_sailings,
                    close_default=cruise.booking_close_days,
                )
            apply_route(cruise, data.get("starting_point"), data.get("itinerary"))
            sync_cabins(db, cruise, normalize_cabins(data.get("cabins")), "partner", req.partner_user_id)

            # Handle removed images
            removed = [u.strip() for u in (data.get("remove_image_urls") or "").split(",") if u.strip()]
            for url in removed:
                img = db.query(CruiseImage).filter(CruiseImage.image_url == url, CruiseImage.cruise_id == cruise.id).first()
                if img:
                    db.delete(img)

            # Add new images from the request
            existing_count = db.query(CruiseImage).filter(CruiseImage.cruise_id == cruise.id).count()
            for i, url in enumerate(data.get("image_urls", [])):
                db.add(CruiseImage(cruise_id=cruise.id, image_url=url, is_primary=(existing_count == 0 and i == 0)))

    elif req.request_type == "delete" and req.cruise_id:
        cruise = db.query(Cruise).filter(Cruise.id == req.cruise_id).first()
        if cruise:
            cruise.is_deleted = True
            cruise.deleted_at = datetime.now(timezone.utc)
            # …and out of the Smart Trip Planner, as when the admin deletes a
            # cruise (SeShat's destinations, the Cruise Mapping table)
            from app.services.cruise_service import remove_deleted_cruise_from_stp
            remove_deleted_cruise_from_stp(db, cruise)

    req.status = "accepted"
    req.reviewed_at = datetime.now(timezone.utc)
    db.commit()

    # An approved edit that changed the base price → tell travelers who saved it
    if price_before is not None:
        from app.api.admin_dashboard import _notify_saved_price_change
        db.refresh(cruise)
        _notify_saved_price_change(db, cruise, *price_before)

    # ── Post-accept: mirror what direct admin cruise creation does ──────────
    if req.request_type == "add":
        # 1. Auto-create STP destination + cruise_master entries
        try:
            from app.services.cruise_service import _auto_create_stp_entries
            _auto_create_stp_entries(db, cruise, admin.id)
            db.commit()
        except Exception:
            pass

        # 2. Auto-create discount entry
        try:
            from app.models.discount import Discount as _Discount
            if not db.query(_Discount).filter(_Discount.cruise_id == cruise.id).first():
                _disc_status = "active" if cruise.Status == CruiseStatusEnum.ACTIVE else "inactive"
                db.add(_Discount(cruise_id=cruise.id, discount=0.0, status=_disc_status))
                db.commit()
        except Exception:
            pass

        # 3. Create the commission rule from the admin-entered value above (already
        #    validated as present) — this is what unlocks the cruise's listings.
        try:
            from app.models.commission_rule import CommissionRule as _CR
            from app.models.partner import Partner as _Partner
            if not db.query(_CR).filter(_CR.cruise_id == cruise.id).first():
                _partner_row = (
                    db.query(_Partner).filter(_Partner.user_id == cruise.partner_id).first()
                    if cruise.partner_id else None
                )
                db.add(_CR(
                    partner_id=_partner_row.id if _partner_row else None,
                    rule_type="Per Booking",   # charged on every booking of this cruise
                    cruise_id=cruise.id,
                    commission_type=commission.commission_type,
                    commission_percentage=commission.commission_percentage or 0.0,
                    flat_amount=commission.flat_amount,
                    is_active=commission.is_active,
                    is_configured=True,
                ))
                db.commit()
        except Exception:
            pass

    # A partner's new cruise is live now (Active, commission set) → tell every
    # traveler, like a cruise the admin adds (push, best-effort)
    if cruise is not None and req.request_type == "add" and cruise.Status == CruiseStatusEnum.ACTIVE:
        try:
            from app.services.push_service import notify_new_cruise
            notify_new_cruise(db, cruise)
        except Exception:
            pass

    # The new / edited cruise now costs the same or less than a cruise to its
    # destination that travelers saved → tell them (best-effort)
    if cruise is not None and req.request_type in ("add", "edit"):
        from app.services.cruise_alternative_alerts import notify_cheaper_alternative
        notify_cheaper_alternative(db, cruise, listing_before)
        # Booking reopened by an approved next sailing? Tell its savers
        from app.services.booking_status_alerts import check_after_save
        check_after_save(db, cruise)

    # Notify partner + admin
    try:
        from app.services.notification_service import NotificationService
        _ns = NotificationService(db)
        action_label = {"add": "add", "edit": "edit", "delete": "delete"}.get(req.request_type, req.request_type)
        partner_name = req.partner.full_name if req.partner else "Partner"

        # Partner: their request was accepted
        _ns.create(
            type="cruise_request_accepted",
            title="Cruise Request Accepted",
            message=f"Your request to {action_label} cruise '{cruise_name}' was accepted.",
            reference=str(req.id),
            section="partner_requests",
            partner_id=req.partner_user_id,
        )
        # Admin: confirmation they accepted the request
        _ns.create(
            type="cruise_request_accepted",
            title="Cruise Request Accepted",
            message=f"{partner_name}'s request to {action_label} cruise '{cruise_name}' was accepted.",
            reference=str(req.id),
            section="cruise_requests",
            partner_id=None,
        )
    except Exception:
        pass

    return {
        "status": "accepted",
        "cruise_id": cruise.id if cruise else req.cruise_id,
        "cruise_name": cruise_name,
    }


# ── ADMIN: reject a request ───────────────────────────────────────────────

class _RejectBody(_PydanticBase):
    reason: str


@admin_router.put("/cruise-change-requests/{request_id}/reject")
def admin_reject_cruise_request(
    request_id: int,
    body: _RejectBody,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    req = db.query(CruiseChangeRequest).filter(CruiseChangeRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail="Request already reviewed")

    reason = body.reason.strip()
    if not reason:
        raise HTTPException(status_code=422, detail="Reject reason is required")

    req.status = "rejected"
    req.reject_reason = reason
    req.reviewed_at = datetime.now(timezone.utc)
    db.commit()

    data = {}
    try:
        data = json.loads(req.cruise_data or "{}")
    except Exception:
        pass
    cruise_name = data.get("cruiseName") or (req.cruise.cruiseName if req.cruise else "")

    # Notify partner + admin
    try:
        from app.services.notification_service import NotificationService
        _ns = NotificationService(db)
        action_label = {"add": "add", "edit": "edit", "delete": "delete"}.get(req.request_type, req.request_type)
        partner_name = req.partner.full_name if req.partner else "Partner"

        # Partner: their request was rejected
        _ns.create(
            type="cruise_request_rejected",
            title="Cruise Request Rejected",
            message=f"Your request to {action_label} cruise '{cruise_name}' was rejected.",
            reference=str(req.id),
            section="partner_requests",
            partner_id=req.partner_user_id,
        )
        # Admin: confirmation they rejected the request
        _ns.create(
            type="cruise_request_rejected",
            title="Cruise Request Rejected",
            message=f"{partner_name}'s request to {action_label} cruise '{cruise_name}' was rejected.",
            reference=str(req.id),
            section="cruise_requests",
            partner_id=None,
        )
    except Exception:
        pass

    return {"status": "rejected"}
