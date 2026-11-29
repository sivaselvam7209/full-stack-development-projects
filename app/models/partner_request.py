from sqlalchemy import Column, String, Integer, Enum, DateTime, Text, Boolean, ForeignKey
from sqlalchemy.sql import func
from app.models.base import BaseModel
import enum

class RequestStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"

# app/models/partner_request.py

class PartnerRequest(BaseModel):
    __tablename__ = "partner_requests"

    region = Column(String(100), nullable=True)   # optional — removed from partner form
 
    agency_name = Column(String(255), nullable=False)
    agency_email = Column(String(255), nullable=False)
    agency_address = Column(Text, nullable=False)
 
    owner_first_name = Column(String(100), nullable=False)
    owner_last_name = Column(String(100), nullable=False)
    owner_email = Column(String(255), nullable=False)
 
    state = Column(String(100), nullable=False)
    country = Column(String(100), nullable=False)
    post_code = Column(String(20), nullable=False)
    phone = Column(String(20), nullable=False)
 
    confirmation = Column(Boolean, nullable=False, default=False)
 
    status = Column(Enum(RequestStatus), default=RequestStatus.PENDING)
 
    reviewed_by_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
 
    submitted_at = Column(DateTime(timezone=True), server_default=func.now())
    temp_password = Column(String(20), nullable=True)
