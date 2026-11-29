from pydantic import BaseModel
from typing import Optional
from enum import Enum


class CabinCreate(BaseModel):
    cabin_type: str
    price: float
    inclusions: Optional[str] = None
    cruise_id: Optional[int] = None


class CabinUpdate(BaseModel):
    cabin_type: Optional[str] = None
    price: Optional[float] = None
    inclusions: Optional[str] = None


class CabinResponse(BaseModel):
    id: int
    cabin_type: str
    price: float
    inclusions: Optional[str] = None
    cruise_id: Optional[int] = None

    class Config:
        from_attributes = True


# --- Sprint 9A: cabin/amenity/deck builder (admin + partner) --------------
# Separate from CabinCreate/CabinUpdate/CabinResponse above, which the
# existing /cabins API and traveler booking flow still use unchanged.

class cabin_aminites_status(str, Enum):
    active = "Active"
    inactive = "Inactive"


class Cabin_aminites(BaseModel):
    cruise: int
    cabin_type: str
    deck: str
    capacity: int
    description: str
    aminites: list[str]
    baseprice: float
    totalprice: float
    totalcabins: int
    availablecabins: int
    status: cabin_aminites_status


class Cabin_aminites_Update(BaseModel):
    cruise: Optional[int] = None
    cabin_type: Optional[str] = None
    deck: Optional[str] = None
    capacity: Optional[int] = None
    description: Optional[str] = None
    aminites: Optional[list[str]] = None
    baseprice: Optional[float] = None
    totalprice: Optional[float] = None
    totalcabins: Optional[int] = None
    availablecabins: Optional[int] = None
    status: Optional[cabin_aminites_status] = None


class Cabin_aminites_Response(BaseModel):
    id: int
    cabin_type: str
    deck: str
    capacity: int
    status: cabin_aminites_status
    baseprice: float
    amenities: Optional[str] = None
    cruise_id: Optional[int] = None
