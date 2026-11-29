from pydantic import BaseModel, Field, ConfigDict, model_validator
from datetime import datetime
from typing import Optional, List
from enum import Enum
from fastapi import HTTPException
import re


class CruiseMasterStatusEnum(str, Enum):
    ACTIVE = "Active"
    INACTIVE = "Inactive"


def _extract_field(data, field_name: str):
    if data is None:
        return None
    if isinstance(data, dict):
        return data.get(field_name)
    return getattr(data, field_name, None)


def _validate(name: Optional[str], code: Optional[str]):
    errors = []
    if name is not None:
        name = name.strip()
        # Allow letters, numbers and spaces — but must have at least one letter
        if not re.fullmatch(r"[A-Za-z0-9 ]+", name):
            errors.append("Cruise name can only contain letters, numbers and spaces")
        elif not re.search(r"[A-Za-z]", name):
            errors.append("Cruise name must contain at least one letter (not numbers only)")
    if code is not None:
        code = code.strip()
        if not re.fullmatch(r"[A-Za-z0-9\s-]+", code):
            errors.append("Cruise code must contain only letters, numbers, spaces, and hyphens")
    if errors:
        raise HTTPException(status_code=422, detail=", ".join(errors))


class CruiseMasterBase(BaseModel):
    cruise_name: str = Field(..., min_length=1, max_length=255)
    listing_cruise_name: Optional[str] = Field(None, max_length=255)
    cruise_code: str = Field(..., min_length=1, max_length=50)
    status: CruiseMasterStatusEnum = CruiseMasterStatusEnum.ACTIVE

    @model_validator(mode="before")
    @classmethod
    def validate_all(cls, data):
        _validate(_extract_field(data, "cruise_name"), _extract_field(data, "cruise_code"))
        return data


class CruiseMasterCreate(CruiseMasterBase):
    pass


class CruiseMasterUpdate(BaseModel):
    cruise_name: Optional[str] = Field(None, min_length=1, max_length=255)
    listing_cruise_name: Optional[str] = Field(None, max_length=255)
    cruise_code: Optional[str] = Field(None, min_length=1, max_length=50)
    status: Optional[CruiseMasterStatusEnum] = None

    @model_validator(mode="before")
    @classmethod
    def validate_all(cls, data):
        _validate(_extract_field(data, "cruise_name"), _extract_field(data, "cruise_code"))
        return data


class CruiseMasterInDB(CruiseMasterBase):
    id: int
    listing_cruise_name: Optional[str] = None
    admin_id: Optional[int] = None
    partner_id: Optional[int] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
