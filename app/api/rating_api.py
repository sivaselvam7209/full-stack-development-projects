from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Body, Request, Query
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.schemas.rating import RatingCreate, PartnerRatingDashboard, RatingResponse
from app.services.rating_service import RatingService
from app.core.dependencies import require_login, require_admin, get_current_vendor, get_current_user
from app.models.cruise import Cruise

router = APIRouter(prefix="/ratings", tags=["Ratings"])

@router.post("/", response_model=RatingResponse, status_code=201)
def submit_rating(
    rating_data: RatingCreate,
    db: Session = Depends(get_db),
    user=Depends(require_login)
):
    svc = RatingService(db)
    return svc._format_rating_response(svc.create_rating(user.id, rating_data, getattr(user, "email", None)))

@router.get("/partner", response_model=PartnerRatingDashboard)
def get_partner_dashboard(
    db: Session = Depends(get_db),
    partner=Depends(get_current_vendor)
):
    svc = RatingService(db)
    return svc.get_partner_ratings(partner.id)

@router.get("/admin", response_model=PartnerRatingDashboard)
def get_admin_dashboard(
    until: Optional[datetime] = Query(None, description="Only reviews created before this instant (ISO 8601)"),
    db: Session = Depends(get_db),
    admin=Depends(require_admin)
):
    if until is not None and until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    svc = RatingService(db)
    return svc.get_admin_ratings(until=until)

@router.get("/booking/{booking_reference}", response_model=RatingResponse)
def get_my_booking_rating(
    booking_reference: str,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(require_login),
):
    requested_language = request.headers.get("accept-language", "").split(",", 1)[0].strip().lower()
    language = (
        "ar" if requested_language.startswith("ar")
        else "en" if requested_language.startswith("en")
        else None
    )
    return RatingService(db).get_user_rating_for_booking(
        booking_reference,
        user.id,
        language,
    )

@router.get("/{rating_id}", response_model=RatingResponse)
def get_rating_details(
    rating_id: int,
    db: Session = Depends(get_db),
    actor=Depends(get_current_user),
):
    svc = RatingService(db)
    result = svc.get_rating_by_id(rating_id)
    role = str(getattr(getattr(actor, "role", None), "value", getattr(actor, "role", ""))).lower()
    if role in ("traveler", "user") and result["user_id"] != actor.id:
        raise HTTPException(status_code=403, detail="Not authorized to view this rating")
    if role == "partner":
        cruise = db.query(Cruise).filter_by(id=result["cruise_id"]).first()
        if not cruise or cruise.partner_id != actor.id:
            raise HTTPException(status_code=403, detail="Not authorized to view this rating")
    return result

@router.patch("/admin/{rating_id}/status", response_model=RatingResponse)
def update_rating_status(
    rating_id: int,
    status: str = Body(..., embed=True),
    db: Session = Depends(get_db),
    admin=Depends(require_admin)
):
    svc = RatingService(db)
    return svc.update_status(rating_id, status)
