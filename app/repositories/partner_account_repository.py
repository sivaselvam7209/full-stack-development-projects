from typing import List, Optional

from sqlalchemy.orm import Session

from app.models.partner_account import PartnerAccount
from app.repositories.base_repository import BaseRepository


class PartnerAccountRepository(BaseRepository[PartnerAccount]):
    def __init__(self, db: Session):
        super().__init__(PartnerAccount, db)

    def list_for_partner(self, partner_id: int) -> List[PartnerAccount]:
        return (
            self.db.query(PartnerAccount)
            .filter(PartnerAccount.partner_id == partner_id)
            .order_by(PartnerAccount.is_primary.desc(), PartnerAccount.created_at.asc())
            .all()
        )

    def get_for_partner(self, partner_id: int, account_id: int) -> Optional[PartnerAccount]:
        return (
            self.db.query(PartnerAccount)
            .filter(PartnerAccount.id == account_id, PartnerAccount.partner_id == partner_id)
            .first()
        )

    def get_primary(self, partner_id: int) -> Optional[PartnerAccount]:
        return (
            self.db.query(PartnerAccount)
            .filter(PartnerAccount.partner_id == partner_id)
            .order_by(PartnerAccount.is_primary.desc(), PartnerAccount.created_at.asc())
            .first()
        )

    def clear_primary(self, partner_id: int, except_id: Optional[int] = None) -> None:
        q = self.db.query(PartnerAccount).filter(
            PartnerAccount.partner_id == partner_id, PartnerAccount.is_primary.is_(True)
        )
        if except_id is not None:
            q = q.filter(PartnerAccount.id != except_id)
        q.update({PartnerAccount.is_primary: False}, synchronize_session=False)
