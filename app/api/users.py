from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.orm import Session

from app.core.dependencies import get_db
from app.services.user_service import UserService
from app.schemas.user import UserUpdate, UserPasswordChange
from app.schemas.language import LanguageUpdate

router = APIRouter()

@router.get("/{user_id}/profile")
def get_profile(
    user_id: int,
    db: Session = Depends(get_db)
):
    """Get user profile by user ID"""
    service = UserService(db)
    return service.get_profile_by_id(user_id)

@router.put("/{user_id}/profile")
def update_profile(
    user_id: int,
    profile_data: UserUpdate,
    db: Session = Depends(get_db)
):
    """Update user profile by user ID"""
    service = UserService(db)
    return service.update_profile(user_id, profile_data)

@router.post("/{user_id}/profile/image")
def update_profile_image(
    user_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    """Update profile image by user ID"""
    service = UserService(db)
    return service.update_profile_image(user_id, file)

@router.post("/{user_id}/language")
def update_language(
    user_id: int,
    lang_data: LanguageUpdate,
    db: Session = Depends(get_db)
):
    """Update user language preference by user ID"""
    service = UserService(db)
    return service.update_language_by_id(user_id, lang_data.language)

@router.post("/{user_id}/change-password")
def change_password(
    user_id: int,
    password_data: UserPasswordChange,
    db: Session = Depends(get_db)
):
    """Change user password by user ID"""
    service = UserService(db)
    return service.change_password(user_id, password_data)

@router.delete("/{user_id}/account")
def delete_account(
    user_id: int,
    db: Session = Depends(get_db)
):
    """Delete user account by user ID"""
    service = UserService(db)
    return service.delete_account(user_id)