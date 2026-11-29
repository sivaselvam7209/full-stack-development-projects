# from datetime import datetime
# from fastapi import APIRouter, Depends, HTTPException, status, Form, File, UploadFile
# from sqlalchemy.orm import Session, joinedload
# from sqlalchemy import func
# from typing import List, Optional
# import os
# import uuid
 
# from app.core.dependencies import get_db, get_current_user
# from app.models.user import User
# from app.models.cruise import Cruise, CruiseStatusEnum
# from app.models.booking import Booking
# from app.models.cruise_image import CruiseImage
 
# router = APIRouter()
 
# UPLOAD_DIR = "uploads"
# os.makedirs(UPLOAD_DIR, exist_ok=True)
 
 
# # =========================
# # HELPER: Get admin by email
# # =========================
# def get_admin_by_email_and_check_access(
#     email: str,
#     current_user,
#     db: Session
# ):
#     from app.models.admin import Admin  # add this import at top of file instead
 
#     user = db.query(Admin).filter(Admin.email == email).first()
 
#     if not user:
#         raise HTTPException(status_code=404, detail="Admin not found")
 
#     # role is a plain string on Admin model, so no .value needed
#     if user.role.lower() != "admin":
#         raise HTTPException(status_code=404, detail="Admin not found")
 
#     if current_user.id != user.id:
#         raise HTTPException(status_code=403, detail="Not authorized to access this admin's data")
 
#     return user
 
 
# # =========================
# # DASHBOARD
# # =========================
# # @router.get("/{email}/dashboard")
# # def get_admin_dashboard(
# #     email: str,
# #     db: Session = Depends(get_db),
# #     current_user: User = Depends(get_current_user)
# # ):
# #     admin = get_admin_by_email_and_check_access(email, current_user, db)
 
# #     active_cruises = db.query(Cruise).filter(
# #         Cruise.admin_id == admin.id,
# #         Cruise.Status == CruiseStatusEnum.ACTIVE
# #     ).count()
 
# #     upcoming_sailings = 0
# #     if hasattr(Cruise, "start_date"):
# #         upcoming_sailings = db.query(Cruise).filter(
# #             Cruise.admin_id == admin.id,
# #             Cruise.start_date > datetime.utcnow()
# #         ).count()
 
# #     total_bookings = db.query(Booking).join(Cruise).filter(
# #         Cruise.admin_id == admin.id
# #     ).count()
 
# #     total_revenue = db.query(func.sum(Booking.total_amount)).join(Cruise).filter(
# #         Cruise.admin_id == admin.id
# #     ).scalar() or 0
 
# #     return {
# #         "admin_email": admin.email,
# #         "active_cruises": active_cruises,
# #         "upcoming_sailings": upcoming_sailings,
# #         "total_bookings": total_bookings,
# #         "total_revenue": float(total_revenue)
# #     }
 
# @router.get("/dashboard")
# def get_admin_dashboard(
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     # admin = get_admin_by_email_and_check_access(email, current_user, db)
#     admin=current_user
     
#     # if current_user.role!="admin":
#     #     raise HTTPException(status_code=403, detail="Only admin view the dashboard cruises")
 
#     cruises = db.query(Cruise).filter(
#         Cruise.admin_id == admin.id,
#         Cruise.Status == CruiseStatusEnum.ACTIVE
#     ).all()
#     result=[]
#     for cruise in cruises:
#         result.append({
#         "Cruise Name":cruise.cruiseName,
#         "Destination":cruise.Destination,
#         "Duration":cruise.Duration,
#         "Status":cruise.Status
#     })
#     return result
 
 
# # # =========================
# # # GET ALL CRUISES
# # # =========================
# # @router.get("/{email}/cruises")
# # def get_all_cruises(
# #     email: str,
# #     db: Session = Depends(get_db),
# #     current_user: User = Depends(get_current_user)
# # ):
# #     admin = get_admin_by_email_and_check_access(email, current_user, db)
 
# #     cruises = (
# #         db.query(Cruise)
# #         .options(joinedload(Cruise.images))
# #         .filter(Cruise.admin_id == admin.id)
# #         .all()
# #     )
 
# #     return [
# #         {
# #             "id": c.id,
# #             "cruiseName": c.cruiseName,
# #             "cruisePort": c.cruisePort,
# #             "cruiseLine": c.cruiseLine,
# #             "Destination": c.Destination,
# #             "Duration": c.Duration,
# #             "shipName": c.shipName,
# #             "Status": c.Status.value if c.Status else "inactive",
# #             "Description": c.Description,
# #             "image": next(
# #                 (img.image_url for img in c.images if img.is_primary),
# #                 c.images[0].image_url if c.images else None
# #             ),
# #             "images": [img.image_url for img in c.images],
# #             "created_at": c.created_at
# #         }
# #         for c in cruises
# #     ]
 
  
# # =========================
# # CREATE CRUISE
# # =========================
# @router.post(
#     "/cruises",
#     status_code=status.HTTP_201_CREATED,
#     openapi_extra={
#         "requestBody": {
#             "content": {
#                 "multipart/form-data": {
#                     "schema": {
#                         "type": "object",
#                         "properties": {
#                             "cruiseName": {"type": "string"},
#                             "cruisePort": {"type": "string"},
#                             "cruiseLine": {"type": "string"},
#                             "Destination": {"type": "string"},
#                             "Duration": {"type": "string"},
#                             "shipName": {"type": "string"},
#                             "Status": {"type": "string"},
#                             "Description": {"type": "string", "nullable": True},
#                             "images": {
#                                 "type": "array",
#                                 "items": {"type": "string", "format": "binary"}
#                             }
#                         },
#                         "required": [
#                             "cruiseName", "cruisePort", "cruiseLine",
#                             "Destination", "Duration", "shipName", "Status", "images"
#                         ]
#                     }
#                 }
#             }
#         }
#     }
# )
# def create_cruise(
#     cruiseName: str = Form(...),
#     cruisePort: str = Form(...),
#     cruiseLine: str = Form(...),
#     Destination: str = Form(...),
#     Duration: str = Form(...),
#     shipName: str = Form(...),
#     Status: str = Form(...),
#     Description: str = Form(None),
#     images: List[UploadFile] = File(...),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
   
#     # if current_user.role
#     # Only partners can create cruises (admin could also be allowed, but usually not)
#     if current_user.role=="admin":
#       try:
#         status_enum = CruiseStatusEnum(Status.lower())
        
    
#         new_cruise = Cruise(
#             cruiseName=cruiseName,
#             cruisePort=cruisePort,
#             cruiseLine=cruiseLine,
#             Destination=Destination,
#             Duration=Duration,
#             shipName=shipName,
#             Status=status_enum,
#             Description=Description,
#             admin_id=current_user.id
#           )
        
#         # if current_user.role=="partner":
            
#         db.add(new_cruise)
#         db.commit()
#         db.refresh(new_cruise)
 
#         for i, file in enumerate(images):
#             if not file.filename:
#                 continue
 
#             unique_name = f"{uuid.uuid4()}_{file.filename}"
#             file_path = os.path.join(UPLOAD_DIR, unique_name)
 
#             with open(file_path, "wb") as buffer:
#                 buffer.write(file.file.read())
 
#             db.add(CruiseImage(
#                 cruise_id=new_cruise.id,
#                 image_url=f"/api/uploads/{unique_name}",
#                 is_primary=(i == 0)
#             ))
 
#         db.commit()
#         return {
#                 "Cruise Name":new_cruise.cruiseName,
#                 "Destination":new_cruise.Destination,
#                 "Duration":new_cruise.Duration,
#                 "Status":new_cruise.Status}
 
#       except Exception as e:
#         db.rollback()
#         raise HTTPException(status_code=400, detail=str(e))
#     else:
#         raise HTTPException(status_code=403, detail="Only admin can create cruises")
    
# # =========================
# # get cruises CRUISE
# # =========================
# @router.get("/cruises/{cruise_id}")
# def get_cruise(
#     cruise_id: int,
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     if current_user.role != "admin":
#         raise HTTPException(status_code=403, detail="Only admin can view")

#     cruise = db.query(Cruise).filter(
#         Cruise.id == cruise_id,
#         Cruise.admin_id == current_user.id
#     ).first()

#     if not cruise:
#         raise HTTPException(status_code=404, detail="Cruise not found")

#     return {
#         "id": cruise.id,
#         "cruiseName": cruise.cruiseName,
#         "cruisePort": cruise.cruisePort,
#         "cruiseLine": cruise.cruiseLine,
#         "Destination": cruise.Destination,
#         "Duration": cruise.Duration,
#         "shipName": cruise.shipName,
#         "Status": cruise.Status.value if cruise.Status else None,
#         "Description": cruise.Description,
#         "images": [img.image_url for img in cruise.images]
#     }
# # =========================
# # UPDATE CRUISE
# # =========================
# @router.patch(
#     "/cruises/{cruise_id}",
#     openapi_extra={
#         "requestBody": {
#             "content": {
#                 "multipart/form-data": {
#                     "schema": {
#                         "type": "object",
#                         "properties": {
#                             "cruiseName": {"type": "string", "nullable": True},
#                             "cruisePort": {"type": "string", "nullable": True},
#                             "cruiseLine": {"type": "string", "nullable": True},
#                             "Destination": {"type": "string", "nullable": True},
#                             "Duration": {"type": "string", "nullable": True},
#                             "shipName": {"type": "string", "nullable": True},
#                             "Status": {"type": "string", "nullable": True},
#                             "Description": {"type": "string", "nullable": True},
#                             "images": {
#                                 "type": "array",
#                                 "items": {"type": "string", "format": "binary"}
#                             }
#                         }
#                     }
#                 }
#             }
#         }
#     }
# )
 
# async def update_cruise(
#     cruise_id: int,
#     cruiseName: Optional[str] = Form(None),
#     cruisePort: Optional[str] = Form(None),
#     cruiseLine: Optional[str] = Form(None),
#     Destination: Optional[str] = Form(None),
#     Duration: Optional[str] = Form(None),
#     shipName: Optional[str] = Form(None),
#     Status: Optional[str] = Form(None),
#     Description: Optional[str] = Form(None),
#     images: Optional[List[UploadFile]] = File(None),
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     # partner = get_partner_by_email_and_check_access(current_user, db)
    
#     if current_user.role!="admin":
#         raise HTTPException(status_code=403, detail="Only admin can update cruises")

#     cruise = db.query(Cruise).filter(
#            Cruise.id == cruise_id,
#             Cruise.admin_id == current_user.id
#             ).first()
#     # print (cruise)
#     if not cruise:
#            raise HTTPException(status_code=404, detail="Cruise not found")
 
#     try:
#        if cruiseName is not None and cruiseName != "":
#             cruise.cruiseName = cruiseName
#        if cruisePort is not None and cruisePort != "":
#          cruise.cruisePort = cruisePort

#        if cruiseLine is not None and cruiseLine != "":
#           cruise.cruiseLine = cruiseLine

#        if Destination is not None and Destination != "":
#           cruise.Destination = Destination

#        if Duration is not None and Duration != "":
#           cruise.Duration = Duration

#        if shipName is not None and shipName != "":
#           cruise.shipName = shipName

#        if Status is not None and Status != "":
#           cruise.Status = CruiseStatusEnum(Status.lower())

#        if Description is not None and Description != "":
#              cruise.Description = Description
 
#        if images:
#             for i, file in enumerate(images):
#                 if not file.filename:
#                     continue
 
#                 unique_name = f"{uuid.uuid4()}_{file.filename}"
#                 file_path = os.path.join(UPLOAD_DIR, unique_name)
                
#                 content = await file.read()
#                 with open(file_path, "wb") as buffer:
#                     buffer.write(content)
 
#                 db.add(CruiseImage(
#                     cruise_id=cruise.id,
#                     image_url=f"/api/uploads/{unique_name}",
#                     is_primary=(
#                         i == 0 and not any(img.is_primary for img in cruise.images)
#                     )
#                 ))
 
#        db.commit()
#        db.refresh(cruise)
#        return {"message": "Cruise updated successfully"}
 
#     except Exception as e:
#         db.rollback()
#         raise HTTPException(status_code=400, detail=str(e))
# # =========================
# # DELETE CRUISE
# # =========================
# @router.delete("/cruises/{cruise_id}")
# def delete_cruise(
#     cruise_id: int,
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     # admin = get_admin_by_email_and_check_access( current_user, db)
     
#     if current_user.role!="admin":
#         raise HTTPException(status_code=403, detail="Only admin can delete cruises")
#     cruise = db.query(Cruise).filter(
#         Cruise.id == cruise_id,
#         Cruise.admin_id == current_user.id
#     ).first()
 
#     if not cruise:
#         raise HTTPException(status_code=404, detail="Cruise not found")
 
#     db.delete(cruise)
#     db.commit()
#     return {"message": "Cruise deleted successfully"}

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status, Form, File, UploadFile, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from typing import List, Optional
from pydantic import BaseModel as PydanticBaseModel
import os
import uuid

from app.core.dependencies import get_db, get_current_user, require_admin
from app.services.admin_service import AdminService
from app.schemas.dashboard import TravelerActivityResponse
from app.models.user import User
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.booking import Booking
from app.models.cruise_image import CruiseImage
from app.models.travel_style import TravelStyle
from app.utils.arabic_translator import translate_cruise_to_arabic, translate_ports_to_arabic
from app.utils.ports import parse_ports, ports_to_json, ports_display
from app.services.cruise_schedule import (
    all_sailings, check_booking_close, check_next_close_days, check_next_sailings, check_sailing_dates, date_fields,
    next_sailings_json,
)
from app.services.child_fares import apply_child_fares, child_fare_fields, parse_child_fares
from app.services.cruise_form_service import (
    apply_route, assign_partner, cabins_for_form, check_cruise_images, check_cruise_name, check_route_locations,
    itinerary_for_form, itinerary_ports, load_itinerary, normalize_cabins, normalize_itinerary, parse_commission,
    partner_choice, sync_cabins,
)


def _notify_saved_price_change(db, cruise, old_base_price, old_traveler_price):
    """Base price changed → push to travelers who saved the cruise (best-effort)."""
    try:
        if round(old_base_price or 0) == round(cruise.base_price or 0):
            return
        from app.services.cruise_pricing import traveler_price
        from app.services.push_service import notify_saved_cruise_price_change
        notify_saved_cruise_price_change(
            db, cruise, old_price=old_traveler_price, new_price=traveler_price(cruise)["price"],
        )
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Saved-cruise price push failed for cruise %s", getattr(cruise, "id", None))


def _notify_partner_of_cruise(db: Session, cruise) -> None:
    """Tell a partner the admin put a cruise in their listings (best-effort)."""
    try:
        from app.services.notification_service import NotificationService
        NotificationService(db).create(
            type="cruise_assigned",
            title="New Cruise in Your Listings",
            message=f"The admin added the cruise '{cruise.cruiseName}' to your listings.",
            reference=str(cruise.id),
            section="partner_listings",
            partner_id=cruise.partner_id,
        )
    except Exception:
        pass

router = APIRouter()


@router.get("/analytics/traveler-activity", response_model=TravelerActivityResponse)
def get_traveler_activity(
    year: int = Query(..., ge=2000, le=9999),
    month: int = Query(..., ge=1, le=12),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    today = datetime.now(timezone.utc)
    if (year, month) > (today.year, today.month):
        raise HTTPException(status_code=422, detail="Future months are not supported")
    return AdminService(db).get_traveler_activity(year, month)


# =========================
# ONE-TIME: Translate all existing cruises to Arabic
# Call once via POST /admin/translate-existing-cruises
# =========================
@router.post("/translate-existing-cruises")
def translate_existing_cruises(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if current_user.role != "admin":
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="Admin only")

    cruises = db.query(Cruise).filter(Cruise.is_deleted == False).all()
    updated = 0
    failed = 0
    for c in cruises:
        try:
            ar = translate_cruise_to_arabic(
                c.cruiseName or "",
                c.cruiseLine or "",
                c.Destination or "",
                c.cruisePort or "",
                c.Description or "",
                c.shipName or "",
            )
            c.cruiseName_ar  = ar["cruise_name_ar"]
            c.cruiseLine_ar  = ar["cruise_line_ar"]
            c.Destination_ar = ar["destination_ar"]
            c.cruisePort_ar  = ar["port_ar"]
            c.Description_ar = ar["description_ar"]
            c.shipName_ar    = ar["ship_name_ar"]
            c.cruisePortNames_ar = translate_ports_to_arabic(c.cruisePort or "")
            updated += 1
        except Exception:
            failed += 1

    db.commit()
    return {
        "message": f"Translation complete. Updated: {updated}, Failed: {failed}",
        "updated": updated,
        "failed": failed,
    }
 
UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)
from app.services import storage  # noqa: E402  (uploads go to the disk or the S3 bucket)


# =========================
# HELPER: Get admin by email
# =========================
def get_admin_by_email_and_check_access(
    email: str,
    current_user,
    db: Session
):
    from app.models.admin import Admin  # add this import at top of file instead
 
    user = db.query(Admin).filter(Admin.email == email).first()
 
    if not user:
        raise HTTPException(status_code=404, detail="Admin not found")
 
    # role is a plain string on Admin model, so no .value needed
    if user.role.lower() != "admin":
        raise HTTPException(status_code=404, detail="Admin not found")
 
    if current_user.id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized to access this admin's data")
 
    return user
 
 
# =========================
# DASHBOARD
# =========================
# @router.get("/{email}/dashboard")
# def get_admin_dashboard(
#     email: str,
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     admin = get_admin_by_email_and_check_access(email, current_user, db)
 
#     active_cruises = db.query(Cruise).filter(
#         Cruise.admin_id == admin.id,
#         Cruise.Status == CruiseStatusEnum.ACTIVE
#     ).count()
 
#     upcoming_sailings = 0
#     if hasattr(Cruise, "start_date"):
#         upcoming_sailings = db.query(Cruise).filter(
#             Cruise.admin_id == admin.id,
#             Cruise.start_date > datetime.utcnow()
#         ).count()
 
#     total_bookings = db.query(Booking).join(Cruise).filter(
#         Cruise.admin_id == admin.id
#     ).count()
 
#     total_revenue = db.query(func.sum(Booking.total_amount)).join(Cruise).filter(
#         Cruise.admin_id == admin.id
#     ).scalar() or 0
 
#     return {
#         "admin_email": admin.email,
#         "active_cruises": active_cruises,
#         "upcoming_sailings": upcoming_sailings,
#         "total_bookings": total_bookings,
#         "total_revenue": float(total_revenue)
#     }
 
@router.get("/dashboard")
def get_admin_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # admin = get_admin_by_email_and_check_access(email, current_user, db)
    admin=current_user
     
    # if current_user.role!="admin":
    #     raise HTTPException(status_code=403, detail="Only admin view the dashboard cruises")
 
    cruises = db.query(Cruise).filter(
        Cruise.admin_id == admin.id,
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
    ).all()
    result=[]
    for cruise in cruises:
        result.append({
        "Cruise Name":cruise.cruiseName,
        "Destination":cruise.Destination,
        "Duration":cruise.Duration,
        "Status":cruise.Status
    })
    return result
 
 
# # =========================
# # GET ALL CRUISES
# # =========================
# @router.get("/{email}/cruises")
# def get_all_cruises(
#     email: str,
#     db: Session = Depends(get_db),
#     current_user: User = Depends(get_current_user)
# ):
#     admin = get_admin_by_email_and_check_access(email, current_user, db)
 
#     cruises = (
#         db.query(Cruise)
#         .options(joinedload(Cruise.images))
#         .filter(Cruise.admin_id == admin.id)
#         .all()
#     )
 
#     return [
#         {
#             "id": c.id,
#             "cruiseName": c.cruiseName,
#             "cruisePort": c.cruisePort,
#             "cruiseLine": c.cruiseLine,
#             "Destination": c.Destination,
#             "Duration": c.Duration,
#             "shipName": c.shipName,
#             "Status": c.Status.value if c.Status else "inactive",
#             "Description": c.Description,
#             "image": next(
#                 (img.image_url for img in c.images if img.is_primary),
#                 c.images[0].image_url if c.images else None
#             ),
#             "images": [img.image_url for img in c.images],
#             "created_at": c.created_at
#         }
#         for c in cruises
#     ]
 # =========================
# GET SINGLE CRUISE
# =========================
@router.get("/cruises/{cruise_id}")
def get_single_cruise(
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    user_role = getattr(current_user.role, "value", current_user.role)
    role_str = str(user_role).lower()

    if role_str == "admin":
        cruise = db.query(Cruise).filter(
            Cruise.id == cruise_id,
            Cruise.is_deleted == False,
        ).first()
    elif role_str == "partner":
        cruise = db.query(Cruise).filter(
            Cruise.id == cruise_id,
            Cruise.partner_id == current_user.id,
            Cruise.is_deleted == False,
        ).first()
    else:
        raise HTTPException(status_code=403, detail="Only admin or partner can view")
    cruise = cruise  # reassignment handled above

    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")

    return {
        "id": cruise.id,
        "cruiseName": cruise.cruiseName,
        "cruisePort": parse_ports(cruise.cruisePort),  # list of port names
        "cruiseLine": cruise.cruiseLine,
        "Destination": cruise.Destination,
        "Duration": cruise.Duration,
        "shipName": cruise.shipName,
        "Status": cruise.Status.value if cruise.Status else None,
        "Description": cruise.Description,
        "base_price": cruise.base_price,
        "images": [img.image_url for img in cruise.images] if cruise.images else [],
        # Add/Edit Cruise form
        "partner_id": cruise.partner_id,   # owning partner's User id (None = iCruise / admin cruise)
        "starting_point": cruise.starting_point or "",
        "itinerary": itinerary_for_form(cruise),
        "cabins": cabins_for_form(db, cruise),
        **date_fields(cruise),   # start sailing / return sailing
        **child_fare_fields(cruise),   # free / half price up to an age
    }

# =========================
# CREATE CRUISE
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
                            "Description": {"type": "string", "nullable": True},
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
    # The Add Cruise form no longer asks for ports / cruise line / ship name
    # directly: ports come from the itinerary blocks, and line + ship default
    # to the cruise name. Older clients that still send them keep working.
    cruisePort: Optional[str] = Form(None),
    cruiseLine: Optional[str] = Form(None),
    Destination: str = Form(...),
    Duration: str = Form(...),
    shipName: Optional[str] = Form(None),
    Status: str = Form(...),
    Description: str = Form(None),
    base_price: Optional[float] = Form(None, description="Base price in USD"),
    starting_point: Optional[str] = Form(None),
    itinerary: Optional[str] = Form(None, description="JSON array of {port, description, programs[]} in sailing order"),
    cabins: Optional[str] = Form(None, description="JSON array of {cabin_type, deck, seat_capacity, price, amenities[]}"),
    partner_id: Optional[str] = Form(None, description="Owning partner's User id, or 'admin' for an iCruise (admin) cruise"),
    commission: Optional[str] = Form(None, description='Required for a partner\'s cruise: JSON {"commission_type": "percentage"|"flat", "commission_percentage" (1–100), "flat_amount" (> 0), "is_active"}'),
    sailing_start_date: Optional[str] = Form(None, description="Start sailing (departure) date, YYYY-MM-DD"),
    sailing_end_date: Optional[str] = Form(None, description="Return sailing date, YYYY-MM-DD"),
    next_sailings: Optional[str] = Form(None, description='Next sailings: JSON [{"start", "end"}] in order'),
    booking_close_days: Optional[str] = Form(None, description="Booking closes this many days before each sailing departs (1–60)"),
    child_fares: Optional[str] = Form(None, description='Child fares: JSON {"free", "offer_age", "offer_type": "percent"|"amount", "offer_value"} (ages 1–17, each may be null)'),
    # Smart Trip Planner mapping fields (optional)
    destination_id: Optional[int] = Form(None),
    duration_id: Optional[int] = Form(None),
    budget_category_id: Optional[int] = Form(None),
    travel_style_ids: Optional[str] = Form(None, description="Comma-separated travel style IDs"),
    images: Optional[List[UploadFile]] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "admin":
        try:
            status_enum = CruiseStatusEnum(Status.lower())
            cruiseLine = (cruiseLine or "").strip() or cruiseName
            shipName = (shipName or "").strip() or cruiseName

            # Validate the itinerary + cabins up front so a bad value never
            # leaves a half-saved cruise behind.
            _legs = normalize_itinerary(itinerary, require_programs=True)
            _cabins = normalize_cabins(cabins, require_choices=True)
            _child_fares = parse_child_fares(child_fares)
            # No two cruises share a name; every image is checked (type, ≤ 10 MB) before any is saved
            check_cruise_name(db, cruiseName)
            check_cruise_images(images)
            _partner_user_id = partner_choice(db, partner_id)
            # A cruise for a partner needs its commission (the Add Commission step,
            # like approving a partner's own cruise) — it's listed only once set
            _commission = parse_commission(commission, _partner_user_id)
            # Start / return sailing: both required, and they span the duration
            _sail_start, _sail_end = check_sailing_dates(sailing_start_date, sailing_end_date, Duration)
            # …and the next sailings after it, each after the one before returns
            _next_sailings = check_next_sailings(next_sailings, (_sail_start, _sail_end), Duration)
            # …and each one's booking closes N days before it departs (its own N)
            _close_days = check_booking_close(booking_close_days, [(_sail_start, _sail_end)])
            _next_close = check_next_close_days(next_sailings, _next_sailings, default=_close_days)
            # Port 1 must be in the starting point, the last port in the destination
            check_route_locations(db, starting_point, Destination, _legs)

            # cruisePort may arrive as JSON array string or plain comma-separated string
            import json as _json
            _ports = []
            if cruisePort:
                try:
                    _ports = _json.loads(cruisePort)
                    if not isinstance(_ports, list):
                        _ports = [cruisePort]
                except Exception:
                    _ports = [p.strip() for p in cruisePort.split(",") if p.strip()]
            if _legs:
                _ports = itinerary_ports(_legs) or _ports
            if not _ports:
                raise HTTPException(status_code=400, detail="Add at least one port to the cruise itinerary.")
            stored_port = ports_to_json(_ports)
            cruisePort = stored_port

            new_cruise = Cruise(
                cruiseName=cruiseName,
                cruisePort=stored_port,
                cruiseLine=cruiseLine,
                Destination=Destination,
                Duration=Duration,
                shipName=shipName,
                Status=status_enum,
                Description=Description,
                base_price=round(base_price) if base_price is not None else None,
                sailing_start_date=_sail_start,
                sailing_end_date=_sail_end,
                next_sailings=next_sailings_json(_next_sailings, _next_close),
                booking_close_days=_close_days,
                admin_id=current_user.id,
                destination_id=destination_id,
                duration_id=duration_id,
                budget_category_id=budget_category_id,
            )

            # Attach travel style tags
            if travel_style_ids:
                ids = [int(i.strip()) for i in travel_style_ids.split(",") if i.strip().isdigit()]
                styles = db.query(TravelStyle).filter(TravelStyle.id.in_(ids)).all()
                new_cruise.travel_styles = styles

            db.add(new_cruise)
            db.flush()
            # The partner picked in the form owns it (shows in their listings)
            new_cruise.partner_id = _partner_user_id
            apply_child_fares(new_cruise, _child_fares)   # free / an offer up to an age
            apply_route(new_cruise, starting_point, _legs)
            sync_cabins(db, new_cruise, _cabins, "partner" if _partner_user_id else "admin",
                        _partner_user_id or current_user.id)

            # ── Its commission rule, saved together with the cruise ──
            from app.models.commission_rule import CommissionRule as _CR
            from app.models.partner import Partner as _Partner
            _partner_row = (
                db.query(_Partner).filter(_Partner.user_id == _partner_user_id).first()
                if _partner_user_id else None
            )
            db.add(_CR(
                partner_id=_partner_row.id if _partner_row else None,   # None → shown as "Admin"
                rule_type="Per Booking",   # charged on every booking of this cruise
                cruise_id=new_cruise.id,
                # a partner's cruise: the commission the admin entered in the Add
                # Commission step; the admin's own cruise: 0% (set it later in
                # Commission Management)
                commission_type=_commission.commission_type if _commission else "percentage",
                commission_percentage=(_commission.commission_percentage or 0.0) if _commission else 0.0,
                flat_amount=_commission.flat_amount if _commission else None,
                is_active=_commission.is_active if _commission else True,
                is_configured=bool(_partner_row),
            ))
            db.commit()
            db.refresh(new_cruise)

            # Auto-translate Arabic fields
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
                db.refresh(new_cruise)
            except Exception:
                pass

            allowed_types = {"image/jpeg", "image/png", "image/webp", "image/gif"}
            min_size = 150 * 1024  # 150 KB minimum
            for i, file in enumerate(images or []):
                if not file.filename:
                    continue
                if file.content_type not in allowed_types:
                    raise HTTPException(status_code=400, detail=f"Invalid file format '{file.filename}'. Only JPG, PNG, WEBP, GIF are allowed.")
                content = file.file.read()
                if len(content) < min_size:
                    raise HTTPException(status_code=400, detail=f"File '{file.filename}' is too small ({len(content)//1024} KB). Minimum image size is 150 KB.")
                unique_name = f"{uuid.uuid4()}_{file.filename}"
                image_path = storage.save_cruise_image(unique_name, content, file.content_type)   # uploads/cruise_images (disk or S3)
                db.add(CruiseImage(
                    cruise_id=new_cruise.id,
                    image_url=image_path,
                    is_primary=(i == 0),
                ))

            db.commit()

            # ── Auto-create STP destination + cruise_master for the new cruise ──
            try:
                from app.services.cruise_service import _auto_create_stp_entries
                _auto_create_stp_entries(db, new_cruise, current_user.id)
                db.commit()
            except Exception:
                pass  # STP sync is best-effort — never block cruise creation

            # ── Auto-create discount entry for this cruise ──
            try:
                from app.models.discount import Discount as _Discount
                _existing_discount = db.query(_Discount).filter(_Discount.cruise_id == new_cruise.id).first()
                if not _existing_discount:
                    _disc_status = "active" if status_enum == CruiseStatusEnum.ACTIVE else "inactive"
                    db.add(_Discount(cruise_id=new_cruise.id, discount=0.0, status=_disc_status))
                    db.commit()
            except Exception:
                pass  # discount sync is best-effort

            if new_cruise.partner_id:
                _notify_partner_of_cruise(db, new_cruise)

            # ── Push notification rule 3: new cruise → every existing traveler ──
            # Only for a listing that's actually publicly visible today — a cruise
            # created Inactive (e.g. drafted for later) doesn't announce itself
            # until whatever flow later flips it to Active.
            if status_enum == CruiseStatusEnum.ACTIVE:
                try:
                    from app.services.push_service import notify_new_cruise
                    notify_new_cruise(db, new_cruise)
                except Exception:
                    pass  # push is best-effort — never block cruise creation
                # …and to travelers who saved a cruise to the same destination
                # that costs the same or more
                from app.services.cruise_alternative_alerts import notify_cheaper_alternative
                notify_cheaper_alternative(db, new_cruise)

            # Record its booking state (later changes push travelers who save it)
            from app.services.booking_status_alerts import check_after_save
            check_after_save(db, new_cruise)

            return {"message": "Cruise created successfully", "id": new_cruise.id}

        except HTTPException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            raise HTTPException(status_code=400, detail=str(e))
    else:
        raise HTTPException(status_code=403, detail="Only admin can create cruises")
   
# =========================
# get cruises CRUISE
# =========================
@router.get("/cruises")
def get_all_cruises(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    user_role = getattr(current_user.role, "value", current_user.role)
    role_str = str(user_role).lower()

    if role_str == "admin":
        cruises = db.query(Cruise).filter(
            Cruise.is_deleted == False,
        ).all()
    elif role_str == "partner":
        cruises = db.query(Cruise).filter(
            Cruise.partner_id == current_user.id,
            Cruise.is_deleted == False,
        ).all()
    else:
        raise HTTPException(status_code=403, detail="Only admin or partner can view")

    if role_str == "admin":
        # Hide partner cruises until the admin has set a real commission for them
        # (the 0% placeholder rule auto-created on cruise creation doesn't count).
        from app.models.commission_rule import CommissionRule
        unconfigured_cruise_ids = {
            r.cruise_id for r in db.query(CommissionRule.cruise_id).filter(
                CommissionRule.cruise_id.isnot(None),
                CommissionRule.is_configured == False,  # noqa: E712
            )
        }
        cruises = [
            c for c in cruises
            if c.partner_id is None or c.id not in unconfigured_cruise_ids
        ]

    return [
        {
            "id": cruise.id,
            "cruiseName": cruise.cruiseName,
            "partner_id": cruise.partner_id,   # owning partner's User id (None = admin cruise)
            "starting_point": cruise.starting_point or "",
            "cruisePort": parse_ports(cruise.cruisePort),  # list of port names
            "cruiseLine": cruise.cruiseLine,
            "Destination": cruise.Destination,
            "Duration": cruise.Duration,
            "shipName": cruise.shipName,
            "Status": cruise.Status.value if cruise.Status else None,
            "Description": cruise.Description,
            "base_price": cruise.base_price,
            **date_fields(cruise),
            "images": [img.image_url for img in cruise.images] if cruise.images else []
        }
        for cruise in cruises
    ]

# =========================
# PARTNER LISTINGS (admin — Booking Management "Partner Listings" table)
# =========================
@router.get("/partner-listings")
def get_partner_listings(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """Every cruise listed by a partner, with the owning partner's name and company.

    Unlike GET /cruises this also returns partner cruises whose commission isn't
    configured yet (`commission_configured` = False), so the admin sees the
    complete set of partner listings in one place.
    """
    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can view partner listings")

    from app.models.partner import Partner
    from app.models.commission_rule import CommissionRule

    cruises = (
        db.query(Cruise)
        .options(joinedload(Cruise.partner))
        .filter(Cruise.partner_id.isnot(None), Cruise.is_deleted == False)  # noqa: E712
        .order_by(Cruise.id.desc())
        .all()
    )

    partner_ids = {c.partner_id for c in cruises}
    companies = {
        p.user_id: p.company_name
        for p in db.query(Partner.user_id, Partner.company_name).filter(Partner.user_id.in_(partner_ids))
    } if partner_ids else {}
    unconfigured_cruise_ids = {
        r.cruise_id for r in db.query(CommissionRule.cruise_id).filter(
            CommissionRule.cruise_id.isnot(None),
            CommissionRule.is_configured == False,  # noqa: E712
        )
    }

    return [
        {
            "id": c.id,
            "cruiseName": c.cruiseName,
            "partner_id": c.partner_id,
            "partner_name": c.partner.full_name if c.partner else None,
            "partner_email": c.partner.email if c.partner else None,
            "company_name": companies.get(c.partner_id),
            "Destination": c.Destination,
            "Duration": c.Duration,
            "cruisePort": parse_ports(c.cruisePort),
            "base_price": c.base_price,
            "Status": c.Status.value if c.Status else None,
            "commission_configured": c.id not in unconfigured_cruise_ids,
        }
        for c in cruises
    ]

# =========================
# UPDATE CRUISE
# =========================
@router.patch(
    "/cruises/{cruise_id}",
    openapi_extra={
        "requestBody": {
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "cruiseName": {"type": "string", "nullable": True},
                            "cruisePort": {"type": "string", "nullable": True},
                            "cruiseLine": {"type": "string", "nullable": True},
                            "Destination": {"type": "string", "nullable": True},
                            "Duration": {"type": "string", "nullable": True},
                            "shipName": {"type": "string", "nullable": True},
                            "Status": {"type": "string", "nullable": True},
                            "Description": {"type": "string", "nullable": True},
                            "images": {
                                "type": "array",
                                "items": {"type": "string", "format": "binary"}
                            }
                        }
                    }
                }
            }
        }
    }
)
 
async def update_cruise(
    cruise_id: int,
    cruiseName: Optional[str] = Form(None),
    cruisePort: Optional[str] = Form(None),
    cruiseLine: Optional[str] = Form(None),
    Destination: Optional[str] = Form(None),
    Duration: Optional[str] = Form(None),
    shipName: Optional[str] = Form(None),
    Status: Optional[str] = Form(None),
    Description: Optional[str] = Form(None),
    base_price: Optional[float] = Form(None, description="Base price in USD"),
    starting_point: Optional[str] = Form(None),
    itinerary: Optional[str] = Form(None, description="JSON array of {port, description, programs[]} in sailing order"),
    cabins: Optional[str] = Form(None, description="JSON array of cabin types"),
    partner_id: Optional[str] = Form(None, description="Owning partner's User id, or 'admin' for an iCruise (admin) cruise"),
    sailing_start_date: Optional[str] = Form(None, description="Start sailing (departure) date, YYYY-MM-DD"),
    sailing_end_date: Optional[str] = Form(None, description="Return sailing date, YYYY-MM-DD"),
    next_sailings: Optional[str] = Form(None, description='Next sailings: JSON [{"start", "end"}] in order'),
    booking_close_days: Optional[str] = Form(None, description="Booking closes this many days before each sailing departs (1–60)"),
    child_fares: Optional[str] = Form(None, description='Child fares: JSON {"free", "offer_age", "offer_type", "offer_value"}; not sent = unchanged'),
    # Smart Trip Planner mapping fields (optional)
    destination_id: Optional[int] = Form(None),
    duration_id: Optional[int] = Form(None),
    budget_category_id: Optional[int] = Form(None),
    travel_style_ids: Optional[str] = Form(None, description="Comma-separated travel style IDs"),
    remove_image_urls: Optional[str] = Form(None, description="Comma-separated image URLs to delete"),
    images: Optional[List[UploadFile]] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # partner = get_partner_by_email_and_check_access(current_user, db)

    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can view")
 
    cruise = db.query(Cruise).filter(
           Cruise.id == cruise_id,
            Cruise.is_deleted == False,
            ).first()
    if not cruise:
           raise HTTPException(status_code=404, detail="Cruise not found")

    # What a traveler pays per person now — compared after the save, so a base
    # price change can notify travelers who saved this cruise
    from app.services.cruise_pricing import traveler_price
    from app.services.cruise_alternative_alerts import listing_snapshot, notify_cheaper_alternative
    old_base_price = cruise.base_price
    old_traveler_price = traveler_price(cruise)["price"]
    listing_before = listing_snapshot(cruise)   # destination + card price, for the cheaper-cruise alert

    # Snapshot old values before any changes (for STP real-time sync)
    old_destination = cruise.Destination
    old_cruise_line = cruise.cruiseLine
    old_cruise_name = cruise.cruiseName   # needed if cruiseName itself changes
    old_status      = cruise.Status

    try:
       # No two cruises share a name (the cruise itself doesn't count)
       if cruiseName is not None:
           check_cruise_name(db, cruiseName, exclude_cruise_id=cruise.id)
       _cabins_in = normalize_cabins(cabins, require_choices=True)
       # Child fares (only when the form sent them; empty = none)
       _child_fares = parse_child_fares(child_fares)
       check_cruise_images(images)   # type, at most 10 MB — before anything is saved
       # Which partner the cruise belongs to (only when the form sent it)
       _new_partner = partner_choice(db, partner_id, cruise.partner_id) if partner_id is not None else cruise.partner_id
       _partner_changed = False

       # Same route rule as when adding: Port 1 in the starting point, the last
       # port in the destination — checked against whatever this edit leaves.
       if starting_point is not None or (Destination or "").strip() or itinerary is not None:
            _stops = normalize_itinerary(itinerary, require_programs=True)
            check_route_locations(
                db,
                starting_point if starting_point is not None else cruise.starting_point,
                (Destination or "").strip() or cruise.Destination,
                _stops if _stops is not None else load_itinerary(cruise),
            )

       # Sailing dates (when the form sent them): checked against the
       # duration this edit leaves; a sailing that has since set sail may stay
       _kept_sailings = all_sailings(cruise)
       _duration_after = (Duration or "").strip() or cruise.Duration
       if sailing_start_date is not None or sailing_end_date is not None:
            cruise.sailing_start_date, cruise.sailing_end_date = check_sailing_dates(
                sailing_start_date, sailing_end_date, _duration_after,
                current_start=cruise.sailing_start_date,
            )
       # Booking close, each sailing its own: the first sailing's (a sailing
       # saved before may have closed; one under way takes none)…
       _first = (cruise.sailing_start_date, cruise.sailing_end_date)
       if booking_close_days is not None or sailing_start_date is not None:
            _close_days = check_booking_close(booking_close_days, [_first] if _first[0] else [],
                                              kept=_kept_sailings, current=cruise.booking_close_days)
            if _close_days is not None:
                cruise.booking_close_days = _close_days
       if next_sailings is not None:
            _nexts = check_next_sailings(next_sailings, _first, _duration_after, kept=_kept_sailings)
            # …and each next sailing's (its entry's close_days; none: the first sailing's)
            cruise.next_sailings = next_sailings_json(_nexts, check_next_close_days(
                next_sailings, _nexts, kept=_kept_sailings, default=cruise.booking_close_days,
            ))
       elif cruise.next_sailings and (sailing_start_date is not None or (Duration or "").strip()):
            # The first sailing or the duration changed: the saved next sailings must still fit
            check_next_sailings(cruise.next_sailings, _first, _duration_after, kept=_kept_sailings)

       if cruiseName is not None and cruiseName != "":
            cruise.cruiseName = cruiseName
       if cruisePort is not None and cruisePort != "":
           import json as _json2
           try:
               _p = _json2.loads(cruisePort)
               if not isinstance(_p, list):
                   _p = [cruisePort]
           except Exception:
               _p = [p.strip() for p in cruisePort.split(",") if p.strip()]
           cruise.cruisePort = ports_to_json(_p)

       if cruiseLine is not None and cruiseLine != "":
          cruise.cruiseLine = cruiseLine

       if Destination is not None and Destination != "":
          cruise.Destination = Destination
 
       if Duration is not None and Duration != "":
          cruise.Duration = Duration
 
       if shipName is not None and shipName != "":
          cruise.shipName = shipName
 
       if Status is not None and Status != "":
          cruise.Status = CruiseStatusEnum(Status.lower())
 
       if Description is not None and Description != "":
            cruise.Description = Description

       if base_price is not None:
            cruise.base_price = round(base_price)

       apply_child_fares(cruise, _child_fares)   # None (not sent) leaves them

       # Add/Edit Cruise form: owning partner, starting point, itinerary (its
       # ports replace cruisePort) and cabin types with their seat inventory.
       _partner_changed = assign_partner(db, cruise, _new_partner)
       apply_route(cruise, starting_point, itinerary)
       sync_cabins(db, cruise, _cabins_in, "partner" if cruise.partner_id else "admin",
                   cruise.partner_id or current_user.id)

       # Smart Trip Planner mapping fields
       if destination_id is not None:
            cruise.destination_id = destination_id
       if duration_id is not None:
            cruise.duration_id = duration_id
       if budget_category_id is not None:
            cruise.budget_category_id = budget_category_id
       if travel_style_ids is not None:
            ids = [int(i.strip()) for i in travel_style_ids.split(",") if i.strip().isdigit()]
            styles = db.query(TravelStyle).filter(TravelStyle.id.in_(ids)).all()
            cruise.travel_styles = styles

       # Delete images that were removed by the admin
       if remove_image_urls:
            urls_to_remove = [u.strip() for u in remove_image_urls.split(",") if u.strip()]
            for url in urls_to_remove:
                img_record = db.query(CruiseImage).filter(
                    CruiseImage.image_url == url,
                    CruiseImage.cruise_id == cruise_id
                ).first()
                if img_record:
                    file_path = os.path.join(os.getcwd(), url.lstrip("/"))
                    if os.path.exists(file_path):
                        os.remove(file_path)
                    db.delete(img_record)
            db.flush()

       if images:
            allowed_types = {"image/jpeg", "image/png", "image/webp", "image/gif"}
            min_size = 150 * 1024  # 150 KB minimum
            for i, file in enumerate(images):
                if not file.filename:
                    continue
                if file.content_type not in allowed_types:
                    raise HTTPException(status_code=400, detail=f"Invalid file format '{file.filename}'. Only JPG, PNG, WEBP, GIF are allowed.")
                content = await file.read()
                if len(content) < min_size:
                    raise HTTPException(status_code=400, detail=f"File '{file.filename}' is too small ({len(content)//1024} KB). Minimum image size is 150 KB.")
                unique_name = f"{uuid.uuid4()}_{file.filename}"
                image_path = storage.save_cruise_image(unique_name, content, file.content_type)   # uploads/cruise_images (disk or S3)

                db.add(CruiseImage(
                    cruise_id=cruise.id,
                    image_url=image_path,
                    is_primary=(
                        i == 0 and not any(img.is_primary for img in cruise.images)
                    ),
                ))

       # Re-translate changed Arabic fields
       try:
           ar = translate_cruise_to_arabic(
               cruise.cruiseName,
               cruise.cruiseLine,
               cruise.Destination,
               cruise.cruisePort,
               cruise.Description,
               cruise.shipName,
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

       # ── Commit cruise field changes first (always) ────────────────────────
       db.commit()
       db.refresh(cruise)
       if _partner_changed and cruise.partner_id:
           _notify_partner_of_cruise(db, cruise)
       _notify_saved_price_change(db, cruise, old_base_price, old_traveler_price)

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

    # ── Real-time STP sync (best-effort, separate transaction) ────────────
    # Done AFTER the cruise commit so a sync failure never rolls back the edit.
    try:
        from app.services.cruise_service import (
            _sync_stp_name_changes, _sync_stp_by_name, _auto_create_stp_entries,
        )
        from app.models.cruise import CruiseStatusEnum as _CSE
        # 1) Rename STP entries if destination / cruise line / cruise name changed
        _sync_stp_name_changes(db, cruise, old_destination, old_cruise_line, old_cruise_name)
        # 2) Create STP entries if they were missing (no-op when already present)
        _auto_create_stp_entries(db, cruise, current_user.id)
        # 3) Cascade active/inactive — compare committed enum values directly
        #    (Status form field may be None if unchanged; always check enum-to-enum)
        if cruise.Status != old_status:
            if cruise.Status == _CSE.INACTIVE:
                _sync_stp_by_name(db, cruise, going_inactive=True)
            elif cruise.Status == _CSE.ACTIVE:
                _sync_stp_by_name(db, cruise, going_inactive=False)
        db.commit()
    except Exception:
        db.rollback()  # only rolls back STP changes; cruise already saved above

    # ── Sync discount status when cruise status changes ──
    try:
        from app.models.discount import Discount as _Disc
        from app.models.cruise import CruiseStatusEnum as _CSE2
        _disc_obj = db.query(_Disc).filter(_Disc.cruise_id == cruise_id).first()
        _disc_status_str = "active" if cruise.Status == _CSE2.ACTIVE else "inactive"
        if _disc_obj:
            _disc_obj.status = _disc_status_str
            db.commit()
        else:
            db.add(_Disc(cruise_id=cruise_id, discount=0.0, status=_disc_status_str))
            db.commit()
    except Exception:
        pass

    # Switched from Inactive to Active: the cruise goes live now → tell every
    # traveler (once per cruise — see notify_new_cruise; push, best-effort)
    if cruise.Status == CruiseStatusEnum.ACTIVE and old_status != CruiseStatusEnum.ACTIVE:
        try:
            from app.services.push_service import notify_new_cruise
            notify_new_cruise(db, cruise)
        except Exception:
            pass

    # Everything is saved: now the same or cheaper than a cruise to this
    # destination that travelers saved? (best-effort)
    notify_cheaper_alternative(db, cruise, listing_before)
    # A next sailing reopened booking (or the edit closed it)? Tell its savers
    from app.services.booking_status_alerts import check_after_save
    check_after_save(db, cruise)

    return {"message": "Cruise updated successfully"}
# =========================
# EXTERNAL DISTRIBUTION (Listings → share icon)
# =========================
class _DistributionIn(PydanticBaseModel):
    # The complete set of agencies (older clients) — or only what changed:
    agency_ids: Optional[List[int]] = None
    add_ids: List[int] = []
    remove_ids: List[int] = []


def _require_admin_user(current_user) -> None:
    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")


@router.get("/cruises/{cruise_id}/distribution")
def get_cruise_distribution(
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Every distribution agency, with whether this cruise is offered to it."""
    from app.services.distribution_service import DistributionService

    _require_admin_user(current_user)
    return DistributionService(db).get(cruise_id)


@router.put("/cruises/{cruise_id}/distribution")
def save_cruise_distribution(
    cruise_id: int,
    body: _DistributionIn,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """The agencies this cruise is distributed to — any number. Send add_ids /
    remove_ids to change only those agencies (the others stay as they are), or
    agency_ids to set the complete list."""
    from app.services.distribution_service import DistributionService

    _require_admin_user(current_user)
    return DistributionService(db).save(cruise_id, body.agency_ids, getattr(current_user, "id", None),
                                      add_ids=body.add_ids, remove_ids=body.remove_ids)


# =========================
# DELETE CRUISE
# =========================
@router.delete("/cruises/{cruise_id}")
def delete_cruise(
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can delete")
 
    from datetime import datetime as _dt
    cruise = db.query(Cruise).filter(
        Cruise.id == cruise_id,
        Cruise.is_deleted == False,
    ).first()

    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")

    # Soft delete — keep in DB, mark as deleted
    cruise.is_deleted = True
    cruise.deleted_at = _dt.utcnow()

    # Out of the Smart Trip Planner too: its STP cruise line goes inactive, its
    # own STP destination rows and cruise mappings go (SeShat's "select your
    # destination", the Cruise Mapping table), and its discount goes inactive
    from app.services.cruise_service import remove_deleted_cruise_from_stp
    remove_deleted_cruise_from_stp(db, cruise)

    db.commit()
    return {"message": "Cruise deleted successfully"}
