from sqlalchemy.orm import Session
from fastapi import HTTPException, status, UploadFile
from app.repositories.user_repository import UserRepository
from app.utils.file_upload import FileUploader
from app.utils.translations import translator
from app.schemas.user import UserUpdate, UserPasswordChange
from app.core.security import security

class UserService:
    def __init__(self, db: Session):
        self.db = db
        self.user_repo = UserRepository(db)
        self.file_uploader = FileUploader()
    
    def get_profile_by_id(self, user_id: int) -> dict:
        """Get user profile by user ID"""
        user = self.user_repo.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        return {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "location": user.location,
            "profile_image": user.profile_image,
            "preferred_language": user.preferred_language,
            "mobile_number": user.mobile_number,
            "is_active": user.is_active,
            "created_at": user.created_at
        }
    
    def update_profile(self, user_id: int, update_data: UserUpdate) -> dict:
        """Update user profile by user ID"""
        user = self.user_repo.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        update_dict = update_data.dict(exclude_unset=True)
        if not update_dict:
            raise HTTPException(status_code=400, detail="No data to update")
        
        updated_user = self.user_repo.update(user_id, **update_dict)
        
        return {
            "message": "Profile updated successfully",
            "user": {
                "full_name": updated_user.full_name,
                "location": updated_user.location,
                "mobile_number": updated_user.mobile_number
            }
        }
    
    def update_profile_image(self, user_id: int, file: UploadFile) -> dict:
        """Update profile image by user ID"""
        user = self.user_repo.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        # Save image
        file_path = self.file_uploader.save_profile_image(file, user_id)
        
        # Update database
        self.user_repo.update_profile_image(user_id, file_path)
        
        return {
            "message": "Profile image updated successfully",
            "profile_image": file_path
        }
    
    def update_language_by_id(self, user_id: int, language: str) -> dict:
        """Update user language preference by user ID"""
        if language not in ["en", "ar"]:
            raise HTTPException(status_code=400, detail="Language must be 'en' or 'ar'")
        
        user = self.user_repo.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        self.user_repo.update_language(user.id, language)
        
        return {
            "message": translator.translate("language_updated", language),
            "preferred_language": language
        }
    
    def change_password(self, user_id: int, password_data: UserPasswordChange) -> dict:
        """Change user password by user ID"""
        user = self.user_repo.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        if not security.verify_password(password_data.current_password, user.password_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect")

        new_hashed = security.hash_password(password_data.new_password)
        self.user_repo.update(user_id, password_hash=new_hashed)

        # Reset expiry timer so the new password doesn't immediately expire
        from datetime import datetime
        user.last_login_at = datetime.utcnow()
        user.password_expiry_notified = False
        user.password_expiry_reminder_sent = False
        user.password_expiry_last_prompted = None
        self.user_repo.db.commit()

        return {"message": "Password changed successfully"}
    
    def delete_account(self, user_id: int) -> dict:
        """Delete user account by user ID"""
        user = self.user_repo.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        # Delete profile image if exists
        if user.profile_image:
            self.file_uploader.delete_file(user.profile_image)
        
        self.user_repo.delete(user_id)
        
        return {"message": "Account deleted successfully"}