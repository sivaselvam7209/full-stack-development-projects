from sqlalchemy import Column, Integer, String, ForeignKey, Text, Enum, JSON, DateTime, Boolean, Float  # Add Float here
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.models.base import BaseModel
import enum

class RequestType(str, enum.Enum):
    ADD_CRUISE = "add_cruise"
    UPDATE_CRUISE = "update_cruise"
    DELETE_CRUISE = "delete_cruise"
    # PARTNER_REGISTRATION = "PARTNER_REGISTRATION"

class RequestStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    BLOCKED = "blocked"

class CruiseRequest(BaseModel):
    __tablename__ = "cruise_requests"
    __table_args__ = {'extend_existing': True}
    
    vendor_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    request_type = Column(Enum(RequestType), nullable=False)
    cruise_id = Column(Integer, ForeignKey("cruises.id"), nullable=True)
    
    # Cruise details (for add/update)
    cruise_name = Column(String(200), nullable=True)
    cruise_description = Column(Text, nullable=True)
    cruise_destination = Column(String(100), nullable=True)
    cruise_duration_days = Column(Integer, nullable=True)
    cruise_duration_nights = Column(Integer, nullable=True)
    cruise_base_price = Column(Float, nullable=True)  # Now Float is imported
    cruise_currency = Column(String(10), default="EGP")
    cruise_departure_port = Column(String(100), nullable=True)
    cruise_arrival_port = Column(String(100), nullable=True)
    cruise_route_type = Column(String(50), nullable=True)
    cruise_start_date = Column(DateTime, nullable=True)
    cruise_end_date = Column(DateTime, nullable=True)
    cruise_max_capacity = Column(Integer, nullable=True)
    
    # Images (store as JSON array of paths)
    cruise_images = Column(JSON, nullable=True)
    
    # Request details
    description = Column(Text, nullable=True)
    status = Column(Enum(RequestStatus), default=RequestStatus.PENDING)
    admin_remark = Column(Text, nullable=True)
    is_blocked = Column(Boolean, default=False)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_by = Column(Integer, ForeignKey("admins.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
    
    # Relationships
    vendor = relationship("User", foreign_keys=[vendor_id], back_populates="cruise_requests")
    cruise = relationship("Cruise", foreign_keys=[cruise_id])
    admin = relationship("Admin", foreign_keys=[reviewed_by])
    # partner=relationship("partner_agencies",foreign_keys=)
    # partner_agency=relationship("PartnerAgency",back_populates="cruise_request")