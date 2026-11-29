from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, status
from app.utils.ar_translate import translate_to_arabic


def _cascade_mappings_inactive(db: Session, travel_style_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.travel_style_id == travel_style_id, CruiseMapping.is_active == True
    ).all():
        m.is_active = False


def _cascade_mappings_reactivate(db: Session, travel_style_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.travel_style_id == travel_style_id, CruiseMapping.is_active == False
    ).all():
        m.is_active = True


def _cascade_mappings_delete(db: Session, travel_style_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.travel_style_id == travel_style_id
    ).all():
        db.delete(m)

from app.models.travel_style import TravelStyle
from app.schemas.travel_style import (
    TravelStyleCreate,
    TravelStyleUpdate,
    TravelStyleResponse,
    TravelStyleStatusUpdate,
)


class TravelStyleService:
    def __init__(self, db: Session):
        self.db = db

    def _check_duplicate(self, name: str, exclude_id: Optional[int] = None) -> None:
        # Only check among active records — inactive/deleted ones allow name reuse
        query = self.db.query(TravelStyle).filter(
            func.lower(TravelStyle.name) == name.strip().lower(),
            TravelStyle.is_active == True,
        )
        if exclude_id:
            query = query.filter(TravelStyle.id != exclude_id)
        if query.first():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Travel style '{name.strip()}' already exists",
            )

    def get_all(self, skip: int = 0, limit: int = 100, is_active: Optional[bool] = None) -> List[TravelStyleResponse]:
        query = self.db.query(TravelStyle).filter(
            (TravelStyle.is_deleted == False) | (TravelStyle.is_deleted == None)
        )
        if is_active is not None:
            query = query.filter(TravelStyle.is_active == is_active)
        return [TravelStyleResponse.model_validate(s) for s in query.offset(skip).limit(limit).all()]

    def get_active(self) -> List[TravelStyleResponse]:
        styles = self.db.query(TravelStyle).filter(
            TravelStyle.is_active == True,
            (TravelStyle.is_deleted == False) | (TravelStyle.is_deleted == None)
        ).all()
        return [TravelStyleResponse.model_validate(s) for s in styles]

    def get_by_id(self, style_id: int) -> TravelStyleResponse:
        style = self.db.query(TravelStyle).filter(TravelStyle.id == style_id).first()
        if not style:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Travel style with ID {style_id} not found")
        return TravelStyleResponse.model_validate(style)

    def create(self, data: TravelStyleCreate) -> TravelStyleResponse:
        self._check_duplicate(data.name)

        # If an inactive record with the same name exists, reactivate it
        existing = self.db.query(TravelStyle).filter(
            func.lower(TravelStyle.name) == data.name.strip().lower()
        ).first()
        if existing and not existing.is_active:
            existing.is_active  = True
            existing.is_deleted = False  # clear soft-delete so it appears in list
            existing.description = data.description or data.name.strip()
            if data.icon:
                existing.icon = data.icon
            if not existing.name_ar:
                existing.name_ar = translate_to_arabic(data.name.strip())
            self.db.commit()
            self.db.refresh(existing)
            return TravelStyleResponse.model_validate(existing)

        try:
            style = TravelStyle(
                name=data.name.strip(),
                name_ar=translate_to_arabic(data.name.strip()),
                description=data.description or data.name.strip(),
                icon=data.icon,
                is_active=data.is_active,
            )
            self.db.add(style)
            self.db.commit()
            self.db.refresh(style)
            return TravelStyleResponse.model_validate(style)
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Travel style '{data.name.strip()}' already exists"
            )

    def update(self, style_id: int, data: TravelStyleUpdate) -> TravelStyleResponse:
        style = self.db.query(TravelStyle).filter(TravelStyle.id == style_id).first()
        if not style:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Travel style with ID {style_id} not found")
        if data.name and data.name.strip().lower() != style.name.lower():
            self._check_duplicate(data.name, exclude_id=style_id)
        update_dict = data.model_dump(exclude_unset=True)
        if "name" in update_dict:
            update_dict["name"] = update_dict["name"].strip()
            # Re-translate when name changes
            ar = translate_to_arabic(update_dict["name"])
            if ar:
                update_dict["name_ar"] = ar
        for key, value in update_dict.items():
            setattr(style, key, value)
        # Cascade active/inactive state to related cruise_mappings
        if update_dict.get("is_active") is False:
            _cascade_mappings_inactive(self.db, style_id)
        elif update_dict.get("is_active") is True:
            _cascade_mappings_reactivate(self.db, style_id)
        self.db.commit()
        self.db.refresh(style)
        return TravelStyleResponse.model_validate(style)

    def toggle_status(self, style_id: int, data: TravelStyleStatusUpdate) -> TravelStyleResponse:
        style = self.db.query(TravelStyle).filter(TravelStyle.id == style_id).first()
        if not style:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Travel style with ID {style_id} not found")
        style.is_active = data.is_active
        # Cascade active/inactive state to related cruise_mappings
        if not data.is_active:
            _cascade_mappings_inactive(self.db, style_id)
        else:
            _cascade_mappings_reactivate(self.db, style_id)
        self.db.commit()
        self.db.refresh(style)
        return TravelStyleResponse.model_validate(style)

    def delete(self, style_id: int) -> None:
        style = self.db.query(TravelStyle).filter(TravelStyle.id == style_id).first()
        if not style:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Travel style with ID {style_id} not found")
        style.is_deleted = True
        style.is_active = False
        # Cascade: delete all cruise_mappings that used this travel style
        _cascade_mappings_delete(self.db, style_id)
        self.db.commit()
