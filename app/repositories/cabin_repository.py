from typing import List, Optional
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.models.cabin import Cabin
from app.models.amenity import Amenity
from app.models.cabin_amenities import CabinAmenity
from app.models.deck import Deck
from app.repositories.base_repository import BaseRepository


class CabinRepository(BaseRepository[Cabin]):
    def __init__(self, db: Session):
        super().__init__(Cabin, db)

    def get_by_cruise(self, cruise_id: int) -> List[Cabin]:
        return self.db.query(Cabin).filter(Cabin.cruise_id == cruise_id).all()

    def get_by_type(self, cabin_type: str, cruise_id: int) -> Optional[Cabin]:
        return (
            self.db.query(Cabin)
            .filter(Cabin.cabin_type == cabin_type, Cabin.cruise_id == cruise_id)
            .first()
        )

    # --- Sprint 9A: cabin/amenity/deck builder (admin + partner) ---------

    def get_partner_cabin_details(self, owner_id: int, role: str):
        """One row per cabin owned by this admin/partner, with its deck name
        and a comma-joined list of amenity names. Uses outer joins so a cabin
        with no amenities yet (or with amenities not yet linked) still shows up.
        """
        owner_column = Cabin.admin_id if role == "admin" else Cabin.partner_id
        query = (
            select(
                Cabin.id.label("id"),
                Cabin.cabin_type.label("cabin_type"),
                Deck.name.label("deck"),
                Cabin.capacity.label("capacity"),
                Cabin.status.label("status"),
                Cabin.baseprice.label("baseprice"),
                Cabin.cruise_id.label("cruise_id"),
                func.string_agg(Amenity.name, ", ").label("amenities"),
            )
            .select_from(Cabin)
            .outerjoin(CabinAmenity, CabinAmenity.cabin_id == Cabin.id)
            .outerjoin(Amenity, Amenity.id == CabinAmenity.amenity_id)
            .join(Deck, Deck.id == Cabin.deck_id)
            .where(owner_column == owner_id)
            .group_by(Cabin.id, Cabin.cabin_type, Deck.name, Cabin.capacity, Cabin.status, Cabin.baseprice, Cabin.cruise_id)
        )
        result = self.db.execute(query)
        return result.mappings().all()

    def get_amenities_by_tiers(self, allowed_tiers: List[str]) -> List[Amenity]:
        return (
            self.db.query(Amenity)
            .filter(Amenity.tier.in_(allowed_tiers), Amenity.is_active == True)
            .order_by(Amenity.id)
            .all()
        )

    def deck_check(self, deck_type: str):
        return self.db.query(Deck).filter(Deck.name == deck_type).first()
