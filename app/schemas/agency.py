from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator

from app.utils.text_rules import name_error, phone_error


class AgencyStatusEnum(str, Enum):
    ACTIVE = "Active"
    INACTIVE = "Inactive"


def _agency_name(value):
    if value is None:
        return value
    error = name_error(value, "Agency name")
    if error:
        raise ValueError(error)
    return " ".join(value.split())


def _agency_phone(value):
    if value is None:
        return value
    error = phone_error(value)
    if error:
        raise ValueError(error)
    return value.strip()


class AgencyCreate(BaseModel):
    name: str = Field(..., max_length=150)
    contact_phone: str = Field(..., max_length=30)
    contact_email: EmailStr
    commission_rate: float = Field(default=0, ge=0, le=100)

    _name = field_validator("name")(_agency_name)
    _phone = field_validator("contact_phone")(_agency_phone)


class AgencyUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=150)
    contact_phone: Optional[str] = Field(default=None, max_length=30)
    contact_email: Optional[EmailStr] = None
    commission_rate: Optional[float] = Field(default=None, ge=0, le=100)
    status: Optional[AgencyStatusEnum] = None

    _name = field_validator("name")(_agency_name)
    _phone = field_validator("contact_phone")(_agency_phone)


class AgencyResponse(BaseModel):
    id: int
    agency_code: str
    name: str
    contact_phone: str
    contact_email: str
    status: str
    commission_rate: float
    total_users: int
    credentials_configured: bool
    api_key_last4: Optional[str] = None
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class AgencyCredentialsResponse(BaseModel):
    agency_id: str
    api_key: str


class AgencyCreatedResponse(BaseModel):
    agency: AgencyResponse
    api_key: str
