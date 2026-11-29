from sqlalchemy import and_
from datetime import date
from typing import Optional

from app.models.price_override import PriceOverride
from app.repositories.base_repository import BaseRepository


class PriceOverrideRepository(BaseRepository[PriceOverride]):
    def __init__(self, db):
        super().__init__(PriceOverride, db)

    def get_active_for_cruise(self, cruise_id: int) -> Optional[PriceOverride]:
        today = date.today()
        return (
            self.db.query(PriceOverride)
            .filter(
                and_(
                    PriceOverride.cruise_id == cruise_id,
                    PriceOverride.is_active == True,
                    PriceOverride.start_date <= today,
                    PriceOverride.end_date >= today,
                )
            )
            .order_by(PriceOverride.created_at.desc())
            .first()
        )

    def get_any_for_cruise(self, cruise_id: int) -> Optional[PriceOverride]:
        return (
            self.db.query(PriceOverride)
            .filter(PriceOverride.cruise_id == cruise_id)
            .order_by(PriceOverride.created_at.desc())
            .first()
        )
