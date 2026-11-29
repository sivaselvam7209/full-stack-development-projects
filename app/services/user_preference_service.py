# app/services/user_preference_service.py
from __future__ import annotations

import json
from typing import Any, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.user_preference import UserPreference
from app.repositories.user_preference_repository import UserPreferenceRepository
from app.schemas.user_preference import (
    UserPreferenceCreate,
    UserPreferenceUpdate,
    UserPreferenceResponse,
)


def _travel_style_to_list(raw: Any) -> Optional[List[str]]:
    """Normalize DB JSON / legacy string values to list[str] without mutating ORM state."""
    if raw is None:
        return None
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(x).strip() for x in parsed if str(x).strip()]
            return [raw.strip()] if raw.strip() else None
        except json.JSONDecodeError:
            return [raw.strip()] if raw.strip() else None
    return [str(raw)] if raw is not None else None


def _to_response(row: UserPreference) -> UserPreferenceResponse:
    return UserPreferenceResponse(
        id=row.id,
        session_id=row.session_id,
        destination_name=row.destination_name,
        cruise_name=row.cruise_name,
        travel_month=row.travel_month,
        duration=row.duration,
        budget=row.budget,
        travel_style=_travel_style_to_list(row.travel_style),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


class UserPreferenceService:
    def __init__(self, db: Session):
        self.db = db
        self.repository = UserPreferenceRepository(db)

    def save_preferences(self, data: UserPreferenceCreate) -> Tuple[UserPreferenceResponse, bool]:
        """
        Create preferences or update if session_id already exists (upsert).
        Returns (response, created) where created is True only on first insert.
        """
        existing = self.repository.get_by_session_id(data.session_id)
        if existing:
            update = UserPreferenceUpdate.model_validate(
                data.model_dump(exclude={"session_id"})
            )
            updated = self.repository.update(existing, update)
            return _to_response(updated), False

        created = self.repository.create(data)
        return _to_response(created), True

    def get_preferences(self, session_id: str) -> Optional[UserPreferenceResponse]:
        row = self.repository.get_by_session_id(session_id)
        if not row:
            return None
        return _to_response(row)

    def update_preferences(
        self, session_id: str, data: UserPreferenceUpdate
    ) -> Optional[UserPreferenceResponse]:
        existing = self.repository.get_by_session_id(session_id)
        if not existing:
            return None
        if not data.model_dump(exclude_unset=True):
            return _to_response(existing)
        updated = self.repository.update(existing, data)
        return _to_response(updated)

    def delete_preferences(self, session_id: str) -> bool:
        existing = self.repository.get_by_session_id(session_id)
        if not existing:
            return False
        self.repository.delete(existing)
        return True
