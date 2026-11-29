from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import require_admin
from app.services.agency_service import AgencyService
from app.schemas.agency import (
    AgencyCreate, AgencyUpdate, AgencyResponse, AgencyCreatedResponse, AgencyCredentialsResponse,
)

router = APIRouter()


@router.get("", response_model=list[AgencyResponse])
def list_agencies(search: Optional[str] = None, db: Session = Depends(get_db), admin=Depends(require_admin)):
    return AgencyService(db).list_agencies(search)


@router.get("/check-email")
def check_agency_email(
    email: str,
    exclude_id: Optional[int] = None,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    """Live check for the Add / Edit Agency form: is the address well-formed,
    does its domain really exist and take mail, and is it free?"""
    status, message = AgencyService(db).check_email(email, exclude_id)
    return {"status": status, "ok": status in ("ok", "unknown"), "message": message}


@router.post("", response_model=AgencyCreatedResponse, status_code=201)
def create_agency(data: AgencyCreate, db: Session = Depends(get_db), admin=Depends(require_admin)):
    return AgencyService(db).create(data, admin.id)


@router.put("/{agency_id}", response_model=AgencyResponse)
def update_agency(agency_id: int, data: AgencyUpdate, db: Session = Depends(get_db), admin=Depends(require_admin)):
    return AgencyService(db).update(agency_id, data)


@router.patch("/{agency_id}/status", response_model=AgencyResponse)
def toggle_agency_status(agency_id: int, db: Session = Depends(get_db), admin=Depends(require_admin)):
    return AgencyService(db).toggle_status(agency_id)


@router.post("/{agency_id}/rotate-key", response_model=AgencyCredentialsResponse)
def rotate_agency_key(agency_id: int, db: Session = Depends(get_db), admin=Depends(require_admin)):
    return AgencyService(db).rotate_key(agency_id)


@router.delete("/{agency_id}", status_code=204)
def delete_agency(agency_id: int, db: Session = Depends(get_db), admin=Depends(require_admin)):
    AgencyService(db).delete(agency_id)
