# app/api/user_preference_api.py
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.user_preference import (
    UserPreferenceCreate,
    UserPreferenceUpdate,
    UserPreferenceMessageResponse,
)
from app.services.user_preference_service import UserPreferenceService

router = APIRouter(prefix="/api/preferences", tags=["User Preferences"])


def get_service(db: Session = Depends(get_db)) -> UserPreferenceService:
    return UserPreferenceService(db)


@router.post(
    "/",
    response_model=UserPreferenceMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def save_preferences(
    body: UserPreferenceCreate,
    service: UserPreferenceService = Depends(get_service),
):
    """Save preferences; duplicate session_id updates the existing row."""
    try:
        prefs, created = service.save_preferences(body)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    msg = (
        "Preferences created successfully."
        if created
        else "Preferences updated successfully (session already existed)."
    )
    return UserPreferenceMessageResponse(
        message=msg,
        session_id=body.session_id,
        preferences=prefs,
    )


@router.get("/{session_id}", response_model=UserPreferenceMessageResponse)
def get_preferences(session_id: str, service: UserPreferenceService = Depends(get_service)):
    prefs = service.get_preferences(session_id)
    if not prefs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preferences not found")
    return UserPreferenceMessageResponse(
        message="Preferences retrieved successfully.",
        session_id=session_id,
        preferences=prefs,
    )


@router.put("/{session_id}", response_model=UserPreferenceMessageResponse)
def update_preferences(
    session_id: str,
    body: UserPreferenceUpdate,
    service: UserPreferenceService = Depends(get_service),
):
    try:
        prefs = service.update_preferences(session_id, body)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    if not prefs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preferences not found")
    return UserPreferenceMessageResponse(
        message="Preferences updated successfully.",
        session_id=session_id,
        preferences=prefs,
    )


@router.delete("/{session_id}", response_model=UserPreferenceMessageResponse)
def delete_preferences(session_id: str, service: UserPreferenceService = Depends(get_service)):
    deleted = service.delete_preferences(session_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preferences not found")
    return UserPreferenceMessageResponse(
        message="Preferences deleted successfully.",
        session_id=session_id,
        preferences=None,
    )
