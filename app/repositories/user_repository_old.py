from typing import Optional
from sqlalchemy.orm import Session
from app.models.user import User
from app.repositories.base_repository import BaseRepository

class UserRepository(BaseRepository[User]):
    def __init__(self, db: Session):
        super().__init__(User, db)
    
    def get_by_email(self, email: str) -> Optional[User]:
        # Case-insensitive: emails in DB may have been stored in mixed case
        # (e.g. from partner creation), so always compare lowercase.
        return (
            self.db.query(User)
            .filter(User.email.ilike(email.strip()))
            .first()
        )
    def get_by_phone(self,phone:str):
        return self.get_by(mobile_number=phone)
    def update_language(self, user_id: int, language: str) -> Optional[User]:
        return self.update(user_id, preferred_language=language)
    
    def update_profile_image(self, user_id: int, image_path: str) -> Optional[User]:
        return self.update(user_id, profile_image=image_path)