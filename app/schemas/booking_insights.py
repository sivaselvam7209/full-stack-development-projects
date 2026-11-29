from pydantic import BaseModel
from typing import Optional


class BookingInsightSummary(BaseModel):
    total_bookings: int
    completed: int
    pending: int
    cancelled: int


class BookingInsightRow(BaseModel):
    booking_reference: str
    traveler_name: Optional[str] = None
    cruise_name: Optional[str] = None
    departure_date: Optional[str] = None
    booking_date: Optional[str] = None
    booking_status: str
