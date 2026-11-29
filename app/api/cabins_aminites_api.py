from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import get_current_user
from app.schemas.cabin import Cabin_aminites, Cabin_aminites_Response, Cabin_aminites_Update
from app.services.cruise_service import CruiseService

router = APIRouter(prefix="/cabin_aminites", tags=["Cabin_Aminites"])


def _role_str(check_user) -> str:
    return str(getattr(check_user.role, "value", check_user.role)).lower()


# ============= list the cabins owned by the current admin/partner =========
@router.get("/", response_model=list[Cabin_aminites_Response])
def get_cabin(db: Session = Depends(get_db), check_user=Depends(get_current_user)):
    role = _role_str(check_user)
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Only admin or partner can view cabins")
    cruise = CruiseService(db)
    return cruise.get_cabin(check_user.id, role)


# ============= cabin-type dropdown options ==================================
@router.get("/cabin")
def get_cabin_select(db: Session = Depends(get_db), check_user=Depends(get_current_user)):
    role = _role_str(check_user)
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Only admin or partner can view cabins")
    cruise = CruiseService(db)
    return cruise.get_cabin_select(check_user.id, role)


# ============= deck dropdown options ========================================
@router.get("/deck")
def get_deck(db: Session = Depends(get_db)):
    cruise = CruiseService(db)
    return cruise.get_deck()


# ============= cruise dropdown options =======================================
@router.get("/cruises")
def get_cruises(db: Session = Depends(get_db), check_user=Depends(get_current_user)):
    role = _role_str(check_user)
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Only admin or partner can view cruises")
    cruises = CruiseService(db)
    return cruises.get_cruises_amini(check_user.id, role)


@router.post("/add_create_amnite")
def create_amini(input: Cabin_aminites, db: Session = Depends(get_db), check_user=Depends(get_current_user)):
    role = _role_str(check_user)
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Only admin or partner can create a cabin")
    cruise = CruiseService(db)
    return cruise.create_aminites(input, check_user.id, role)


@router.patch("/update_aminites/{cabin_id}")
def update_aminites(cabin_id: int, update_data: Cabin_aminites_Update, db: Session = Depends(get_db), check_user=Depends(get_current_user)):
    role = _role_str(check_user)
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Only admin or partner can update a cabin")
    cruise = CruiseService(db)
    return cruise.update_aminites(cabin_id, update_data, check_user.id, role)


@router.delete("/delete/{cabin_id}")
def delete_cabin(
    cabin_id: int,
    check_user=Depends(get_current_user),
    db: Session = Depends(get_db)
):
    role = _role_str(check_user)
    if role not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Only admin or partner can delete a cabin")
    service = CruiseService(db)
    return service.delete_aminites(
        cabin_aminit_id=cabin_id,
        check_id=check_user.id,
        role=role,
    )
