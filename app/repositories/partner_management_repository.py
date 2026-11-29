from typing import List, Optional, Tuple
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_

from app.models.partner import Partner
from app.models.user import User
from app.repositories.base_repository import BaseRepository


class PartnerManagementRepository(BaseRepository[Partner]):
    def __init__(self, db: Session):
        super().__init__(Partner, db)

    def get_by_user_id(self, user_id: int) -> Optional[Partner]:
        return self.get_by(user_id=user_id)

    def get_all_with_filters(self, status: Optional[str] = None, search: Optional[str] = None) -> List[Partner]:
        q = self.db.query(Partner).options(joinedload(Partner.user))
        if status and status != "All":
            q = q.filter(Partner.status == status)
        if search:
            like = f"%{search.lower()}%"
            q = q.join(User, Partner.user_id == User.id).filter(
                or_(
                    User.full_name.ilike(like),
                    User.email.ilike(like),
                    Partner.company_name.ilike(like),
                )
            )
        return q.order_by(Partner.id.desc()).all()
