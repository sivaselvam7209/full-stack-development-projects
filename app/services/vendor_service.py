from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from datetime import date

from app.repositories.cruise_repository import CruiseRepository
from app.repositories.booking_repository import BookingRepository

class VendorService:
    def __init__(self, db: Session):
        self.db = db
        self.cruise_repo = CruiseRepository(db)
        self.booking_repo = BookingRepository(db)
    
    # Dashboard
    def get_dashboard_summary(self, vendor_id: int) -> dict:
        """Get vendor dashboard summary (read-only)"""
        vendor_cruises = self.cruise_repo.get_vendor_cruises(vendor_id)
        
        total_cruises = len(vendor_cruises)
        active_cruises = len([c for c in vendor_cruises if c.status == "active"])
        total_bookings = self.booking_repo.get_vendor_bookings(vendor_id)
        total_revenue = self.booking_repo.get_total_revenue(vendor_id)
        upcoming_sailings = len([c for c in vendor_cruises 
                                if c.status == "active" and c.start_date > date.today()])
        
        return {
            "total_cruises": total_cruises,
            "active_cruises": active_cruises,
            "total_bookings": len(total_bookings),
            "total_revenue": total_revenue,
            "upcoming_sailings": upcoming_sailings,
            "currency": "EGP"
        }
    
    # Read-only cruise methods
    def get_cruises(self, vendor_id: int) -> list:
        """Get all cruises for vendor (read-only)"""
        cruises = self.cruise_repo.get_vendor_cruises(vendor_id)
        return [
            {
                "id": c.id,
                "name": c.name,
                "destination": c.destination,
                "start_date": c.start_date,
                "status": c.status,
                "base_price": c.base_price,
                "image": c.images[0].image_url if c.images else None
            }
            for c in cruises
        ]
    
    def get_cruise(self, cruise_id: int, vendor_id: int) -> dict:
        """Get cruise details (read-only)"""
        cruise = self.cruise_repo.get_with_images(cruise_id)
        
        if not cruise or cruise.vendor_id != vendor_id:
            raise HTTPException(status_code=404, detail="Cruise not found")
        
        return {
            "id": cruise.id,
            "name": cruise.name,
            "description": cruise.description,
            "destination": cruise.destination,
            "duration_days": cruise.duration_days,
            "duration_nights": cruise.duration_nights,
            "base_price": cruise.base_price,
            "departure_port": cruise.departure_port,
            "arrival_port": cruise.arrival_port,
            "route_type": cruise.route_type,
            "start_date": cruise.start_date,
            "end_date": cruise.end_date,
            "status": cruise.status,
            "max_capacity": cruise.max_capacity,
            "images": [
                {
                    "id": img.id,
                    "url": img.image_url,
                    "is_primary": img.is_primary,
                    "caption": img.caption
                }
                for img in cruise.images
            ]
        }
    
    # Read-only bookings
    def get_bookings(self, vendor_id: int) -> list:
        """Get all bookings for vendor's cruises (read-only)"""
        bookings = self.booking_repo.get_vendor_bookings(vendor_id)
        return [
            {
                "id": b.id,
                "booking_reference": b.booking_reference,
                "cruise_name": b.cruise.name,
                "booking_date": b.booking_date,
                "total_amount": b.total_amount,
                "status": b.booking_status,
                "number_of_guests": b.number_of_guests
            }
            for b in sorted(bookings, key=lambda x: x.created_at, reverse=True)
        ]