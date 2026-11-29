"""Cabin seat inventory.

Traveler seat map (public — a per-browser hold token identifies the traveler,
so guests can pick cabins before logging in):
    GET    /inventory/cruises/{cruise_id}/availability
    POST   /inventory/holds
    DELETE /inventory/holds/{hold_id}
    POST   /inventory/holds/release-all

Cabin / seat-blocking view for the cruise's owner:
    GET /inventory/cruises/{cruise_id}/overview        (admin, or the partner who owns the cruise)
    GET /inventory/partners/{partner_user_id}/cruises  (admin — a partner's cruises for the dropdown)
"""
import re
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_db, get_optional_traveler, require_admin
from app.models.cruise import Cruise
from app.models.partner import Partner
from app.models.user import User
from app.services.inventory_service import InventoryService

router = APIRouter(prefix="/inventory", tags=["Cabin Inventory"])

_TOKEN = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def _token(value: Optional[str], required: bool = True) -> Optional[str]:
    value = (value or "").strip()
    if not value:
        if required:
            raise HTTPException(status_code=400, detail="Missing hold token")
        return None
    if not _TOKEN.match(value):
        raise HTTPException(status_code=400, detail="Invalid hold token")
    return value


class HoldRequest(BaseModel):
    cruise_id: int
    inventory_unit_id: int
    hold_token: str


class ReleaseAllRequest(BaseModel):
    cruise_id: int
    hold_token: str


@router.get("/cruises/{cruise_id}/availability")
def get_availability(
    cruise_id: int,
    hold_token: Optional[str] = Query(None),
    x_hold_token: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    return InventoryService(db).availability(cruise_id, _token(x_hold_token or hold_token, required=False))


@router.post("/holds")
def create_hold(
    payload: HoldRequest,
    db: Session = Depends(get_db),
    traveler=Depends(get_optional_traveler),
):
    return InventoryService(db).hold(
        payload.cruise_id,
        payload.inventory_unit_id,
        _token(payload.hold_token),
        traveler.id if traveler else None,
    )


@router.delete("/holds/{hold_id}")
def release_hold(
    hold_id: int,
    hold_token: Optional[str] = Query(None),
    x_hold_token: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    return InventoryService(db).release(hold_id, _token(x_hold_token or hold_token))


@router.post("/holds/release-all")
def release_all_holds(payload: ReleaseAllRequest, db: Session = Depends(get_db)):
    return InventoryService(db).release_all(payload.cruise_id, _token(payload.hold_token))


def _role(user) -> str:
    return str(getattr(getattr(user, "role", None), "value", getattr(user, "role", "")) or "").lower()


@router.get("/cruises/{cruise_id}/overview")
def get_cruise_cabin_overview(
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    role = _role(current_user)
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Admin or partner access required")
    if role == "partner":
        owns = db.query(Cruise.id).filter(
            Cruise.id == cruise_id,
            Cruise.partner_id == current_user.id,
            Cruise.is_deleted == False,  # noqa: E712
        ).first()
        if not owns:
            raise HTTPException(status_code=404, detail="Cruise not found")
    return InventoryService(db).overview(cruise_id)


@router.get("/partners/{partner_user_id}/cruises")
def get_partner_cruises(
    partner_user_id: int,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    """A partner's cruises for the admin "view partner" popup."""
    user = db.query(User).filter(User.id == partner_user_id).first()
    if not user or _role(user) != "partner":
        raise HTTPException(status_code=404, detail="Partner not found")
    profile = db.query(Partner).filter(Partner.user_id == user.id).first()
    cruises = (
        db.query(Cruise)
        .filter(Cruise.partner_id == user.id, Cruise.is_deleted == False)  # noqa: E712
        .order_by(Cruise.id.desc())
        .all()
    )
    return {
        "partner_user_id": user.id,
        "partner_name": user.full_name or user.email,
        "email": user.email,
        "company_name": profile.company_name if profile else None,
        "status": getattr(profile.status, "value", profile.status) if profile else None,
        "access": getattr(profile.access, "value", profile.access) if profile else None,
        "cruises": [
            {
                "id": c.id,
                "name": c.cruiseName,
                "ship_name": c.shipName,
                "status": c.Status.value if c.Status else None,
            }
            for c in cruises
        ],
    }
