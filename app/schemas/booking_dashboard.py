from pydantic import BaseModel
from typing import Optional, List
from datetime import date


class BookingDashboardItem(BaseModel):
    id: int
    booking_reference: str
    booking_status: str
    booking_date: Optional[date] = None
    total_amount: float
    cruise_name: Optional[str] = None
    traveler_name: Optional[str] = None
    traveler_email: Optional[str] = None

    class Config:
        from_attributes = True


class BookingDashboardResponse(BaseModel):
    total: int
    bookings: List[BookingDashboardItem]
