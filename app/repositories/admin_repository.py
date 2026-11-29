from typing import Optional
from sqlalchemy.orm import Session
from app.models.admin import Admin
from app.repositories.base_repository import BaseRepository

class AdminRepository(BaseRepository[Admin]):
    def __init__(self, db: Session):
        super().__init__(Admin, db)
    
    def get_by_email(self, email: str) -> Optional[Admin]:
        return self.get_by(email=email)