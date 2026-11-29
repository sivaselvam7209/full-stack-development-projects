from pydantic import BaseModel
from typing import Optional, List


class BookingInitiateRequest(BaseModel):
    session_key: str
    cruise_id: int


class BookingInitiateResponse(BaseModel):
    booking_reference: str
    session_key: str
    cruise_id: int
    cruise_name: str
    status: str


class CabinInfoResponse(BaseModel):
    id: int
    cabin_type: str
    price: float
    inclusions: Optional[str] = None


class AvailableCabinsResponse(BaseModel):
    cruise_id: int
    cruise_name: str
    cabins: List[CabinInfoResponse]


class CabinSelectionRequest(BaseModel):
    booking_reference: str
    cabin_id: int


class CabinSelectionResponse(BaseModel):
    booking_reference: str
    cabin_type: str
    cabin_price: float
    status: str
