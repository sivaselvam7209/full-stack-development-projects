from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from app.core.dependencies import get_db, get_current_user
from app.schemas.price_override import (
    PriceOverrideUpdate,
    PriceOverrideResponse,
    CruisePricingRow,
)
from app.services.price_override import PriceOverrideService

router = APIRouter()


def _require_admin(current_user):
    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can manage price overrides")
    return current_user


@router.get(
    "/price-overrides",
    response_model=List[CruisePricingRow],
    summary="Cruise Pricing Management table",
)
def list_cruise_pricing(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    admin = _require_admin(current_user)
    return PriceOverrideService(db).list_cruise_pricing(admin.id)


@router.put(
    "/price-overrides/{cruise_id}",
    response_model=PriceOverrideResponse,
    summary="Set or Update Temporary Price Override",
)
def upsert_override(
    cruise_id: int,
    body: PriceOverrideUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    admin = _require_admin(current_user)
    return PriceOverrideService(db).upsert_override(cruise_id, admin.id, body)


@router.delete(
    "/price-overrides/{cruise_id}",
    summary="Delete price override for a cruise",
)
def delete_override(
    cruise_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    admin = _require_admin(current_user)
    return PriceOverrideService(db).delete_override_by_cruise(cruise_id, admin.id)
