from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import get_current_user
from app.services.revenue_service import RevenueService, resolve_date_range
from app.schemas.revenue import (
    RevenueOverview,
    MonthlyTrendPoint,
    CategoryBreakdown,
    PaymentMethodBreakdown,
    PeriodSummary,
    PlatformStats,
    CommissionByCruise,
    CommissionByPartner,
)

router = APIRouter()


def _range(
    filter_type: str = Query("all"),
    date: Optional[str] = Query(None),
    month: Optional[int] = Query(None),
    year: Optional[int] = Query(None),
    week: Optional[int] = Query(None),
    year_for_week: Optional[int] = Query(None),
    year_only: Optional[int] = Query(None),
):
    return resolve_date_range(filter_type, date, month, year, week, year_for_week, year_only)


@router.get("/overview", response_model=RevenueOverview)
def get_overview(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    cruise_name: Optional[str] = Query(None),
    partner_id: Optional[int] = Query(None),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_overview(start_date, end_date, cruise_name)


@router.get("/monthly-trend", response_model=list[MonthlyTrendPoint])
def get_monthly_trend(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    cruise_name: Optional[str] = Query(None),
    partner_id: Optional[int] = Query(None),
):
    # The months in the selected period (the last six for "all time")
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_monthly_trend(cruise_name, start_date, end_date)


@router.get("/period-summary", response_model=PeriodSummary)
def get_period_summary(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    partner_id: Optional[int] = Query(None),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_period_summary(start_date, end_date)


@router.get("/cruise-breakdown", response_model=list[CategoryBreakdown])
def get_cruise_breakdown(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    cruise_name: Optional[str] = Query(None),
    partner_id: Optional[int] = Query(None),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_cruise_breakdown(start_date, end_date, cruise_name)


@router.get("/cabin-type-breakdown", response_model=list[CategoryBreakdown])
def get_cabin_breakdown(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    cruise_name: Optional[str] = Query(None),
    partner_id: Optional[int] = Query(None),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_cabin_breakdown(start_date, end_date, cruise_name)


@router.get("/travel-type-breakdown", response_model=list[CategoryBreakdown])
def get_travel_breakdown(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    cruise_name: Optional[str] = Query(None),
    partner_id: Optional[int] = Query(None),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_travel_style_breakdown(start_date, end_date, cruise_name)


@router.get("/payment-method-breakdown", response_model=list[PaymentMethodBreakdown])
def get_payment_method_breakdown(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    cruise_name: Optional[str] = Query(None),
    partner_id: Optional[int] = Query(None),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_payment_method_breakdown(start_date, end_date, cruise_name)


@router.get("/platform-stats", response_model=PlatformStats)
def get_platform_stats(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return RevenueService(db, current_user).get_platform_stats()


@router.get("/cruise-list", response_model=list[str])
def get_cruise_list(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return RevenueService(db, current_user).get_cruise_list()


@router.get("/commission-by-cruise", response_model=list[CommissionByCruise])
def get_commission_by_cruise(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user).get_commission_by_cruise(start_date, end_date)


@router.get("/commission-by-partner", response_model=list[CommissionByPartner])
def get_commission_by_partner(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    date_range=Depends(_range),
    partner_id: Optional[int] = Query(None),
):
    start_date, end_date = date_range
    return RevenueService(db, current_user, partner_id).get_commission_by_partner(start_date, end_date)


# ── Revenue & Commission Management (admin) — per-booking commission vs.
# partner payout, and marking a partner payout as processed. ─────────────────
from pydantic import BaseModel as _PydanticBase
from app.core.dependencies import require_admin
from app.services.partner_payout_service import PartnerPayoutService


class ProcessPayoutRequest(_PydanticBase):
    reference: Optional[str] = None   # bank transfer / transaction reference
    notes: Optional[str] = None


@router.get("/commission-payouts")
def list_commission_payouts(
    search: Optional[str] = Query(None, max_length=100),
    payout_status: Optional[str] = Query(None, description="pending | processed"),
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return PartnerPayoutService(db).list_rows(search=search, payout_status=payout_status)


@router.post("/commission-payouts/{booking_reference}/process")
def process_commission_payout(
    booking_reference: str,
    payload: Optional[ProcessPayoutRequest] = None,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    payload = payload or ProcessPayoutRequest()
    return PartnerPayoutService(db).process(
        booking_reference, getattr(admin, "id", None), payload.reference, payload.notes
    )
