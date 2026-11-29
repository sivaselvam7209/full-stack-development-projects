from datetime import date, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app.repositories.revenue_repository import RevenueRepository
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

MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]


def _month_bounds(year: int, month: int) -> tuple[date, date]:
    start = date(year, month, 1)
    end = date(year + 1, 1, 1) - timedelta(days=1) if month == 12 else date(year, month + 1, 1) - timedelta(days=1)
    return start, end


EPOCH = date(2000, 1, 1)  # earlier than any real booking — used for the "all time" filter


def resolve_date_range(
    filter_type: str = "all",
    date_str: Optional[str] = None,
    month: Optional[int] = None,
    year: Optional[int] = None,
    week: Optional[int] = None,
    year_for_week: Optional[int] = None,
    year_only: Optional[int] = None,
) -> tuple[date, date]:
    today = date.today()
    filter_type = (filter_type or "all").lower()

    if filter_type in ("all", "all_time", "lifetime"):
        return EPOCH, today

    if filter_type == "daily":
        d = date.fromisoformat(date_str) if date_str else today
        return d, d

    if filter_type == "weekly":
        if week and year_for_week:
            jan4 = date(year_for_week, 1, 4)
            week_start = jan4 - timedelta(days=jan4.weekday()) + timedelta(weeks=week - 1)
        else:
            week_start = today - timedelta(days=today.weekday())
        return week_start, week_start + timedelta(days=6)

    if filter_type == "yearly":
        y = year_only or today.year
        return date(y, 1, 1), date(y, 12, 31)

    # monthly (default)
    m = month or today.month
    y = year or today.year
    return _month_bounds(y, m)


class RevenueService:
    def __init__(self, db: Session, user=None, partner_id=None):
        self.db = db
        self.user = user
        # When an admin scopes the dashboard to a specific partner (partner_id =
        # Partner.id), resolve it to that partner's User id so the repository can
        # filter every query to cruises owned by that partner.
        admin_partner_user_id = None
        if partner_id:
            from app.models.partner import Partner
            p = db.query(Partner).filter(Partner.id == partner_id).first()
            if p:
                admin_partner_user_id = p.user_id
        self.repo = RevenueRepository(db, user, admin_partner_user_id=admin_partner_user_id)

    def _total_commission(self, bookings) -> float:
        return round(sum(float(b.commission_amount or 0) for b in bookings), 2)

    def get_overview(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> RevenueOverview:
        totals = self.repo.get_totals(start_date, end_date, cruise_name)
        return RevenueOverview(
            total_bookings=totals["total_bookings"],
            total_revenue=round(totals["total_revenue"], 2),
            commission_earned=self._total_commission(totals["bookings"]),
        )

    MAX_TREND_MONTHS = 24

    def get_monthly_trend(
        self,
        cruise_name: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> list[MonthlyTrendPoint]:
        """Bookings / revenue per month. With a period selected (a day, week,
        month or year), the months it covers — each counted only within the
        period; without one ("all time"), the last six months."""
        today = date.today()
        if start_date is None or end_date is None or start_date <= EPOCH:
            months = []
            for i in range(5, -1, -1):
                month, year = today.month - i, today.year
                while month < 1:
                    month += 12
                    year -= 1
                months.append((year, month, *_month_bounds(year, month)))
        else:
            months = []
            year, month = start_date.year, start_date.month
            while date(year, month, 1) <= end_date and len(months) < self.MAX_TREND_MONTHS:
                first, last = _month_bounds(year, month)
                months.append((year, month, max(first, start_date), min(last, end_date)))
                year, month = (year + 1, 1) if month == 12 else (year, month + 1)
        points = []
        for year, month, start, end in months:
            totals = self.repo.get_totals(start, end, cruise_name)
            points.append(MonthlyTrendPoint(
                month_name=MONTH_NAMES[month - 1],
                year=year,
                revenue=round(totals["total_revenue"], 2),
                bookings=totals["total_bookings"],
                commission=self._total_commission(totals["bookings"]),
            ))
        return points

    def get_period_summary(self, start_date: date = None, end_date: date = None) -> PeriodSummary:
        today = date.today()
        # For "all time" (EPOCH start) or no params, use today as reference so the
        # daily/weekly/monthly breakdown always shows current-period context.
        if start_date is None or start_date <= EPOCH:
            ref_date = today
        else:
            ref_date = min(end_date, today) if end_date else today

        week_start = ref_date - timedelta(days=ref_date.weekday())
        month_start, month_end = _month_bounds(ref_date.year, ref_date.month)

        day_totals = self.repo.get_totals(ref_date, ref_date)
        week_totals = self.repo.get_totals(week_start, week_start + timedelta(days=6))
        month_totals = self.repo.get_totals(month_start, month_end)

        daily = day_totals["total_revenue"] if day_totals["total_revenue"] is not None else 0
        weekly = week_totals["total_revenue"] if week_totals["total_revenue"] is not None else 0
        monthly = month_totals["total_revenue"] if month_totals["total_revenue"] is not None else 0

        return PeriodSummary(
            daily_revenue=round(daily, 2),
            weekly_revenue=round(weekly, 2),
            monthly_revenue=round(monthly, 2),
            period=f"{MONTH_NAMES[ref_date.month - 1]} {ref_date.year}",
        )

    def _to_category_breakdown(self, rows: list[dict]) -> list[CategoryBreakdown]:
        total = sum(r["revenue"] for r in rows) or 1
        return [
            CategoryBreakdown(
                category=r["category"],
                revenue=r["revenue"],
                bookings=r["bookings"],
                percentage=round(r["revenue"] / total * 100, 1),
            )
            for r in rows
        ]

    def get_cruise_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[CategoryBreakdown]:
        return self._to_category_breakdown(self.repo.get_cruise_breakdown(start_date, end_date, cruise_name))

    def get_cabin_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[CategoryBreakdown]:
        return self._to_category_breakdown(self.repo.get_cabin_breakdown(start_date, end_date, cruise_name))

    def get_travel_style_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[CategoryBreakdown]:
        return self._to_category_breakdown(self.repo.get_travel_style_breakdown(start_date, end_date, cruise_name))

    def get_payment_method_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[PaymentMethodBreakdown]:
        rows = self.repo.get_payment_method_breakdown(start_date, end_date, cruise_name)
        total = sum(r["revenue"] for r in rows) or 1
        return [
            PaymentMethodBreakdown(
                payment_method=r["payment_method"],
                revenue=r["revenue"],
                bookings=r["bookings"],
                percentage=round(r["revenue"] / total * 100, 1),
            )
            for r in rows
        ]

    def get_platform_stats(self) -> PlatformStats:
        stats = self.repo.get_platform_stats()
        return PlatformStats(**stats)

    def get_cruise_list(self) -> list[str]:
        return self.repo.get_cruise_list()

    def get_commission_by_cruise(self, start_date: date, end_date: date) -> list[CommissionByCruise]:
        rows = self.repo.get_commission_by_cruise(start_date, end_date)
        return [CommissionByCruise(**r) for r in rows]

    def get_commission_by_partner(self, start_date: date, end_date: date) -> list[CommissionByPartner]:
        rows = self.repo.get_commission_by_partner(start_date, end_date)
        return [CommissionByPartner(**r) for r in rows]
