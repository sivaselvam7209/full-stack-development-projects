from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import require_admin
from app.services.payment_reconciliation_service import PaymentReconciliationService
from app.schemas.payment_reconciliation import PaymentRecord

router = APIRouter()


@router.get("", response_model=list[PaymentRecord])
def get_reconciliation(db: Session = Depends(get_db), admin=Depends(require_admin)):
    return PaymentReconciliationService(db).get_all()
