from typing import List, Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.commission_rule import CommissionRule
from app.models.commission_rate_history import CommissionRateHistory
from app.models.partner import Partner
from app.models.cruise import Cruise
from app.repositories.commission_repository import CommissionRepository
from app.schemas.commission import CommissionRuleCreate, CommissionRuleUpdate, CommissionRuleResponse


# The only commission rule type: charged on every booking of the rule's cruise
PER_BOOKING = "Per Booking"


class CommissionService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = CommissionRepository(db)

    def _to_response(self, rule: CommissionRule) -> CommissionRuleResponse:
        if rule.partner and rule.partner.user:
            partner_name = rule.partner.user.full_name or ""
        elif rule.cruise and rule.cruise.partner:
            partner_name = rule.cruise.partner.full_name or "Admin"
        else:
            partner_name = "Admin"
        return CommissionRuleResponse(
            id=rule.id,
            partner_id=rule.partner_id,
            partner_name=partner_name,
            rule_type=rule.rule_type,
            cruise_id=rule.cruise_id,
            cruise_name=rule.cruise.cruiseName if rule.cruise else None,
            commission_type=getattr(rule, "commission_type", "percentage") or "percentage",
            commission_percentage=rule.commission_percentage or 0.0,
            flat_amount=getattr(rule, "flat_amount", None),
            is_active=rule.is_active,
        )

    def _sync_cruise_commission_rules(self) -> None:
        """Auto-create a default commission rule for every cruise that doesn't have one yet."""
        try:
            cruises_with_rules = {
                r.cruise_id for r in self.db.query(CommissionRule).all() if r.cruise_id is not None
            }
            cruises = self.db.query(Cruise).filter(Cruise.is_deleted == False).all()
            created = False
            for cruise in cruises:
                if cruise.id in cruises_with_rules:
                    continue
                partner_row = (
                    self.db.query(Partner).filter(Partner.user_id == cruise.partner_id).first()
                    if cruise.partner_id else None
                )
                self.db.add(CommissionRule(
                    partner_id=partner_row.id if partner_row else None,
                    rule_type=PER_BOOKING,
                    cruise_id=cruise.id,
                    commission_percentage=0.0,
                    is_active=True,
                ))
                created = True
            if created:
                self.db.commit()
        except Exception:
            self.db.rollback()

    def _check_duplicate(self, partner_id: int, rule_type: str, cruise_id: Optional[int], exclude_rule_id: Optional[int] = None) -> None:
        """Raise an error if the partner already has a rule for this cruise
        (one rule per cruise — rule types are all "Per Booking" now)."""
        query = self.db.query(CommissionRule).filter(
            CommissionRule.partner_id == partner_id,
            CommissionRule.cruise_id == cruise_id,
        )
        if exclude_rule_id is not None:
            query = query.filter(CommissionRule.id != exclude_rule_id)
        if query.first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A commission rule already exists for this partner and cruise",
            )

    def get_all_rules(self) -> List[CommissionRuleResponse]:
        self._sync_cruise_commission_rules()
        return [self._to_response(r) for r in self.repo.get_all_rules()]

    def create_rule(self, data: CommissionRuleCreate) -> CommissionRuleResponse:
        partner = self.db.query(Partner).filter(Partner.id == data.partner_id).first()
        if not partner:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Partner not found")

        # A Per Booking rule is charged on every booking of its cruise
        if not data.cruise_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Select the cruise this rule is for")
        cruise = self.db.query(Cruise).filter(Cruise.id == data.cruise_id).first()
        if not cruise:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cruise not found")
        # The cruise must belong to the selected partner (Cruise.partner_id is the
        # partner's User id; Partner.user_id links a partner to that User).
        if cruise.partner_id != partner.user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This cruise does not belong to the selected partner",
            )

        self._check_duplicate(data.partner_id, PER_BOOKING, data.cruise_id)

        rule = self.repo.create(
            partner_id=data.partner_id,
            rule_type=PER_BOOKING,
            cruise_id=data.cruise_id,
            commission_type=data.commission_type or "percentage",
            commission_percentage=data.commission_percentage or 0.0,
            flat_amount=data.flat_amount,
            is_active=data.is_active,
        )
        return self._to_response(self.repo.get_with_relations(rule.id))

    def update_rule(self, rule_id: int, data: CommissionRuleUpdate, changed_by: str = "Admin") -> CommissionRuleResponse:
        rule = self.repo.get(rule_id)
        if not rule:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Commission rule not found")

        # Snapshot the old values before mutation
        old_type = getattr(rule, "commission_type", "percentage") or "percentage"
        old_pct  = rule.commission_percentage or 0.0
        old_flat = getattr(rule, "flat_amount", None)

        update_fields = data.dict(exclude_unset=True)
        # The rule stays on its cruise; "Per Booking" is the only rule type
        update_fields.pop("cruise_id", None)
        update_fields.pop("rule_type", None)
        for key, value in update_fields.items():
            setattr(rule, key, value)
        rule.rule_type = PER_BOOKING
        rule.is_configured = True

        self._check_duplicate(rule.partner_id, rule.rule_type, rule.cruise_id, exclude_rule_id=rule.id)

        # Log the change to history
        try:
            history = CommissionRateHistory(
                rule_id=rule.id,
                cruise_id=rule.cruise_id,
                old_type=old_type,
                new_type=getattr(rule, "commission_type", "percentage") or "percentage",
                old_pct=old_pct,
                new_pct=rule.commission_percentage or 0.0,
                old_flat=old_flat,
                new_flat=getattr(rule, "flat_amount", None),
                changed_by=changed_by,
            )
            self.db.add(history)
        except Exception:
            pass  # history logging is non-critical

        self.db.commit()
        return self._to_response(self.repo.get_with_relations(rule_id))
