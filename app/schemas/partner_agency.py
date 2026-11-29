from pydantic import BaseModel, EmailStr, Field, ConfigDict
from enum import Enum
from typing import Optional
from datetime import datetime
from fastapi import Form
 
 
class AgencyRegion(str, Enum):
    DUBAI = "dubai"
    MIAMI = "miami"
 
 
class PartnerAgencyCreate(BaseModel):
    region_name: AgencyRegion
    agency_name: str = Field(..., min_length=2, max_length=150)
    agency_email: EmailStr
    agency_address: str = Field(..., min_length=3, max_length=255)
 
    owner_first_name: str = Field(..., min_length=2, max_length=100)
    owner_last_name: str = Field(..., min_length=1, max_length=100)
    owner_email: EmailStr
 
    state: str = Field(..., min_length=2, max_length=100)
    country: str = Field(..., min_length=2, max_length=100)
    post_code: str = Field(..., min_length=2, max_length=30)
    phone: str = Field(..., min_length=7, max_length=20)
 
    # confirmation_accepted: bool
 
    @classmethod
    def as_form(
        cls,
        region_name: AgencyRegion = Form(..., description="Agency region: dubai or miami"),
        agency_name: str = Form(..., description="Agency name"),
        agency_email: EmailStr = Form(..., description="Agency email"),
        agency_address: str = Form(..., description="Agency address"),
        owner_first_name: str = Form(..., description="Owner first name"),
        owner_last_name: str = Form(..., description="Owner last name"),
        owner_email: EmailStr = Form(..., description="Owner email"),
        state: str = Form(..., description="State"),
        country: str = Form(..., description="Country"),
        post_code: str = Form(..., description="Post code"),
        phone: str = Form(..., description="Phone number"),
        # confirmation_accepted: bool = Form(..., description="Confirm registration"),
    ):
        return cls(
            region_name=region_name,
            agency_name=agency_name,
            agency_email=agency_email,
            agency_address=agency_address,
            owner_first_name=owner_first_name,
            owner_last_name=owner_last_name,
            owner_email=owner_email,
            state=state,
            country=country,
            post_code=post_code,
            phone=phone,
            # confirmation_accepted=confirmation_accepted,
        )
 
 
class PartnerAgencyResponse(BaseModel):
    vendor_id: int
    region_name: AgencyRegion
    agency_name: str
    agency_email: str
    agency_address: str
    owner_first_name: str
    owner_last_name: str
    owner_email: str
    state: str
    country: str
    post_code: str
    phone: str
    confirmation_accepted: str
    request_status: str
    created_at: Optional[datetime] = None
 
    model_config = ConfigDict(from_attributes=True)