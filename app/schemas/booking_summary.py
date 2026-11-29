from pydantic import BaseModel
from typing import Optional
from datetime import date


class BookingSummaryResponse(BaseModel):
    booking_reference: str
    booking_status: str
    booking_date: Optional[date] = None
    total_amount: float
    cruise_name: Optional[str] = None
    cabin_type: Optional[str] = None
    cabin_price: Optional[float] = None
    departure_date: Optional[str] = None
    return_date: Optional[str] = None
    traveler_name: Optional[str] = None
    traveler_email: Optional[str] = None
    traveler_contact: Optional[str] = None

    class Config:
        from_attributes = True
