from pydantic import BaseModel, ConfigDict, Field
from typing import Optional, List


class AmenityBase(BaseModel):
    amenity_type: str
    category: str = "CABIN_AMENITY"
    tier: str
    name: str
    description: Optional[str] = None
    is_active: bool = True


class AmenityCreate(AmenityBase):
    pass


class AmenityResponse(AmenityBase):
    id: int

    model_config = ConfigDict(from_attributes=True)


class AmenityListResponse(BaseModel):
    amenities: List[AmenityResponse]


class DeckAmenitiesResponse(BaseModel):
    deck_type: str
    allowed_tiers: list[str]
    total_count: int
    amenities: list[AmenityResponse] = Field(default_factory=list)
