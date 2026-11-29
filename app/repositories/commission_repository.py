from typing import List, Optional
from sqlalchemy.orm import Session, joinedload

from app.models.commission_rule import CommissionRule
from app.repositories.base_repository import BaseRepository


class CommissionRepository(BaseRepository[CommissionRule]):
    def __init__(self, db: Session):
        super().__init__(CommissionRule, db)

    def get_all_rules(self) -> List[CommissionRule]:
        return (
            self.db.query(CommissionRule)
            .options(joinedload(CommissionRule.partner), joinedload(CommissionRule.cruise))
            .order_by(CommissionRule.id.desc())
            .all()
        )

    def get_with_relations(self, rule_id: int) -> Optional[CommissionRule]:
        return (
            self.db.query(CommissionRule)
            .options(joinedload(CommissionRule.partner), joinedload(CommissionRule.cruise))
            .filter(CommissionRule.id == rule_id)
            .first()
        )
