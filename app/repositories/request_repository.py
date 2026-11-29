from typing import Optional, List
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_
from app.models.request import CruiseRequest
from app.repositories.base_repository import BaseRepository

class RequestRepository(BaseRepository[CruiseRequest]):
    def __init__(self, db: Session):
        super().__init__(CruiseRequest, db)
    
    # ==================== VENDOR METHODS ====================
    
    def get_vendor_requests(self, vendor_id: int) -> List[CruiseRequest]:
        """Get all requests for a specific vendor"""
        return self.db.query(CruiseRequest)\
            .options(joinedload(CruiseRequest.cruise))\
            .filter(CruiseRequest.vendor_id == vendor_id)\
            .order_by(CruiseRequest.created_at.desc())\
            .all()
    
    def get_vendor_request(self, request_id: int, vendor_id: int) -> Optional[CruiseRequest]:
        """Get specific request for vendor"""
        return self.db.query(CruiseRequest)\
            .options(joinedload(CruiseRequest.cruise))\
            .options(joinedload(CruiseRequest.admin))\
            .filter(and_(
                CruiseRequest.id == request_id,
                CruiseRequest.vendor_id == vendor_id
            )).first()
    
    def create_request(self, vendor_id: int, request_data: dict) -> CruiseRequest:
        """Create a new request"""
        return self.create(vendor_id=vendor_id, **request_data)
    
    # ==================== ADMIN METHODS ====================
    
    def get_pending_requests(self, admin_id: int) -> List[CruiseRequest]:
        """Get all pending requests for admin"""
        return self.db.query(CruiseRequest)\
            .options(joinedload(CruiseRequest.vendor))\
            .options(joinedload(CruiseRequest.cruise))\
            .filter(CruiseRequest.status == "pending")\
            .order_by(CruiseRequest.created_at.asc())\
            .all()
    
    def get_request_detail(self, request_id: int) -> Optional[CruiseRequest]:
        """Get detailed request info for admin"""
        return self.db.query(CruiseRequest)\
            .options(joinedload(CruiseRequest.vendor))\
            .options(joinedload(CruiseRequest.cruise))\
            .options(joinedload(CruiseRequest.admin))\
            .filter(CruiseRequest.id == request_id)\
            .first()
    
    def review_request(self, request_id: int, admin_id: int, 
                      status: str, remark: str, block: bool = False) -> Optional[CruiseRequest]:
        """Admin reviews and updates request status"""
        from datetime import datetime
        return self.update(request_id,
            status=status,
            admin_remark=remark,
            reviewed_by=admin_id,
            reviewed_at=datetime.now(),
            is_blocked=block
        )
    
    def get_vendor_request_count(self, vendor_id: int, days: int = 30) -> int:
        """Get number of requests from vendor in last X days"""
        from datetime import datetime, timedelta
        cutoff = datetime.now() - timedelta(days=days)
        return self.db.query(CruiseRequest)\
            .filter(and_(
                CruiseRequest.vendor_id == vendor_id,
                CruiseRequest.created_at >= cutoff
            )).count()