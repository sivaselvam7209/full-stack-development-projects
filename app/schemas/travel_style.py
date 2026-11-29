import re
from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional
from datetime import datetime

ALLOWED_ICONS = {
    "crown", "ship", "groups", "family", "adventure",
    "luxury", "star", "heart", "bolt", "beach", "mountain"
}


def _validate_name_value(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Travel style name cannot be empty")
    if len(v) < 2:
        raise ValueError("Travel style name must be at least 2 characters")
    if re.search(r"<[^>]+>", v):
        raise ValueError("Travel style name must not contain HTML or script tags")
    sql_patterns = r"(--|;|'|\"|\bDROP\b|\bSELECT\b|\bINSERT\b|\bDELETE\b|\bUPDATE\b|\bEXEC\b)"
    if re.search(sql_patterns, v, re.IGNORECASE):
        raise ValueError("Travel style name contains invalid characters")
    if not re.match(r"^[\w\s\-]+$", v):
        raise ValueError("Travel style name must not contain special characters like @, #, !")
    if v.replace(" ", "").replace("-", "").isdigit():
        raise ValueError("Travel style name cannot be numbers only")
    clean = v.replace(" ", "").replace("-", "").lower()
    if len(clean) > 1 and len(set(clean)) == 1:
        raise ValueError("Travel style name cannot be a single repeated character")
    if not re.search(r"[aeiou]", v, re.IGNORECASE):
        raise ValueError("Travel style name must contain at least one vowel")
    return v


class TravelStyleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=50)
    description: Optional[str] = Field(None, max_length=500)
    icon: Optional[str] = Field(None, max_length=100)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _validate_name_value(v)

    @field_validator("icon")
    @classmethod
    def validate_icon(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if v.startswith("/api/uploads/"):   # stored upload path — always allow
            return v
        v = v.lower()
        if v.startswith(("blob:", "http://", "https://")):
            raise ValueError("Icon must be an icon key or uploaded file path")
        if re.search(r"<[^>]+>", v):
            raise ValueError("Icon must not contain HTML tags")
        return v

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if re.search(r"<[^>]+>", v):
            raise ValueError("Description must not contain HTML or script tags")
        return v if v else None


class TravelStyleUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=50)
    description: Optional[str] = Field(None, max_length=500)
    icon: Optional[str] = Field(None, max_length=255)
    is_active: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return _validate_name_value(v)

    @field_validator("icon")
    @classmethod
    def validate_icon(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if v.startswith("/api/uploads/"):
            return v
        v = v.lower()
        if v.startswith(("blob:", "http://", "https://")):
            raise ValueError("Icon must be an icon key or uploaded file path")
        return v

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if re.search(r"<[^>]+>", v):
            raise ValueError("Description must not contain HTML or script tags")
        return v if v else None


class TravelStyleStatusUpdate(BaseModel):
    is_active: bool


class TravelStyleResponse(BaseModel):
    id: int
    name: str
    name_ar: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
