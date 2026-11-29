# app/repositories/user_preference_repository.py
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.models.user_preference import UserPreference
from app.schemas.user_preference import UserPreferenceCreate, UserPreferenceUpdate


class UserPreferenceRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_session_id(self, session_id: str) -> Optional[UserPreference]:
        return (
            self.db.query(UserPreference)
            .filter(UserPreference.session_id == session_id)
            .first()
        )

    def create(self, data: UserPreferenceCreate) -> UserPreference:
        row = UserPreference(
            session_id=data.session_id,
            destination_name=data.destination_name,
            cruise_name=data.cruise_name,
            travel_month=data.travel_month,
            duration=data.duration,
            budget=data.budget,
            travel_style=data.travel_style,
        )
        self.db.add(row)
        self.db.commit()
        self.db.refresh(row)
        return row

    def update(self, existing: UserPreference, data: UserPreferenceUpdate) -> UserPreference:
        payload = data.model_dump(exclude_unset=True)
        for key, value in payload.items():
            setattr(existing, key, value)
        # Explicit touch so ORM always marks row dirty; complements BaseModel onupdate
        existing.updated_at = datetime.now(timezone.utc)
        self.db.add(existing)
        self.db.commit()
        self.db.refresh(existing)
        return existing

    def delete(self, existing: UserPreference) -> None:
        self.db.delete(existing)
        self.db.commit()
