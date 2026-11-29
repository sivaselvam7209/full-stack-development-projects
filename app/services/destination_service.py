from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from app.schemas.destination import DestinationCreate, DestinationUpdate
from app.repositories.base_repository import BaseRepository
from app.models.destination import Destination
from app.utils.ar_translate import translate_to_arabic


def _cascade_mappings_inactive(db: Session, destination_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.destination_id == destination_id, CruiseMapping.is_active == True
    ).all():
        m.is_active = False


def _cascade_mappings_reactivate(db: Session, destination_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.destination_id == destination_id, CruiseMapping.is_active == False
    ).all():
        m.is_active = True



class DestinationService:
    def __init__(self, db: Session):
        self.db = db
        self.base = BaseRepository(Destination, db)

    def get_all(self):
        return self.db.query(Destination).filter(
            (Destination.is_deleted == False) | (Destination.is_deleted == None)
        ).all()

    def get_by_id(self, destination_id: int):
        destination = self.base.get(destination_id)
        if not destination:
            raise HTTPException(status_code=404, detail="Destination not found")
        return destination

    def _check_code_free(self, code, exclude_id=None):
        """A destination code belongs to one destination on the list (active or
        inactive; any letter case). A deleted destination frees its code."""
        code = (code or "").strip()
        if not code:
            return
        owner_q = self.db.query(Destination).filter(
            func.lower(func.trim(Destination.code)) == code.lower(),
            (Destination.is_deleted == False) | (Destination.is_deleted == None),  # noqa: E712
        )
        if exclude_id is not None:
            owner_q = owner_q.filter(Destination.id != exclude_id)
        owner = owner_q.first()
        if owner:
            label = f"{owner.name} ({owner.cruise_name})" if owner.cruise_name else owner.name
            raise HTTPException(status_code=409, detail=f"Destination code '{code}' is already used by {label}")

    def create(self, destination_data: DestinationCreate):
        cruise_name = destination_data.cruise_name or None

        # Uniqueness: (name, cruise_name) pair must not already be active and not deleted
        existing_q = self.db.query(Destination).filter(
            Destination.name == destination_data.name,
            Destination.is_active == True,
            (Destination.is_deleted == False) | (Destination.is_deleted == None),
        )
        if cruise_name:
            existing_q = existing_q.filter(Destination.cruise_name == cruise_name)
        else:
            existing_q = existing_q.filter(Destination.cruise_name == None)

        if existing_q.first():
            label = f"'{destination_data.name}' ({cruise_name})" if cruise_name else f"'{destination_data.name}'"
            raise HTTPException(status_code=409, detail=f"Destination {label} already exists")

        # Reuse the soft-deleted OR inactive row (same name + cruise_name) if one
        # exists — with the status the admin chose, not always Active
        inactive_q = self.db.query(Destination).filter(
            Destination.name == destination_data.name,
        ).filter(
            (Destination.is_active == False) | (Destination.is_deleted == True)
        )
        if cruise_name:
            inactive_q = inactive_q.filter(Destination.cruise_name == cruise_name)
        else:
            inactive_q = inactive_q.filter(Destination.cruise_name == None)

        inactive = inactive_q.first()
        self._check_code_free(
            destination_data.code or (inactive.code if inactive else None),
            exclude_id=inactive.id if inactive else None,
        )
        if inactive:
            was_inactive = not inactive.is_deleted  # still listed, just switched off
            inactive.is_active  = destination_data.is_active
            inactive.is_deleted = False
            # Same as switching it to Active in the edit form: its cruise mappings
            # come back too (a deleted destination's mappings were removed)
            if was_inactive and destination_data.is_active:
                _cascade_mappings_reactivate(self.db, inactive.id)
            inactive.code = destination_data.code or inactive.code
            if not inactive.name_ar:
                inactive.name_ar = translate_to_arabic(destination_data.name)
            if not inactive.cruise_name_ar and inactive.cruise_name:
                inactive.cruise_name_ar = translate_to_arabic(inactive.cruise_name)
            self.db.commit()
            self.db.refresh(inactive)
            return inactive

        try:
            record = self.base.create(**destination_data.dict())
            ar = translate_to_arabic(destination_data.name)
            if ar:
                record.name_ar = ar
            if record.cruise_name:
                c_ar = translate_to_arabic(record.cruise_name)
                if c_ar:
                    record.cruise_name_ar = c_ar
            if ar or record.cruise_name_ar:
                self.db.commit()
                self.db.refresh(record)
            return record
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(status_code=409, detail=f"Destination '{destination_data.name}' already exists")

    def update(self, destination_id: int, update_data: DestinationUpdate):
        destination = self.base.get(destination_id)
        if not destination:
            raise HTTPException(status_code=404, detail="Destination not found")
        if update_data.code is not None:
            self._check_code_free(update_data.code, exclude_id=destination_id)
        updated = self.base.update(destination_id, **update_data.dict(exclude_none=True))
        if not updated:
            raise HTTPException(status_code=404, detail="Destination update failed")
        needs_commit = False
        # Re-translate if name changed
        if update_data.name:
            ar = translate_to_arabic(update_data.name)
            if ar:
                updated.name_ar = ar
                needs_commit = True

        if update_data.cruise_name:
            c_ar = translate_to_arabic(update_data.cruise_name)
            if c_ar:
                updated.cruise_name_ar = c_ar
                needs_commit = True

        if needs_commit:
            self.db.commit()
            self.db.refresh(updated)
        # Cascade active/inactive state to related cruise_mappings
        if update_data.is_active is False:
            _cascade_mappings_inactive(self.db, destination_id)
            self.db.commit()
        elif update_data.is_active is True:
            _cascade_mappings_reactivate(self.db, destination_id)
            self.db.commit()
        return updated

    def delete(self, destination_id: int):
        destination = self.db.query(Destination).filter(Destination.id == destination_id).first()
        if not destination:
            raise HTTPException(status_code=404, detail="Destination not found")
        destination.is_deleted = True
        destination.is_active = False

        # Cascade: delete cruise_mappings that reference this destination
        from app.models.cruise_mapping import CruiseMapping
        self.db.query(CruiseMapping).filter(
            CruiseMapping.destination_id == destination_id
        ).delete(synchronize_session=False)

        self.db.commit()
        return {"message": "Destination deleted successfully"}
