from pydantic import BaseModel, ConfigDict, Field
from typing import Optional, List
from datetime import datetime
from enum import Enum

class RequestType(str, Enum):
    ADD_CRUISE = "add_cruise"
    UPDATE_CRUISE = "update_cruise"
    DELETE_CRUISE = "delete_cruise"
    PARTNER_REGISTRATION = "PARTNER_REGISTRATION"

class RequestStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    BLOCKED = "blocked"

# ==================== ADD THIS MISSING SCHEMA ====================

class RequestReview(BaseModel):
    """Schema for admin to review a request"""
    status: RequestStatus
    admin_remark: str
    block_vendor: bool = False

# ==================== VENDOR REQUEST SCHEMAS (Form Data) ====================

class AddCruiseRequestForm:
    """
    Form data for adding a cruise request
    Note: This is not a Pydantic model but a helper for form data
    """
    def __init__(
        self,
        name: str,
        description: str,
        destination: str,
        duration_days: int,
        duration_nights: int,
        base_price: float,
        departure_port: str,
        arrival_port: str,
        route_type: str,
        start_date: str,
        end_date: str,
        max_capacity: Optional[int] = None,
        currency: str = "EGP",
        reason: str = ""
    ):
        self.name = name
        self.description = description
        self.destination = destination
        self.duration_days = duration_days
        self.duration_nights = duration_nights
        self.base_price = base_price
        self.currency = currency
        self.departure_port = departure_port
        self.arrival_port = arrival_port
        self.route_type = route_type
        self.start_date = start_date
        self.end_date = end_date
        self.max_capacity = max_capacity
        self.reason = reason

class UpdateCruiseRequestForm:
    """Form data for updating a cruise request"""
    def __init__(
        self,
        cruise_id: int,
        reason: str,
        name: Optional[str] = None,
        description: Optional[str] = None,
        destination: Optional[str] = None,
        duration_days: Optional[int] = None,
        duration_nights: Optional[int] = None,
        base_price: Optional[float] = None,
        departure_port: Optional[str] = None,
        arrival_port: Optional[str] = None,
        route_type: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        max_capacity: Optional[int] = None
    ):
        self.cruise_id = cruise_id
        self.reason = reason
        self.name = name
        self.description = description
        self.destination = destination
        self.duration_days = duration_days
        self.duration_nights = duration_nights
        self.base_price = base_price
        self.departure_port = departure_port
        self.arrival_port = arrival_port
        self.route_type = route_type
        self.start_date = start_date
        self.end_date = end_date
        self.max_capacity = max_capacity

class DeleteCruiseRequestForm:
    """Form data for deleting a cruise request"""
    def __init__(self, cruise_id: int, reason: str):
        self.cruise_id = cruise_id
        self.reason = reason

# ==================== RESPONSE SCHEMAS ====================

class CruiseImageResponse(BaseModel):
    id: int
    image_url: str
    is_primary: bool
    
    model_config = ConfigDict(from_attributes=True)

class VendorRequestResponse(BaseModel):
    id: int
    request_type: str
    cruise_name: Optional[str] = None
    cruise_destination: Optional[str] = None
    cruise_duration_days: Optional[int] = None
    cruise_base_price: Optional[float] = None
    cruise_start_date: Optional[datetime] = None
    cruise_images: Optional[List[str]] = None
    status: str
    description: Optional[str] = None
    admin_remark: Optional[str] = None
    created_at: datetime
    reviewed_at: Optional[datetime] = None
    
    model_config = ConfigDict(from_attributes=True)

class AdminRequestDetailResponse(BaseModel):
    id: int
    vendor_id: int
    vendor_name: str
    vendor_email: str
    request_type: str
    cruise_id: Optional[int] = None
    
    # Cruise details
    cruise_name: Optional[str] = None
    cruise_description: Optional[str] = None
    cruise_destination: Optional[str] = None
    cruise_duration_days: Optional[int] = None
    cruise_duration_nights: Optional[int] = None
    cruise_base_price: Optional[float] = None
    cruise_currency: str = "EGP"
    cruise_departure_port: Optional[str] = None
    cruise_arrival_port: Optional[str] = None
    cruise_route_type: Optional[str] = None
    cruise_start_date: Optional[datetime] = None
    cruise_end_date: Optional[datetime] = None
    cruise_max_capacity: Optional[int] = None
    cruise_images: Optional[List[str]] = None
    
    description: Optional[str] = None
    status: str
    admin_remark: Optional[str] = None
    created_at: datetime
    reviewed_at: Optional[datetime] = None
    is_blocked: bool
    
    model_config = ConfigDict(from_attributes=True)

    