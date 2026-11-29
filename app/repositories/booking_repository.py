from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.models.booking import Booking
from app.repositories.base_repository import BaseRepository

class BookingRepository(BaseRepository[Booking]):
    def __init__(self, db: Session):
        super().__init__(Booking, db)
    
    def get_vendor_bookings(self, vendor_id: int) -> List[Booking]:
        return self.db.query(Booking)\
            .join(Booking.cruise)\
            .filter(Booking.cruise.has(vendor_id=vendor_id))\
            .all()
    
    def get_total_revenue(self, vendor_id: Optional[int] = None) -> float:
        query = self.db.query(func.sum(Booking.total_amount)).filter(Booking.booking_status == "confirmed")
        
        if vendor_id:
            query = query.join(Booking.cruise).filter(Booking.cruise.has(vendor_id=vendor_id))
        
        return query.scalar() or 0.0
    def get_cruise_bookings(self, cruise_id: int):
        return (
            self.db.query(Booking)
            .filter(Booking.cruise_id == cruise_id)
            .all()
        )