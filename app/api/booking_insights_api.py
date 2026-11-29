from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import get_current_user
from app.services.booking_insights_service import BookingInsightsService
from app.schemas.booking_insights import BookingInsightSummary, BookingInsightRow

router = APIRouter()


@router.get("/summary", response_model=BookingInsightSummary)
def get_summary(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    return BookingInsightsService(db, current_user).get_summary()


@router.get("", response_model=list[BookingInsightRow])
def get_bookings(
    status: Optional[str] = Query(None, description="confirmed | pending | cancelled"),
    search: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return BookingInsightsService(db, current_user).get_bookings(
        status=status, search=search, start_date=start_date, end_date=end_date
    )
