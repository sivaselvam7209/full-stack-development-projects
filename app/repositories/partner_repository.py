from typing import Optional
from sqlalchemy.orm import Session
from app.models.partner_request import PartnerRequest 
from app.repositories.base_repository import BaseRepository

class PartnerRepository(BaseRepository[PartnerRequest]):
     def __init__(self, db: Session):
        super().__init__(PartnerRequest, db)
    
     def get_by_id(self,request_id:int):
         return self.db.query(PartnerRequest).filter(PartnerRequest.id==request_id).first()
      
     def get_by_agency_email(self, email: str) -> Optional[PartnerRequest]:
        return self.db.query(PartnerRequest).filter(
            PartnerRequest.agency_email == email
        ).first()
 
     def get_pending_by_email(self, email: str) -> Optional[PartnerRequest]:
        return self.db.query(PartnerRequest).filter(
            PartnerRequest.agency_email == email,
            PartnerRequest.status.in_(["pending", "approved"])
        ).first()

     def get_pending_by_owner_email(self, email: str) -> Optional[PartnerRequest]:
        return self.db.query(PartnerRequest).filter(
            PartnerRequest.owner_email == email,
            PartnerRequest.status.in_(["pending", "approved"])
        ).first()
        
     def create(self, partner_request: PartnerRequest) -> PartnerRequest:
        self.db.add(partner_request)
        self.db.commit()
        self.db.refresh(partner_request)
        return partner_request
 
     def update(self, partner_request: PartnerRequest) -> PartnerRequest:
        self.db.commit()
        self.db.refresh(partner_request)
        return partner_request
     