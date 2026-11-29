from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.repositories.admin_repository import AdminRepository
from app.repositories.cruise_repository import CruiseRepository
from app.repositories.user_repository import UserRepository
from app.core.security import security  # Import the instance
from calendar import month_name
from datetime import datetime, timezone

from app.schemas.dashboard import TravelerActivityPeriod, TravelerActivityResponse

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

    def get_traveler_activity(self, year: int, month: int) -> TravelerActivityResponse:
        """Active travelers have a current password; inactive ones let it expire
        and haven't reset it — as of now for this month, as of the month's end
        for a past month (password_expiry_service sets the expiry period)."""
        from app.services.password_expiry_service import PASSWORD_EXPIRES_AFTER

        next_period_start = (
            datetime(year + 1, 1, 1, tzinfo=timezone.utc)
            if month == 12
            else datetime(year, month + 1, 1, tzinfo=timezone.utc)
        )
        as_of = min(datetime.now(timezone.utc), next_period_start).replace(tzinfo=None)
        total, active = self.user_repo.count_travelers_by_password_status(as_of, PASSWORD_EXPIRES_AFTER)
        inactive = total - active
        active_percentage = round(active / total * 100, 1) if total else 0.0
        inactive_percentage = round(100.0 - active_percentage, 1) if total else 0.0
        return TravelerActivityResponse(
            period=TravelerActivityPeriod(
                year=year,
                month=month,
                month_name=month_name[month],
            ),
            total_travelers=total,
            active_travelers=active,
            inactive_travelers=inactive,
            active_percentage=active_percentage,
            inactive_percentage=inactive_percentage,
        )
    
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
