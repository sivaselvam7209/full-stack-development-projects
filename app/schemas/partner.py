import re
from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator
from typing import Optional
from datetime import datetime
from enum import Enum


class RequestStatusEnum(str, Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"

# Request schema for partner application
class PartnerApplicationCreate(BaseModel):
    region: Optional[str] = Field(None, max_length=100)   # optional — removed from form
    agency_name: str = Field(..., min_length=1, max_length=100)
    agency_email: EmailStr
    agency_address: str = Field(..., min_length=10, max_length=255)
    owner_first_name: str = Field(..., min_length=2, max_length=100)
    owner_last_name: str = Field(..., min_length=2, max_length=100)
    owner_email: EmailStr
    state: str = Field(..., min_length=2, max_length=100)
    country: str = Field(..., min_length=1, max_length=100)
    post_code: str = Field(..., min_length=1, max_length=20)
    phone: str = Field(..., min_length=1, max_length=20)
    confirmation: bool = Field(..., description="Must be true to confirm registration")

    @field_validator('country')
    @classmethod
    def validate_country(cls, v):
        if re.search(r'[@#$%^!*+=\[\]{};:"<>?|\\0-9]', v):
            raise ValueError('Country can only contain letters and spaces')
        if len(v.strip()) < 2:
            raise ValueError('Country must be at least 2 characters')
        return v

    @field_validator('agency_name')
    @classmethod
    def validate_agency_name(cls, v):
        if re.search(r'[@#$%^!*+=\[\]{};:"<>?|\\]', v):
            raise ValueError('Agency Name contains invalid characters (no @, #, $, %, etc.)')
        return v

    @field_validator('agency_address')
    @classmethod
    def validate_agency_address(cls, v):
        trimmed = v.strip()
        if not re.search(r'\d', trimmed):
            raise ValueError('Address must include a street/building number')
        if ' ' not in trimmed:
            raise ValueError('Please enter a complete address (e.g., 123 Main Street)')
        if re.search(r'[@#$%^!*+=\[\]{};:"<>?|\\]', trimmed):
            raise ValueError('Address contains invalid characters')
        if re.search(r'(.)\1{4,}', trimmed):
            raise ValueError('Address appears invalid. Please enter a real address.')
        if re.search(r'abcdef|bcdefg|qwerty|asdfgh|zxcvbn', trimmed, re.IGNORECASE):
            raise ValueError('Address appears invalid. Please enter a real address.')
        return v

    @field_validator('owner_first_name', 'owner_last_name')
    @classmethod
    def validate_name_fields(cls, v):
        if re.search(r'[@#$%^!*+=\[\]{};:"<>?|\\]', v) or re.search(r'\d', v):
            raise ValueError('Name can only contain letters, spaces, hyphens, and apostrophes')
        return v

    @field_validator('state')
    @classmethod
    def validate_state(cls, v):
        if re.search(r'[@#$%^!*+=\[\]{};:"<>?|\\0-9]', v):
            raise ValueError('State can only contain letters')
        return v

    @field_validator('confirmation')
    @classmethod
    def check_confirmation(cls, v):
        if not v:
            raise ValueError('You must confirm the registration')
        return v

# Response schema for submitted application
class PartnerApplicationOut(BaseModel):
    id: int
    region: Optional[str] = None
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
    status: RequestStatusEnum
    submitted_at: datetime

    model_config = ConfigDict(from_attributes=True)

# Admin update schema
class PartnerApplicationUpdate(BaseModel):
    status: RequestStatusEnum
