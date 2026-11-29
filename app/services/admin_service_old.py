from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.repositories.admin_repository import AdminRepository
from app.repositories.cruise_repository import CruiseRepository
from app.repositories.user_repository import UserRepository
from app.core.security import security  # Import the instance

class AdminService:
    def __init__(self, db: Session):
        self.db = db
        self.admin_repo = AdminRepository(db)
        self.cruise_repo = CruiseRepository(db)
        self.user_repo = UserRepository(db)
    
    def get_admin_by_id(self, admin_id: int):
        admin = self.admin_repo.get(admin_id)
        if not admin:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Admin not found"
            )
        return admin
    
    def get_dashboard_summary(self, admin_id: int) -> dict:
        # Verify admin
        self.get_admin_by_id(admin_id)
        
        # Get counts
        total_cruises = len(self.cruise_repo.get_all())
        active_cruises = len(self.cruise_repo.filter_by(status="active"))
        total_vendors = len(self.user_repo.filter_by(role="vendor"))
        total_travelers = len(self.user_repo.filter_by(role="traveler"))
        
        return {
            "total_cruises": total_cruises,
            "active_cruises": active_cruises,
            "total_vendors": total_vendors,
            "total_travelers": total_travelers,
            "pending_approvals": 0
        }
        
    def admin_login_service(self,admin_login):
        pass