from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import Optional

from app.db.session import get_db
from app.services.traveler_details_service import TravelerDetailsService
from app.core.dependencies import require_login

router = APIRouter(prefix="/trip-planner", tags=["Traveler Details"])


class TravelerPayload(BaseModel):
    session_key:       str
    booking_reference: str
    full_name:         str
    age:               Optional[str] = None
    passport_id_no:    str = Field(
        ...,
        pattern=r"^[A-Za-z][0-9]{7}$",
        description="One English letter followed by seven digits",
    )
    contact_number:    Optional[str] = None
    email_id:          Optional[str] = None


@router.post("/traveler-details")
def save_traveler_details(
    payload: TravelerPayload,
    db: Session = Depends(get_db),
    _user=Depends(require_login),
):
    svc = TravelerDetailsService(db)
    traveler = svc.save_traveler(
        session_key       = payload.session_key,
        full_name         = payload.full_name,
        age               = payload.age,
        passport_id_no    = payload.passport_id_no,
        contact_number    = payload.contact_number,
        email_id          = payload.email_id,
        booking_reference = payload.booking_reference,
    )
    return {
        "message":      "Traveler details saved",
        "traveler_id":  traveler.id,
        "full_name":    traveler.full_name,
        "session_key":  traveler.session_key,
    }


@router.get("/traveler-details/{session_key}")
def get_traveler_details(session_key: str, db: Session = Depends(get_db)):
    svc      = TravelerDetailsService(db)
    traveler = svc.get_by_session(session_key)
    if not traveler:
        raise HTTPException(status_code=404, detail="Traveler details not found")
    return {
        "id":             traveler.id,
        "session_key":    traveler.session_key,
        "full_name":      traveler.full_name,
        "age":            traveler.age,
        "passport_id_no": traveler.passport_id_no,
        "contact_number": traveler.contact_number,
        "email_id":       traveler.email_id,
    }
