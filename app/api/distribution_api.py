"""
Distribution API — for B2B distribution agencies (their own websites / systems).

Every call is authenticated with the agency's credentials from Agency
Management (admin → Agency Management → Add Agency / Rotate API Key):

    X-Agency-Id: AG-567502             (optional, but checked when sent)
    X-API-Key:   sk_live_…             (or  Authorization: Bearer sk_live_…)

An agency only ever sees the cruises the admin shared with it (Listings →
share icon), and only its own holds and bookings.

    GET    /distribution/me
    GET    /distribution/cruises
    GET    /distribution/cruises/{cruise_id}
    GET    /distribution/cruises/{cruise_id}/availability?hold_token=…
    POST   /distribution/holds                       {cruise_id, inventory_unit_id, hold_token}
    DELETE /distribution/holds/{hold_id}?hold_token=…
    POST   /distribution/holds/release-all           {cruise_id, hold_token}
    POST   /distribution/quote                       {cruise_id, passengers, cabin_type?, cabin_unit_ids?}
    POST   /distribution/bookings                    (see AgencyBookingRequest)
    GET    /distribution/bookings?status=&limit=&offset=
    GET    /distribution/bookings/{reference}
    POST   /distribution/bookings/{reference}/confirm
    POST   /distribution/bookings/{reference}/cancel {reason?}

See DISTRIBUTION_API.md at the repo root for the full guide.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.agency import AgencyStatus, DistributionAgency
from app.services.agency_distribution_service import AgencyDistributionService
from app.services.agency_service import _hash_key
from app.services.inventory_service import MAX_HOLDS

router = APIRouter(prefix="/distribution", tags=["Distribution API (agencies)"])


def require_agency(
    x_api_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_agency_id: Optional[str] = Header(None),
    db: Session = Depends(get_db),
) -> DistributionAgency:
    key = (x_api_key or "").strip()
    if not key and (authorization or "").lower().startswith("bearer "):
        key = authorization[7:].strip()
    if not key:
        raise HTTPException(status_code=401, detail="Missing agency API key", headers={"WWW-Authenticate": "Bearer"})
    agency = db.query(DistributionAgency).filter(DistributionAgency.api_key_hash == _hash_key(key)).first()
    claimed = (x_agency_id or "").strip().upper()
    if not agency or (claimed and claimed != (agency.agency_code or "").upper()):
        raise HTTPException(status_code=401, detail="Invalid agency credentials", headers={"WWW-Authenticate": "Bearer"})
    status = agency.status.value if hasattr(agency.status, "value") else str(agency.status)
    if status != AgencyStatus.ACTIVE.value:
        raise HTTPException(status_code=403, detail="This agency is disabled. Please contact iCruise.")
    return agency


def _service(agency: DistributionAgency = Depends(require_agency), db: Session = Depends(get_db)) -> AgencyDistributionService:
    return AgencyDistributionService(db, agency)


# ── agency ────────────────────────────────────────────────────────────────

@router.get("/me")
def me(agency: DistributionAgency = Depends(require_agency)):
    return {
        "agency_id": agency.agency_code,
        "name": agency.name,
        "status": agency.status.value if hasattr(agency.status, "value") else agency.status,
        "commission_rate": agency.commission_rate,
        "contact_email": agency.contact_email,
        "contact_phone": agency.contact_phone,
        "api_key_last4": agency.api_key_last4,
    }


# ── cruises ───────────────────────────────────────────────────────────────

@router.get("/cruises")
def list_cruises(svc: AgencyDistributionService = Depends(_service)):
    return svc.list_cruises()


@router.get("/cruises/{cruise_id}")
def cruise_details(cruise_id: int, svc: AgencyDistributionService = Depends(_service)):
    return svc.cruise_details(cruise_id)


@router.get("/cruises/{cruise_id}/availability")
def availability(
    cruise_id: int,
    hold_token: Optional[str] = Query(None),
    x_hold_token: Optional[str] = Header(None),
    svc: AgencyDistributionService = Depends(_service),
):
    return svc.availability(cruise_id, x_hold_token or hold_token)


# ── seat blocking ─────────────────────────────────────────────────────────

class HoldRequest(BaseModel):
    cruise_id: int
    inventory_unit_id: int
    hold_token: str


class ReleaseAllRequest(BaseModel):
    cruise_id: int
    hold_token: str


@router.post("/holds")
def hold(payload: HoldRequest, svc: AgencyDistributionService = Depends(_service)):
    return svc.hold(payload.cruise_id, payload.inventory_unit_id, payload.hold_token)


@router.delete("/holds/{hold_id}")
def release(
    hold_id: int,
    hold_token: Optional[str] = Query(None),
    x_hold_token: Optional[str] = Header(None),
    svc: AgencyDistributionService = Depends(_service),
):
    return svc.release(hold_id, x_hold_token or hold_token)


@router.post("/holds/release-all")
def release_all(payload: ReleaseAllRequest, svc: AgencyDistributionService = Depends(_service)):
    return svc.release_all(payload.cruise_id, payload.hold_token)


# ── pricing + bookings ────────────────────────────────────────────────────

class QuoteRequest(BaseModel):
    cruise_id: int
    passengers: int = Field(1, ge=1, le=MAX_HOLDS)
    cabin_type: Optional[str] = Field(None, max_length=50)
    cabin_unit_ids: List[int] = []


class AgencyTraveler(BaseModel):
    first_name: str = Field(..., min_length=1, max_length=80)
    last_name: Optional[str] = Field("", max_length=80)
    age: Optional[str] = Field(None, max_length=3)
    gender: Optional[str] = Field(None, max_length=10)        # "Male" | "Female"
    passport_id_no: Optional[str] = Field(None, max_length=30)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(None, max_length=30)


class AgencyBookingRequest(BaseModel):
    cruise_id: int
    passengers: int = Field(..., ge=1, le=MAX_HOLDS)
    travelers: List[AgencyTraveler]                           # index 0 = lead traveler (needs an email)
    travel_date: Optional[str] = Field(None, max_length=50)
    cabin_type: Optional[str] = Field(None, max_length=50)    # when no cabins were held
    hold_token: Optional[str] = None                          # the token that held cabin_unit_ids
    cabin_unit_ids: List[int] = []
    agency_reference: Optional[str] = Field(None, max_length=80)
    special_requests: Optional[str] = Field(None, max_length=1000)
    locale: Optional[str] = Field("en", pattern="^(en|ar)$")
    confirm: bool = False            # confirm straight away (the agency already has the money)
    notify_traveler: bool = True     # email the lead traveler the confirmation

    @model_validator(mode="after")
    def _travelers_match(self):
        if len(self.travelers) != self.passengers:
            raise ValueError("travelers must list every passenger (one entry per passenger)")
        if not self.travelers[0].email:
            raise ValueError("the lead traveler (travelers[0]) needs an email")
        return self


class ConfirmRequest(BaseModel):
    notify_traveler: bool = True


class CancelRequest(BaseModel):
    reason: Optional[str] = Field(None, max_length=500)


@router.post("/quote")
def quote(payload: QuoteRequest, svc: AgencyDistributionService = Depends(_service)):
    return svc.quote(payload.cruise_id, payload.passengers, payload.cabin_type, payload.cabin_unit_ids)


@router.post("/bookings", status_code=201)
def create_booking(payload: AgencyBookingRequest, svc: AgencyDistributionService = Depends(_service)):
    return svc.create_booking(payload)


@router.get("/bookings")
def list_bookings(
    status: Optional[str] = Query(None, max_length=20),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    svc: AgencyDistributionService = Depends(_service),
):
    return svc.list_bookings(status, limit, offset)


@router.get("/bookings/{reference}")
def booking_details(reference: str, svc: AgencyDistributionService = Depends(_service)):
    return svc.booking_details(reference)


@router.post("/bookings/{reference}/confirm")
def confirm_booking(reference: str, payload: Optional[ConfirmRequest] = None, svc: AgencyDistributionService = Depends(_service)):
    return svc.confirm(reference, notify_traveler=(payload or ConfirmRequest()).notify_traveler)


@router.post("/bookings/{reference}/cancel")
def cancel_booking(reference: str, payload: Optional[CancelRequest] = None, svc: AgencyDistributionService = Depends(_service)):
    return svc.cancel(reference, (payload or CancelRequest()).reason)
