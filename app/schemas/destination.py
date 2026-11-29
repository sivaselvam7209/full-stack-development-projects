from pydantic import BaseModel, ConfigDict
from datetime import datetime
from typing import Optional


class DestinationCreate(BaseModel):
    name: str
    cruise_name: Optional[str] = None  # cruise this destination belongs to
    code: Optional[str] = None
    description: Optional[str] = None
    region: Optional[str] = None
    is_active: bool = True


class DestinationUpdate(BaseModel):
    name: Optional[str] = None
    cruise_name: Optional[str] = None
    code: Optional[str] = None
    description: Optional[str] = None
    region: Optional[str] = None
    is_active: Optional[bool] = None


class DestinationInDB(BaseModel):
    id: int
    name: str
    name_ar: Optional[str] = None
    cruise_name: Optional[str] = None
    cruise_name_ar: Optional[str] = None
    code: Optional[str] = None
    description: Optional[str] = None
    region: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
