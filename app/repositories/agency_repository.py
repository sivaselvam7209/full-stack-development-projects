from typing import List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.agency import DistributionAgency
from app.repositories.base_repository import BaseRepository


class AgencyRepository(BaseRepository[DistributionAgency]):
    def __init__(self, db: Session):
        super().__init__(DistributionAgency, db)

    def get_by_code(self, agency_code: str) -> Optional[DistributionAgency]:
        return self.db.query(DistributionAgency).filter(DistributionAgency.agency_code == agency_code).first()

    def search(self, q: Optional[str] = None) -> List[DistributionAgency]:
        query = self.db.query(DistributionAgency)
        if q:
            like = f"%{q.strip()}%"
            query = query.filter(or_(
                DistributionAgency.name.ilike(like),
                DistributionAgency.agency_code.ilike(like),
                DistributionAgency.contact_email.ilike(like),
            ))
        return query.order_by(DistributionAgency.created_at.desc()).all()
