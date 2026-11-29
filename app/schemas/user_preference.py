# app/schemas/user_preference.py
from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class UserPreferenceCreate(BaseModel):
    session_id: str = Field(..., min_length=1, max_length=128, description="Client session identifier")
    destination_name: Optional[str] = Field(None, max_length=255)
    cruise_name: Optional[str] = Field(None, max_length=255)
    travel_month: Optional[str] = Field(None, max_length=32)
    duration: Optional[str] = Field(None, max_length=100)
    budget: Optional[str] = Field(None, max_length=100)
    travel_style: Optional[List[str]] = None

    @model_validator(mode="after")
    def at_least_one_preference(self) -> "UserPreferenceCreate":
        fields = [self.destination_name, self.cruise_name, self.travel_month,
                  self.duration, self.budget, self.travel_style]
        if not any(f for f in fields if f is not None and f != [] and f != ""):
            raise ValueError(
                "Please enter suitable data. At least one preference field "
                "(destination, cruise, travel month, duration, budget, or travel style) must be provided."
            )
        return self

    """@field_validator("travel_style")
    @classmethod
    def validate_travel_styles(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return v
        if len(v) > 50:
            raise ValueError("At most 50 travel style tags allowed")
        for item in v:
            if not isinstance(item, str) or not item.strip():
                raise ValueError("Each travel style must be a non-empty string")
        return [s.strip() for s in v]"""


class UserPreferenceUpdate(BaseModel):
    destination_name: Optional[str] = Field(None, max_length=255)
    cruise_name: Optional[str] = Field(None, max_length=255)
    travel_month: Optional[str] = Field(None, max_length=32)
    duration: Optional[str] = Field(None, max_length=100)
    budget: Optional[str] = Field(None, max_length=100)
    travel_style: Optional[List[str]] = None

    """@field_validator("travel_style")
    @classmethod
    def validate_travel_styles(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return v
        if len(v) > 50:
            raise ValueError("At most 50 travel style tags allowed")
        for item in v:
            if not isinstance(item, str) or not item.strip():
                raise ValueError("Each travel style must be a non-empty string")
        return [s.strip() for s in v]"""


class UserPreferenceResponse(BaseModel):
    id: int
    session_id: str
    destination_name: Optional[str] = None
    cruise_name: Optional[str] = None
    travel_month: Optional[str] = None
    duration: Optional[str] = None
    budget: Optional[str] = None
    travel_style: Optional[List[str]] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class UserPreferenceMessageResponse(BaseModel):
    """Standard envelope for /api/preferences endpoints."""

    message: str
    session_id: str
    preferences: Optional[UserPreferenceResponse] = None
