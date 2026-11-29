from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import require_admin
from app.services.partner_management_service import PartnerManagementService
from app.schemas.partner_management import PartnerCreate, PartnerUpdate, PartnerResponse

router = APIRouter()


@router.get("", response_model=list[PartnerResponse])
def list_partners(
    status: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return PartnerManagementService(db).list_partners(status_filter=status, search=search)


@router.post("", response_model=PartnerResponse, status_code=201)
def create_partner(
    data: PartnerCreate,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return PartnerManagementService(db).create_partner(data, admin.id)


@router.put("/{partner_id}", response_model=PartnerResponse)
def update_partner(
    partner_id: int,
    data: PartnerUpdate,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return PartnerManagementService(db).update_partner(partner_id, data)
