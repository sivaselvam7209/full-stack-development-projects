from pydantic import BaseModel
from typing import Optional


class RevenueOverview(BaseModel):
    total_bookings: int
    total_revenue: float
    commission_earned: float
    currency: str = "USD"


class MonthlyTrendPoint(BaseModel):
    month_name: str
    year: int
    revenue: float
    bookings: int
    commission: float


class MonthlyTrendOut(BaseModel):
    data: list[MonthlyTrendPoint]


class CategoryBreakdown(BaseModel):
    category: str
    revenue: float
    bookings: int
    percentage: float


class PaymentMethodBreakdown(BaseModel):
    payment_method: str
    revenue: float
    bookings: int
    percentage: float


class PeriodSummary(BaseModel):
    daily_revenue: float
    weekly_revenue: float
    monthly_revenue: float
    currency: str = "USD"
    period: str


class PlatformStats(BaseModel):
    total_visitors: int
    planner_sessions: int
    itinerary_generations: int
    booking_initiations: int
    completed_bookings: int


class CommissionByCruise(BaseModel):
    cruise_name: str
    commission_amount: float
    bookings: int
    percentage: float


class CommissionByPartner(BaseModel):
    partner_name: str
    commission_amount: float
    cruise_count: int
    percentage: float
    commission_rate: Optional[float] = None
