# from fastapi import APIRouter, Depends
# from sqlalchemy.orm import Session
# from datetime import date, timedelta

# from app.core.dependencies import get_db
# from app.repositories.booking_repository import BookingRepository
# from app.repositories.cruise_repository import CruiseRepository
# from app.repositories.request_repository import RequestRepository

# router = APIRouter(prefix="/partner", tags=["partner Dashboard"])

# @router.get("/{vendor_id}/notifications")
# def get_vendor_notifications(
#     vendor_id: int,
#     db: Session = Depends(get_db)
# ):
#     """
#     Get alerts and notifications for vendor
#     - Pending request updates
#     - New bookings
#     - System announcements
#     """
#     request_repo = RequestRepository(db)
#     booking_repo = BookingRepository(db)
    
#     # Get pending request updates
#     requests = request_repo.get_vendor_requests(vendor_id)
#     pending_count = len([r for r in requests if r.status == "pending"])
#     approved_count = len([
#     r for r in requests
#     if r.status == "approved" and r.updated_at.date() > date.today() - timedelta(days=7)
# ])
    
#     # Get recent bookings
#     bookings = booking_repo.get_vendor_bookings(vendor_id)
#     new_bookings = len([b for b in bookings if b.created_at.date() > date.today() - timedelta(days=1)])
    
#     return {
#         "notifications": [
#             {
#                 "type": "requests",
#                 "message": f"You have {pending_count} pending requests",
#                 "count": pending_count,
#                 "link": f"/vendor/{vendor_id}/requests"
#             },
#             {
#                 "type": "bookings",
#                 "message": f"You have {new_bookings} new bookings today",
#                 "count": new_bookings,
#                 "link": f"/vendor/{vendor_id}/bookings"
#             },
#             {
#                 "type": "approved",
#                 "message": f"{approved_count} requests approved recently",
#                 "count": approved_count,
#                 "link": f"/vendor/{vendor_id}/requests?status=approved"
#             }
#         ],
#         "total_unread": pending_count + new_bookings + approved_count
#     }

# @router.get("/{vendor_id}/revenue")
# def get_vendor_revenue(
#     vendor_id: int,
#     period: str = "month",  # week, month, year
#     db: Session = Depends(get_db)
# ):
#     """
#     Get revenue chart data for vendor
#     """
#     booking_repo = BookingRepository(db)
    
#     # Calculate date ranges
#     today = date.today()
#     if period == "week":
#         start_date = today - timedelta(days=7)
#         dates = [(today - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7, 0, -1)]
#     elif period == "month":
#         start_date = today - timedelta(days=30)
#         dates = [(today - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(30, 0, -5)]
#     else:  # year
#         start_date = today - timedelta(days=365)
#         dates = [(today - timedelta(days=i)).strftime("%Y-%m") for i in range(365, 0, -30)]
    
#     # Get bookings
#     bookings = booking_repo.get_vendor_bookings(vendor_id)
#     filtered_bookings = [b for b in bookings if b.booking_date >= start_date]
    
#     # Calculate revenue
#     total_revenue = sum(b.total_amount for b in filtered_bookings if b.booking_status == "confirmed")
    
#     return {
#         "period": period,
#         "total_revenue": total_revenue,
#         "currency": "EGP",
#         "chart_data": {
#             "labels": dates,
#             "values": [100, 200, 150, 300, 250, 400, 350]  # Sample data - implement actual aggregation
#         }
#     }

# @router.get("/{vendor_id}/upcoming-sailings")
# def get_upcoming_sailings(
#     vendor_id: int,
#     db: Session = Depends(get_db)
# ):
#     """
#     Get upcoming sailings for vendor's cruises
#     """
#     cruise_repo = CruiseRepository(db)
#     booking_repo = BookingRepository(db)
    
#     cruises = cruise_repo.get_vendor_cruises(vendor_id)
#     upcoming = []
    
#     for cruise in cruises:
#         if cruise.start_date > date.today() and cruise.status == "active":
#             bookings = booking_repo.get_cruise_bookings(cruise.id)
#             booked_guests = sum(b.number_of_guests for b in bookings if b.booking_status == "confirmed")
            
#             upcoming.append({
#                 "cruise_id": cruise.id,
#                 "cruise_name": cruise.name,
#                 "start_date": cruise.start_date,
#                 "destination": cruise.destination,
#                 "booked_guests": booked_guests,
#                 "available_spots": cruise.max_capacity - booked_guests if cruise.max_capacity else None,
#                 "total_revenue": sum(b.total_amount for b in bookings if b.booking_status == "confirmed")
#             })
    
#     return sorted(upcoming, key=lambda x: x["start_date"])
from datetime import datetime, date, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, status, Form, File, UploadFile
from sqlalchemy.orm import Session, joinedload
from typing import List, Optional
import os
import uuid

from app.core.dependencies import get_db, get_current_user, ensure_partner_write_access
from app.models.user import User
from app.models.admin import Admin
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.booking import Booking
from app.models.cruise_image import CruiseImage
from app.models.price_override import PriceOverride
from app.utils.arabic_translator import translate_cruise_to_arabic, translate_ports_to_arabic

router = APIRouter()
UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)
from app.services import storage  # noqa: E402  (uploads go to the disk or the S3 bucket)
 
 
# =========================
# HELPER: Get partner by email with permission check
# =========================
# def get_partner_by_email_and_check_access(
#     email: str,
#     current_user: User,
#     db: Session
# ) -> User:
#     """Return the partner user if access is allowed, else raise 403/404."""
#     partner = db.query(User).filter(User.email == email, User.role == "partner").first()
#     if not partner:
#         raise HTTPException(status_code=404, detail="Partner not found")
 
#     # Admin can access any partner; partner can only access themselves
#     if current_user.role == "admin":
#         return partner
#     elif current_user.role == "partner" and current_user.id == partner.id:
#         return partner
#     else:
#         raise HTTPException(status_code=403, detail="Not authorized to access this partner's data")
 
 
 # i add this
def get_partner_by_email_and_check_access(
    # email: str,
    role:str,
    # current_user: User,
    # current_user: User = Depends(get_current_user),
    db: Session=Depends(get_db)
) -> User:
    
    if User.role=="admins":
        admin=db.query(Admin).filter(Admin.email==email,Admin.role=="admin")
        if not admin:
            raise HTTPException(status_code=404, detail="admin not found")
        return admin
    
    """Return the partner user if access is allowed, else raise 403/404."""
    partner = db.query(User).filter(User.email == email, User.role == "partner").first()
    if not partner:
        raise HTTPException(status_code=404, detail="Partner not found")
 
    # Admin can access any partner; partner can only access themselves
    if current_user.role == "admin":
        return partner
    elif current_user.role == "partner" and current_user.id == partner.id:
        return partner
    else:
        raise HTTPException(status_code=403, detail="Not authorized to access this partner's data")
 
# =========================
# DASHBOARD (by email)
# =========================
@router.get("/{email}/dashboard")
def get_partner_dashboard(
    # email: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    email=current_user.email
    partner = get_partner_by_email_and_check_access(email, current_user, db)
    partner_id = partner.id
 
    active_cruises = db.query(Cruise).filter(
        Cruise.partner_id == partner_id,
        Cruise.Status == CruiseStatusEnum.ACTIVE
    ).count()
 
    upcoming_sailings = 0
    if hasattr(Cruise, "start_date"):
        upcoming_sailings = db.query(Cruise).filter(
            Cruise.partner_id == partner_id,
            Cruise.start_date > datetime.utcnow()
        ).count()
 
    total_bookings = db.query(Booking).join(Cruise).filter(
        Cruise.partner_id == partner_id
    ).count()
 
    total_revenue = 0
 
    return {
        "partner_email": partner.email,
        "active_cruises": active_cruises,
        "upcoming_sailings": upcoming_sailings,
        "total_bookings": total_bookings,
        "total_revenue": total_revenue
    }
 
 
# =========================
# GET ALL CRUISES FOR A PARTNER (by email)
# =========================
@router.get("/{email}/cruises")
def get_all_cruises(
    email: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # partner = get_partner_by_email_and_check_access(email, current_user, db)
 
    cruises = (
        db.query(Cruise)
        .options(joinedload(Cruise.images))
        .filter(Cruise.partner_id == partner.id)
        .all()
    )
 
    return [
        {
            "id": c.id,
            "cruiseName": c.cruiseName,
            "cruisePort": c.cruisePort,
            "cruiseLine": c.cruiseLine,
            "Destination": c.Destination,
            "Duration": c.Duration,
            "shipName": c.shipName,
            "Status": c.Status.value if c.Status else "inactive",
            "Description": c.Description,
            "image": next(
                (img.image_url for img in c.images if img.is_primary),
                c.images[0].image_url if c.images else None
            ),
            "images": [img.image_url for img in c.images],
            "created_at": c.created_at
        }
        for c in cruises
    ]
 
 
# =========================
# CREATE CRUISE (partner creates under their own email – no email param needed)
# =========================
@router.post(
    "/cruises",
    status_code=status.HTTP_201_CREATED,
    openapi_extra={
        "requestBody": {
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "cruiseName": {"type": "string"},
                            "cruisePort": {"type": "string"},
                            "cruiseLine": {"type": "string"},
                            "Destination": {"type": "string"},
                            "Duration": {"type": "string"},
                            "shipName": {"type": "string"},
                            "Status": {"type": "string"},
                            "Description": {"type": "string"},
                            "images": {
                                "type": "array",
                                "items": {"type": "string", "format": "binary"}
                            }
                        },
                        "required": [
                            "cruiseName", "cruisePort", "cruiseLine",
                            "Destination", "Duration", "shipName", "Status", "images"
                        ]
                    }
                }
            }
        }
    }
)
def create_cruise(
    cruiseName: str = Form(...),
    cruisePort: str = Form(...),
    cruiseLine: str = Form(...),
    Destination: str = Form(...),
    Duration: str = Form(...),
    shipName: str = Form(...),
    Status: str = Form(...),
    Description: str = Form(None),
    images: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    
    # if current_user.role
    # Only partners can create cruises (admin could also be allowed, but usually not)
    if current_user.role=="admin":
      try:
        status_enum = CruiseStatusEnum(Status.lower())
        # if current_user.role=="partner":
        #    new_cruise = Cruise(
        #     cruiseName=cruiseName,
        #     cruisePort=cruisePort,
        #     cruiseLine=cruiseLine,
        #     Destination=Destination,
        #     Duration=Duration,
        #     shipName=shipName,
        #     Status=status_enum,
        #     Description=Description,
        #     partner_id=current_user.id
        #   )
        
    
        new_cruise = Cruise(
            cruiseName=cruiseName,
            cruisePort=cruisePort,
            cruiseLine=cruiseLine,
            Destination=Destination,
            Duration=Duration,
            shipName=shipName,
            Status=status_enum,
            Description=Description,
            admin_id=current_user.id
          )
        
        # if current_user.role=="partner":
            
        db.add(new_cruise)
        db.commit()
        db.refresh(new_cruise)

        # Auto-translate to Arabic and persist
        try:
            ar = translate_cruise_to_arabic(cruiseName, cruiseLine, Destination, cruisePort, Description, shipName)
            new_cruise.cruiseName_ar  = ar["cruise_name_ar"]
            new_cruise.cruiseLine_ar  = ar["cruise_line_ar"]
            new_cruise.Destination_ar = ar["destination_ar"]
            new_cruise.cruisePort_ar  = ar["port_ar"]
            new_cruise.Description_ar = ar["description_ar"]
            new_cruise.shipName_ar    = ar["ship_name_ar"]
            new_cruise.cruisePortNames_ar = translate_ports_to_arabic(cruisePort)
            db.commit()
        except Exception:
            pass  # translation is non-blocking

        for i, file in enumerate(images):
            if not file.filename:
                continue
 
            unique_name = f"{uuid.uuid4()}_{file.filename}"
            image_path = storage.save_cruise_image(unique_name, file.file.read(), file.content_type)   # uploads/cruise_images (disk or S3)

            db.add(CruiseImage(
                cruise_id=new_cruise.id,
                image_url=image_path,
                is_primary=(i == 0)
            ))
 
        db.commit()
        return {"message": "Cruise created successfully", "id": new_cruise.id}
 
      except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    else:
        raise HTTPException(status_code=403, detail="Only admin can create cruises")
 
 #last woking files
 
# =========================
# UPDATE CRUISE (by cruise ID, ownership checked via partner email)
# =========================
# @router.put("/{email}/cruises/{cruise_id}")
# def update_cruise(
#     email: str,
#     cruise_id: int,
#     cruiseName: Optional[str] = Form(None),
#     cruisePort: Optional[str] = Form(None),
#     cruiseLine: Optional[str] = Form(None),
#     Destination: Optional[str] = Form(None),
#     Duration: Optional[str] = Form(None),
#     shipName: Optional[str] = Form(None),
#     Status: Optional[str] = Form(None),
#     Description: Optional[str] = Form(None),
#     images: Optional[List[UploadFile]] = File(default=[]),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     partner = get_partner_by_email_and_check_access(email, current_user, db)
 
#     cruise = db.query(Cruise).filter(
#         Cruise.id == cruise_id,
#         Cruise.partner_id == partner.id
#     ).first()
 
#     if not cruise:
#         raise HTTPException(status_code=404, detail="Cruise not found")
 
#     try:
#         if cruiseName:
#             cruise.cruiseName = cruiseName
#         if cruisePort:
#             cruise.cruisePort = cruisePort
#         if cruiseLine:
#             cruise.cruiseLine = cruiseLine
#         if Destination:
#             cruise.Destination = Destination
#         if Duration:
#             cruise.Duration = Duration
#         if shipName:
#             cruise.shipName = shipName
#         if Status:
#             cruise.Status = CruiseStatusEnum(Status.lower())
#         if Description:
#             cruise.Description = Description
 
#         if images:
#             for i, file in enumerate(images):
#                 if not file.filename:
#                     continue
 
#                 unique_name = f"{uuid.uuid4()}_{file.filename}"
#                 file_path = os.path.join(UPLOAD_DIR, unique_name)
 
#                 with open(file_path, "wb") as buffer:
#                     buffer.write(file.file.read())
 
#                 db.add(CruiseImage(
#                     cruise_id=cruise.id,
#                     image_url=f"/api/uploads/{unique_name}",
#                     is_primary=(
#                         i == 0 and not any(img.is_primary for img in cruise.images)
#                     )
#                 ))
 
#         db.commit()
#         db.refresh(cruise)
#         return {"message": "Cruise updated successfully"}
 
#     except Exception as e:
#         db.rollback()
#         raise HTTPException(status_code=400, detail=str(e))

# I add this
@router.put("/{email}/cruises/{cruise_id}")
def update_cruise(
    cruise_id: int,
    cruiseName: Optional[str] = Form(None),
    cruisePort: Optional[str] = Form(None),
    cruiseLine: Optional[str] = Form(None),
    Destination: Optional[str] = Form(None),
    Duration: Optional[str] = Form(None),
    shipName: Optional[str] = Form(None),
    Status: Optional[str] = Form(None),
    Description: Optional[str] = Form(None),
    images: Optional[List[UploadFile]] = File(default=[]),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # partner = get_partner_by_email_and_check_access(current_user, db)
    
    if current_user.role=="admin":
       cruise = db.query(Cruise).filter(
        Cruise.id == cruise_id,
        Cruise.admin_id == current_user.id
    ).first()
 
       if not cruise:
           raise HTTPException(status_code=404, detail="Cruise not found")
    else:
        raise HTTPException(status_code=403, detail="Only admin Only cruises")
 
    try:
        if cruiseName:
            cruise.cruiseName = cruiseName
        if cruisePort:
            cruise.cruisePort = cruisePort
        if cruiseLine:
            cruise.cruiseLine = cruiseLine
        if Destination:
            cruise.Destination = Destination
        if Duration:
            cruise.Duration = Duration
        if shipName:
            cruise.shipName = shipName
        if Status:
            cruise.Status = CruiseStatusEnum(Status.lower())
        if Description:
            cruise.Description = Description
 
        if images:
            for i, file in enumerate(images):
                if not file.filename:
                    continue
 
                unique_name = f"{uuid.uuid4()}_{file.filename}"
                image_path = storage.save_cruise_image(unique_name, file.file.read(), file.content_type)   # uploads/cruise_images (disk or S3)

                db.add(CruiseImage(
                    cruise_id=cruise.id,
                    image_url=image_path,
                    is_primary=(
                        i == 0 and not any(img.is_primary for img in cruise.images)
                    )
                ))
 
        # Re-translate Arabic fields whenever English fields change
        try:
            ar = translate_cruise_to_arabic(
                cruise.cruiseName, cruise.cruiseLine,
                cruise.Destination, cruise.cruisePort,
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

        db.commit()
        db.refresh(cruise)
        return {"message": "Cruise updated successfully"}

    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
 
 
# =========================
# DELETE CRUISE (by cruise ID, ownership checked via partner email)
# =========================
@router.delete("/{email}/cruises/{cruise_id}")
def delete_cruise(
    email: str,
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    partner = get_partner_by_email_and_check_access(email, current_user, db)
 
    cruise = db.query(Cruise).filter(
        Cruise.id == cruise_id,
        Cruise.partner_id == partner.id
    ).first()
 
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")
 
    db.delete(cruise)
    db.commit()
    return {"message": "Cruise deleted successfully"}


# ══════════════════════════════════════════════════════════════
# CLEAN PARTNER-SCOPED ENDPOINTS  (token-based, no email param)
# ══════════════════════════════════════════════════════════════

from app.services.cruise_form_service import cabins_for_form, itinerary_for_form


def _require_partner(current_user):
    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() != "partner":
        raise HTTPException(status_code=403, detail="Partner access required")
    return current_user


def _parse_ports(raw):
    if not raw:
        return []
    import json
    try:
        return json.loads(raw)
    except Exception:
        return [p.strip() for p in raw.split(",") if p.strip()]


@router.get("/access-status")
def partner_access_status(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Tell the partner UI whether this account is in read-only mode (admin has
    disabled write access). read_only=True → hide/disable add/edit/delete."""
    _require_partner(current_user)
    from app.models.partner import Partner
    prow = db.query(Partner).filter(Partner.user_id == current_user.id).first()
    access_val = getattr(prow.access, "value", prow.access) if prow else "Enabled"
    read_only = str(access_val).lower() == "disabled"
    return {"access": access_val, "read_only": read_only}


from app.services.child_fares import child_fare_fields  # noqa: E402
from app.services.cruise_schedule import date_fields
@router.get("/cruises")
def partner_get_cruises(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    cruises = (
        db.query(Cruise)
        .options(joinedload(Cruise.images))
        .filter(Cruise.partner_id == current_user.id, Cruise.is_deleted == False)
        .all()
    )
    from app.api.cruise_change_request_api import pending_edits_by_cruise
    pending = pending_edits_by_cruise(db, [c.id for c in cruises], current_user.id)
    return [
        {
            "id": c.id,
            "cruiseName": c.cruiseName,
            "starting_point": c.starting_point or "",
            "cruisePort": _parse_ports(c.cruisePort),
            "cruiseLine": c.cruiseLine,
            "Destination": c.Destination,
            "Duration": c.Duration,
            "shipName": c.shipName,
            "Status": c.Status.value if c.Status else None,
            "Description": c.Description,
            "base_price": c.base_price,
            **date_fields(c),
            "images": [img.image_url for img in c.images] if c.images else [],
            # An edit request waiting for the admin (None when there isn't one)
            "pending_edit": pending.get(c.id),
        }
        for c in cruises
    ]


@router.get("/cruises/{cruise_id}")
def partner_get_cruise(
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    cruise = (
        db.query(Cruise)
        .options(joinedload(Cruise.images))
        .filter(
            Cruise.id == cruise_id,
            Cruise.partner_id == current_user.id,
            Cruise.is_deleted == False,
        )
        .first()
    )
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")
    from app.api.cruise_change_request_api import pending_edits_by_cruise
    pending = pending_edits_by_cruise(db, [cruise.id], current_user.id, with_data=True)
    return {
        "id": cruise.id,
        "cruiseName": cruise.cruiseName,
        "cruisePort": _parse_ports(cruise.cruisePort),
        "cruiseLine": cruise.cruiseLine,
        "Destination": cruise.Destination,
        "Duration": cruise.Duration,
        "shipName": cruise.shipName,
        "Status": cruise.Status.value if cruise.Status else None,
        "Description": cruise.Description,
        "base_price": cruise.base_price,
        "images": [img.image_url for img in cruise.images] if cruise.images else [],
        # Add/Edit Cruise form
        "starting_point": cruise.starting_point or "",
        "itinerary": itinerary_for_form(cruise),
        "cabins": cabins_for_form(db, cruise),
        **date_fields(cruise),   # start sailing / return sailing
        **child_fare_fields(cruise),   # free / half price up to an age
        # An edit request waiting for the admin, with what it asks for — the
        # edit form starts from it (None when there isn't one)
        "pending_edit": pending.get(cruise.id),
    }


# ── Price Overrides (partner-scoped) ──────────────────────────

def _is_override_active(override) -> bool:
    if not override or not override.is_active:
        return False
    today = datetime.now(timezone.utc).date()
    return override.start_date <= today <= override.end_date


def _override_display_str(override, is_active: bool) -> str:
    if not override or not is_active:
        return "None"
    sign = "+" if override.override_type == "increase" else "-"
    return f"${Decimal(str(override.override_amount)):.0f}{sign}"


@router.get("/price-overrides")
def partner_list_price_overrides(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    today = datetime.now(timezone.utc).date()
    cruises = (
        db.query(Cruise)
        .filter(
            Cruise.partner_id == current_user.id,
            Cruise.is_deleted == False,
            Cruise.base_price > 0,
        )
        .options(joinedload(Cruise.price_overrides))
        .order_by(Cruise.id.desc())
        .all()
    )
    rows = []
    for cruise in cruises:
        override = (
            db.query(PriceOverride)
            .filter(PriceOverride.cruise_id == cruise.id)
            .order_by(PriceOverride.id.desc())
            .first()
        )
        is_active = _is_override_active(override)
        days_remaining = None
        days_remaining_display = "None"
        if override and is_active:
            days_remaining = (override.end_date - today).days
            days_remaining_display = f"{days_remaining} Days"
        rows.append({
            "cruise_id": cruise.id,
            "cruise_name": cruise.cruiseName,
            "base_price": float(cruise.base_price),
            "override_display": _override_display_str(override, is_active),
            "days_remaining_display": days_remaining_display,
            "days_remaining": days_remaining,
            "active_override_id": override.id if is_active else None,
            "has_override": override is not None,
            "override_expired": override is not None and not is_active,
            # So the edit modal can reopen pre-filled instead of blank.
            "override_type": override.override_type if override else None,
            "override_amount": float(override.override_amount) if override else None,
            "start_date": override.start_date.isoformat() if override else None,
            "end_date": override.end_date.isoformat() if override else None,
        })
    return rows


from pydantic import BaseModel as _BaseModel

class _OverrideBody(_BaseModel):
    override_type: str
    override_amount: float
    start_date: date
    end_date: date


@router.put("/price-overrides/{cruise_id}")
def partner_upsert_price_override(
    cruise_id: int,
    body: _OverrideBody,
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
        raise HTTPException(status_code=404, detail="Cruise not found or access denied")

    existing = (
        db.query(PriceOverride)
        .filter(PriceOverride.cruise_id == cruise_id)
        .order_by(PriceOverride.id.desc())
        .first()
    )
    if existing:
        existing.override_type = body.override_type
        existing.override_amount = body.override_amount
        existing.start_date = body.start_date
        existing.end_date = body.end_date
        existing.is_active = True
    else:
        db.add(PriceOverride(
            cruise_id=cruise_id,
            override_type=body.override_type,
            override_amount=body.override_amount,
            start_date=body.start_date,
            end_date=body.end_date,
            is_active=True,
        ))
    db.commit()
    return {"message": "Price override saved"}


@router.delete("/price-overrides/{cruise_id}")
def partner_delete_price_override(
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
        raise HTTPException(status_code=404, detail="Cruise not found or access denied")
    override = (
        db.query(PriceOverride)
        .filter(PriceOverride.cruise_id == cruise_id)
        .first()
    )
    if not override:
        raise HTTPException(status_code=404, detail="No price override found")
    db.delete(override)
    db.commit()
    return {"message": "Price override deleted"}


# ── Commission Rules (read-only, scoped to this partner) ──────────────────

@router.get("/commission-rules")
def partner_get_commission_rules(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    _require_partner(current_user)
    from app.models.partner import Partner
    from app.models.commission_rule import CommissionRule

    partner = db.query(Partner).filter(Partner.user_id == current_user.id).first()
    if not partner:
        return []

    rules = db.query(CommissionRule).filter(CommissionRule.partner_id == partner.id).all()
    return [
        {
            "id": r.id,
            "partner_id": r.partner_id,
            "partner_name": (r.partner.user.full_name if r.partner and r.partner.user else ""),
            "rule_type": r.rule_type,
            "cruise_id": r.cruise_id,
            "cruise_name": (r.cruise.cruiseName if r.cruise else None),
            "commission_percentage": r.commission_percentage,
            "is_active": r.is_active,
        }
        for r in rules
    ]

# ── Earnings & Payouts (partner Bookings page) ────────────────────────────

@router.get("/earnings-payouts")
def partner_earnings_payouts(
    search: Optional[str] = None,
    status: Optional[str] = None,   # "confirmed" | "pending"
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Summary cards + one row per confirmed booking on this partner's cruises:
    booking amount, iCruise commission, the partner's payout and its status."""
    _require_partner(current_user)
    from app.services.partner_payout_service import PartnerEarningsService
    return PartnerEarningsService(db).overview(current_user.id, search=search, status=status)


@router.get("/earnings-payouts/{booking_reference}/history")
def partner_earnings_payout_history(
    booking_reference: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Money trail of one booking: paid → commission deducted → payout."""
    _require_partner(current_user)
    from app.services.partner_payout_service import PartnerEarningsService
    return PartnerEarningsService(db).history(current_user.id, booking_reference)
