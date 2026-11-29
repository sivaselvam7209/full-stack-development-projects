from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import require_admin
from app.services.commission_service import CommissionService
from app.schemas.commission import CommissionRuleCreate, CommissionRuleUpdate, CommissionRuleResponse

router = APIRouter()


@router.get("/rules", response_model=list[CommissionRuleResponse])
def get_rules(db: Session = Depends(get_db), admin=Depends(require_admin)):
    return CommissionService(db).get_all_rules()


@router.post("/rules", response_model=CommissionRuleResponse, status_code=201)
def create_rule(
    data: CommissionRuleCreate,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return CommissionService(db).create_rule(data)


@router.put("/rules/{rule_id}", response_model=CommissionRuleResponse)
def update_rule(
    rule_id: int,
    data: CommissionRuleUpdate,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    changed_by = getattr(admin, "full_name", None) or getattr(admin, "email", "Admin")
    return CommissionService(db).update_rule(rule_id, data, changed_by=changed_by)
