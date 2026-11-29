from typing import Optional, List
from sqlalchemy.orm import Session, joinedload
from datetime import date

from app.models.cruise import Cruise
from app.models.cruise_image import CruiseImage
from app.repositories.base_repository import BaseRepository


class CruiseRepository(BaseRepository[Cruise]):

    def __init__(self, db: Session):
        super().__init__(Cruise, db)

    # Get all cruises
    def get_all(self) -> List[Cruise]:
        return (
            self.db.query(Cruise)
            .options(joinedload(Cruise.images))
            .all()
        )

    # Get cruise with images
    def get_with_images(self, cruise_id: int) -> Optional[Cruise]:
        return (
            self.db.query(Cruise)
            .options(joinedload(Cruise.images))
            .filter(Cruise.id == cruise_id)
            .first()
        )

    # Get vendor cruises WITH images
    def get_vendor_cruises(self, vendor_id: int) -> List[Cruise]:
        return (
            self.db.query(Cruise)
            .options(joinedload(Cruise.images))
            .filter(Cruise.vendor_id == vendor_id)
            .all()
        )

    # Get active cruises
    def get_active_cruises(self) -> List[Cruise]:
        from app.models.cruise import CruiseStatusEnum
        return (
            self.db.query(Cruise)
            .options(joinedload(Cruise.images))
            .filter(Cruise.Status == CruiseStatusEnum.ACTIVE, Cruise.is_deleted == False)
            .all()
        )

    # Search cruises
    def search_cruises(
        self,
        destination: Optional[str] = None,
        start_date: Optional[date] = None,
        max_price: Optional[float] = None
    ) -> List[Cruise]:
        from sqlalchemy import or_
        from app.models.cruise import CruiseStatusEnum
        from app.models.commission_rule import CommissionRule

        query = (
            self.db.query(Cruise)
            .options(joinedload(Cruise.images))
            .filter(Cruise.Status == CruiseStatusEnum.ACTIVE, Cruise.is_deleted == False)
        )

        if destination:
            query = query.filter(Cruise.Destination.ilike(f"%{destination}%"))

        # A partner cruise only appears once the admin has set a real commission for
        # it (CommissionRule.is_configured) — admin-owned cruises (partner_id NULL)
        # are unaffected since they don't go through this approval flow.
        unconfigured_cruise_ids = self.db.query(CommissionRule.cruise_id).filter(
            CommissionRule.cruise_id.isnot(None),
            CommissionRule.is_configured == False,  # noqa: E712
        )
        query = query.filter(
            or_(Cruise.partner_id.is_(None), ~Cruise.id.in_(unconfigured_cruise_ids))
        )

        return query.all()

    # Update cruise status
    def update_status(self, cruise_id: int, status: str) -> Optional[Cruise]:
        return self.update(cruise_id, status=status)

    # Add cruise image
    def add_image(self, cruise_id: int, image_data: dict) -> CruiseImage:

        image = CruiseImage(
            cruise_id=cruise_id,
            **image_data
        )

        self.db.add(image)
        self.db.commit()
        self.db.refresh(image)

        return image

    # Remove cruise image
    def remove_image(self, image_id: int) -> bool:

        image = (
            self.db.query(CruiseImage)
            .filter(CruiseImage.id == image_id)
            .first()
        )

        if image:
            self.db.delete(image)
            self.db.commit()
            return True

        return False