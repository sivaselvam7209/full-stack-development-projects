from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.core.dependencies import get_db, get_current_user
from app.schemas.cruise_master import CruiseMasterCreate, CruiseMasterUpdate, CruiseMasterInDB
from app.services.cruise_master_service import CruiseMasterService

router = APIRouter(tags=["Cruise Master"])


def require_admin(current_user):
    user_role = getattr(current_user.role, "value", current_user.role)
    if str(user_role).lower() == "partner":
        raise HTTPException(status_code=403, detail="Partner access is temporarily disabled.")
    if str(user_role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Admin privileges required.")
    return current_user


@router.get("/cruise-master", response_model=List[CruiseMasterInDB])
def list_cruise_masters(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    require_admin(current_user)
    return CruiseMasterService(db).list_cruise_masters(current_user.id, current_user.role)


@router.get("/cruise-master/{cruise_master_id}", response_model=CruiseMasterInDB)
def get_cruise_master(cruise_master_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    require_admin(current_user)
    return CruiseMasterService(db).get_single_cruise_master(cruise_master_id, current_user.id, current_user.role)


@router.post("/cruise-master", response_model=CruiseMasterInDB, status_code=status.HTTP_201_CREATED)
def create_cruise_master(body: CruiseMasterCreate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    require_admin(current_user)
    result = CruiseMasterService(db).create_cruise_master(body, current_user.id, current_user.role)
    return result["data"]


@router.put("/cruise-master/{cruise_master_id}", response_model=CruiseMasterInDB)
def update_cruise_master(cruise_master_id: int, body: CruiseMasterUpdate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    require_admin(current_user)
    service = CruiseMasterService(db)
    service.update_cruise_master(cruise_master_id, body, current_user.id, current_user.role)
    return service.get_single_cruise_master(cruise_master_id, current_user.id, current_user.role)


@router.delete("/cruise-master/{cruise_master_id}")
def delete_cruise_master(cruise_master_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    require_admin(current_user)
    return CruiseMasterService(db).delete_cruise_master(cruise_master_id, current_user.id, current_user.role)
