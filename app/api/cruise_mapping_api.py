from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from app.core.dependencies import get_db, get_current_user
from app.schemas.cruise_mapping_schema import (
    CreateCruiseMappingResponse, CruiseMappingDisplay, CruiseMappingResponse,
    CruiseMappingCreate, CruiseMappingUpdate, UpdateMappingResponse,
    DeleteMappingResponse, CruiseMappingFilterRequest, CruiseFromMappingResponse,
)
from app.services.cruise_mapping_service import CruiseMappingService

router = APIRouter(tags=["Cruise Mapping"])


def _require_admin(current_user):
    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can manage cruise mappings")
    return current_user


@router.post("/filter-cruises", response_model=List[CruiseFromMappingResponse])
@router.post("/recommendations", response_model=List[CruiseFromMappingResponse])
def get_filtered_cruises(body: CruiseMappingFilterRequest, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    admin = _require_admin(current_user)
    cruises = CruiseMappingService(db).get_filtered_cruises(body, admin.id)
    return [
        {
            "id":                c.id,
            "cruise_master_id":  c.cruise_master_id,
            "cruise_name":       c.cruiseName,
            "cruise_port":       c.cruisePort,
            "cruise_line":       c.cruiseLine,
            "destination_id":    c.destination_id,
            "duration_id":       c.duration_id,
            "budget_category_id": c.budget_category_id,
        }
        for c in cruises
    ]


@router.post("", response_model=CreateCruiseMappingResponse)
def create_mapping(body: CruiseMappingCreate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    admin = _require_admin(current_user)
    return CruiseMappingService(db).create_mapping(body, admin.id)


@router.get("", response_model=List[CruiseMappingDisplay])
def list_mappings(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    admin = _require_admin(current_user)
    return CruiseMappingService(db).list_mappings(admin.id)


@router.get("/{mapping_id}", response_model=CruiseMappingResponse)
def get_mapping(mapping_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    admin = _require_admin(current_user)
    return CruiseMappingService(db).get_single_mapping(mapping_id, admin.id)


@router.put("/{mapping_id}", response_model=UpdateMappingResponse)
def update_mapping(mapping_id: int, body: CruiseMappingUpdate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    admin = _require_admin(current_user)
    return CruiseMappingService(db).update_mapping(mapping_id, body, admin.id)


@router.delete("/{mapping_id}", response_model=DeleteMappingResponse)
def delete_mapping(mapping_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    admin = _require_admin(current_user)
    return CruiseMappingService(db).delete_mapping(mapping_id, admin.id)
