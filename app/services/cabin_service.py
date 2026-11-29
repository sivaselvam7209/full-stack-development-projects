from sqlalchemy.orm import Session
from app.repositories.cabin_repository import CabinRepository
from app.schemas.cabin import CabinCreate, CabinUpdate


class CabinService:
    def __init__(self, db: Session):
        self.repo = CabinRepository(db)

    def create(self, data: CabinCreate):
        return self.repo.create(**data.model_dump())

    def get_by_id(self, cabin_id: int):
        return self.repo.get(cabin_id)

    def get_by_cruise(self, cruise_id: int):
        return self.repo.get_by_cruise(cruise_id)

    def update(self, cabin_id: int, data: CabinUpdate):
        return self.repo.update(cabin_id, **data.model_dump(exclude_unset=True))

    def delete(self, cabin_id: int):
        return self.repo.delete(cabin_id)
