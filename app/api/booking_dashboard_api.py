from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.services.booking_dashboard_service import BookingDashboardService

router = APIRouter(prefix="/booking-dashboard", tags=["Booking Dashboard"])


@router.get("/overview")
def get_booking_overview(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    svc = BookingDashboardService(db)
    return svc.get_dashboard(skip, limit)


@router.get("/payments")
def get_payments(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    svc = BookingDashboardService(db)
    return svc.get_payment_data(skip, limit)


@router.get("/refunds")
def get_refunds(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    svc = BookingDashboardService(db)
    return svc.get_refund_data(skip, limit)
