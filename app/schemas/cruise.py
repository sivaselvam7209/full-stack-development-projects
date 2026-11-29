from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List
from datetime import date
from enum import Enum

class CruiseStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    DISCONTINUED = "discontinued"
    DRAFT = "draft"
    PENDING_APPROVAL = "pending_approval"


class SetStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class set_date(BaseModel):
    start_date: date
    end_date: date

# Image Schemas
class CruiseImageBase(BaseModel):
    image_url: str
    is_primary: bool = False
    caption: Optional[str] = None

class CruiseImageResponse(CruiseImageBase):
    id: int
    cruise_id: int
    
    model_config = ConfigDict(from_attributes=True)

# Cruise Schemas
class CruiseBase(BaseModel):
    name: str = Field(..., min_length=3)
    destination: str = Field(..., min_length=2)
    duration_days: int = Field(..., gt=0)
    duration_nights: int = Field(..., ge=0)
    base_price: float = Field(..., gt=0)
    departure_port: str = Field(..., min_length=2)
    arrival_port: str = Field(..., min_length=2)
    route_type: str
    start_date: date
    end_date: date

class CruiseCreate(CruiseBase):
    description: Optional[str] = None
    max_capacity: Optional[int] = None
    status: CruiseStatus = CruiseStatus.DRAFT

class CruiseUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    destination: Optional[str] = None
    duration_days: Optional[int] = None
    duration_nights: Optional[int] = None
    base_price: Optional[float] = None
    departure_port: Optional[str] = None
    arrival_port: Optional[str] = None
    route_type: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    max_capacity: Optional[int] = None
    status: Optional[CruiseStatus] = None

class CruiseResponse(CruiseBase):
    id: int
    description: Optional[str] = None
    status: str
    max_capacity: Optional[int] = None
    images: List[CruiseImageResponse] = []
    created_at: date
    
    model_config = ConfigDict(from_attributes=True)

class CruiseAvailabilityUpdate(BaseModel):
    is_active: Optional[bool] = None
    status: Optional[CruiseStatus] = None
    sailing_start_date: Optional[date] = None
    sailing_end_date: Optional[date] = None
    capacity: Optional[int] = Field(None, ge=0)
    available_seats: Optional[int] = Field(None, ge=0)


class CruiseAvailabilityResponse(BaseModel):
    id: int
    cruiseName: str
    status: str
    is_active: bool
    sailing_start_date: Optional[date] = None
    sailing_end_date: Optional[date] = None
    capacity: Optional[int] = None
    available_seats: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class VendorCruiseRequest(BaseModel):
    name: str
    destination: str
    duration_days: int
    duration_nights: int
    base_price: float
    departure_port: str
    arrival_port: str
    route_type: str
    start_date: date
    end_date: date
    description: Optional[str] = None
    max_capacity: Optional[int] = None
    images: Optional[List[str]] = None