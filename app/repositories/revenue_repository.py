from datetime import date
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.commission_rule import CommissionRule
from app.models.cruise import Cruise
from app.models.partner import Partner
from app.models.partner_payout import PartnerPayout
from app.models.trip_planner_session import TripPlannerSession
from app.models.travel_style import TravelStyle
from app.models.user import User, UserRole


CONFIRMED = "confirmed"


class RevenueRepository:
    """Read-only aggregation queries over confirmed bookings for the revenue dashboard.

    A logged-in partner's figures are their money actually paid out: travelers
    pay iCruise, and a booking only counts for the partner once iCruise has
    sent its share to the partner's bank (Partner Payouts — after the sailing,
    on the weekly payout), dated by that payout and at the amount paid."""

    def __init__(self, db: Session, user=None, admin_partner_user_id=None):
        self.db = db
        self.user = user
        user_role = getattr(getattr(user, "role", None), "value", getattr(user, "role", None)) if user else None
        self.is_partner = str(user_role).lower() == "partner" if user_role else False
        self.partner_id = user.id if self.is_partner else None
        # Cruise-owner User id everything is scoped to: a logged-in partner sees only
        # their own cruises; an admin may scope the whole dashboard to a chosen partner.
        self._cruise_partner_id = self.partner_id if self.is_partner else admin_partner_user_id
        # Partner view: only bookings already paid out to the partner
        self.paid_only = self.is_partner

    def _confirmed_query(self, start_date: date, end_date: date, cruise_name: Optional[str] = None):
        if self.paid_only:
            paid_on = func.date(PartnerPayout.processed_at)
            query = (
                self.db.query(Booking)
                .join(PartnerPayout, PartnerPayout.booking_id == Booking.id)
                .filter(paid_on >= start_date, paid_on <= end_date)
            )
        else:
            query = self.db.query(Booking).filter(
                Booking.booking_status == CONFIRMED,
                Booking.booking_date >= start_date,
                Booking.booking_date <= end_date,
            )
        if self._cruise_partner_id:
            query = query.join(Cruise, Booking.cruise_id == Cruise.id).filter(
                Cruise.partner_id == self._cruise_partner_id
            )
        if cruise_name:
            cruise_ids_subq = self.db.query(Cruise.id).filter(Cruise.cruiseName == cruise_name)
            query = query.filter(
                Booking.cruise_id.in_(cruise_ids_subq) | (Booking.cruise_name == cruise_name)
            )
        return query

    def _amount_col(self):
        """Revenue means different things per role:
          - Admin  → the commission they earn (their cut of the booking).
          - Partner → their payout: the booking total minus the admin's commission
            (e.g. 10,000 booking − 1,500 commission = 8,500 earned by the partner).
        Neither role's 'revenue' is the gross booking total. A partner's is the
        amount actually paid out to them."""
        if self.paid_only:
            return PartnerPayout.payout_amount
        if self.is_partner:
            return Booking.total_amount - func.coalesce(Booking.commission_amount, 0)
        return Booking.commission_amount

    def get_totals(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> dict:
        if self.paid_only:
            rows = self._confirmed_query(start_date, end_date, cruise_name).add_columns(PartnerPayout.payout_amount).all()
            return {
                "total_bookings": len(rows),
                "total_revenue": sum(float(amount or 0) for _, amount in rows),
                "bookings": [booking for booking, _ in rows],
            }
        bookings = self._confirmed_query(start_date, end_date, cruise_name).all()
        if self.is_partner:
            # Partner payout = booking total minus the admin's commission cut.
            total_revenue = sum((b.total_amount or 0) - (b.commission_amount or 0) for b in bookings)
        else:
            total_revenue = sum(b.commission_amount or 0 for b in bookings)
        return {
            "total_bookings": len(bookings),
            "total_revenue": total_revenue,
            "bookings": bookings,
        }

    def get_cruise_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[dict]:
        amount_col = self._amount_col()
        name_col = func.coalesce(Cruise.cruiseName, Booking.cruise_name)
        if self.paid_only:   # joined to the partner's cruises and their payouts already
            query = self._confirmed_query(start_date, end_date, cruise_name).with_entities(
                name_col.label("name"),
                func.sum(amount_col).label("revenue"),
                func.count(Booking.id).label("bookings"),
            )
        else:
            query = (
                self.db.query(
                    name_col.label("name"),
                    func.sum(amount_col).label("revenue"),
                    func.count(Booking.id).label("bookings"),
                )
                .filter(
                    Booking.booking_status == CONFIRMED,
                    Booking.booking_date >= start_date,
                    Booking.booking_date <= end_date,
                )
                .outerjoin(Cruise, Booking.cruise_id == Cruise.id)
            )
            if self._cruise_partner_id:
                query = query.filter(Cruise.partner_id == self._cruise_partner_id)
            if cruise_name:
                query = query.filter(name_col == cruise_name)
        rows = query.group_by(name_col).order_by(func.sum(amount_col).desc()).all()
        return [
            {"category": r.name or "Unknown", "revenue": float(r.revenue or 0), "bookings": int(r.bookings or 0)}
            for r in rows
        ]

    def get_cabin_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[dict]:
        amount_col = self._amount_col()
        rows = (
            self._confirmed_query(start_date, end_date, cruise_name)
            .with_entities(
                Booking.cabin_type,
                func.sum(amount_col).label("revenue"),
                func.count(Booking.id).label("bookings"),
            )
            .group_by(Booking.cabin_type)
            .order_by(func.sum(amount_col).desc())
            .all()
        )
        return [
            {"category": r.cabin_type or "Other", "revenue": float(r.revenue or 0), "bookings": int(r.bookings or 0)}
            for r in rows
        ]

    def get_travel_style_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[dict]:
        amount_col = self._amount_col()
        name_col = func.coalesce(TravelStyle.name, Booking.travel_style_text)
        rows = (
            self._confirmed_query(start_date, end_date, cruise_name)
            .outerjoin(TripPlannerSession, Booking.session_id == TripPlannerSession.id)
            .outerjoin(TravelStyle, TripPlannerSession.travel_style_id == TravelStyle.id)
            .with_entities(
                name_col.label("name"),
                func.sum(amount_col).label("revenue"),
                func.count(Booking.id).label("bookings"),
            )
            .group_by(name_col)
            .order_by(func.sum(amount_col).desc())
            .all()
        )
        return [
            {"category": r.name or "Other", "revenue": float(r.revenue or 0), "bookings": int(r.bookings or 0)}
            for r in rows
        ]

    def get_payment_method_breakdown(self, start_date: date, end_date: date, cruise_name: Optional[str] = None) -> list[dict]:
        amount_col = self._amount_col()
        rows = (
            self._confirmed_query(start_date, end_date, cruise_name)
            .with_entities(
                Booking.payment_method,
                func.sum(amount_col).label("revenue"),
                func.count(Booking.id).label("bookings"),
            )
            .group_by(Booking.payment_method)
            .order_by(func.sum(amount_col).desc())
            .all()
        )
        return [
            {"payment_method": r.payment_method or "Unknown", "revenue": float(r.revenue or 0), "bookings": int(r.bookings or 0)}
            for r in rows
        ]

    def get_active_commission_rules(self) -> list[CommissionRule]:
        query = self.db.query(CommissionRule).filter(CommissionRule.is_active == True)  # noqa: E712
        if self.is_partner and self.partner_id:
            query = query.filter(CommissionRule.partner_id == self.partner_id)
        return query.all()

    def get_platform_stats(self) -> dict:
        """Counts for the second row of KPI stat cards — platform-wide, admin only."""
        total_visitors = (
            self.db.query(func.count(User.id))
            .filter(User.role == UserRole.TRAVELER)
            .scalar() or 0
        )
        planner_sessions = self.db.query(func.count(TripPlannerSession.id)).scalar() or 0
        itinerary_generations = (
            self.db.query(func.count(TripPlannerSession.id))
            .filter(TripPlannerSession.is_completed == True)  # noqa: E712
            .scalar() or 0
        )
        booking_initiations = self.db.query(func.count(Booking.id)).scalar() or 0
        completed_bookings = (
            self.db.query(func.count(Booking.id))
            .filter(Booking.booking_status == CONFIRMED)
            .scalar() or 0
        )
        return {
            "total_visitors": int(total_visitors),
            "planner_sessions": int(planner_sessions),
            "itinerary_generations": int(itinerary_generations),
            "booking_initiations": int(booking_initiations),
            "completed_bookings": int(completed_bookings),
        }

    def get_cruise_list(self) -> list[str]:
        """Distinct cruise names for the 'All Cruises' filter dropdown."""
        rows = (
            self.db.query(Cruise.cruiseName)
            .filter(Cruise.cruiseName.isnot(None), Cruise.cruiseName != "")
            .distinct()
            .order_by(Cruise.cruiseName)
            .all()
        )
        return [r[0] for r in rows if r[0]]

    def get_commission_by_cruise(self, start_date: date, end_date: date) -> list[dict]:
        """Commission earned per cruise using the snapshot locked in at booking confirmation time."""
        try:
            q = (
                self.db.query(
                    Cruise.id.label("cruise_id"),
                    Cruise.cruiseName.label("cruise_name"),
                    func.sum(Booking.commission_amount).label("total_commission"),
                    func.count(Booking.id).label("cnt"),
                )
                .select_from(Booking)
                .join(Cruise, Cruise.id == Booking.cruise_id)
                .filter(
                    Booking.booking_status == CONFIRMED,
                    Booking.booking_date >= start_date,
                    Booking.booking_date <= end_date,
                    Booking.commission_amount.isnot(None),
                    Booking.commission_amount > 0,
                )
            )
            if self.is_partner and self.partner_id:
                q = q.filter(Cruise.partner_id == self.partner_id)
            rows = q.group_by(Cruise.id, Cruise.cruiseName).all()

            data: list[dict] = []
            for row in rows:
                commission = float(row.total_commission or 0)
                if commission <= 0:
                    continue
                data.append({
                    "cruise_name": row.cruise_name or "Unknown",
                    "commission_amount": round(commission, 2),
                    "bookings": int(row.cnt or 0),
                    "percentage": 0.0,
                })

            if not data:
                return []

            total = sum(d["commission_amount"] for d in data)
            for d in data:
                d["percentage"] = round(d["commission_amount"] / total * 100, 2)
            return sorted(data, key=lambda x: -x["commission_amount"])
        except Exception:
            return []

    def get_commission_by_partner(self, start_date: date, end_date: date) -> list[dict]:
        """Commission admin earns grouped by partner name (admin-only), using booking snapshots."""
        if self.is_partner:
            return []
        try:
            rows = (
                self.db.query(
                    User.full_name.label("partner_name"),
                    Cruise.id.label("cruise_id"),
                    func.sum(Booking.commission_amount).label("total_commission"),
                )
                .select_from(Booking)
                .join(Cruise, Cruise.id == Booking.cruise_id)
                .outerjoin(User, User.id == Cruise.partner_id)
                .filter(
                    Booking.booking_status == CONFIRMED,
                    Booking.booking_date >= start_date,
                    Booking.booking_date <= end_date,
                    Booking.commission_amount.isnot(None),
                    Booking.commission_amount > 0,
                )
            )
            if self._cruise_partner_id:
                rows = rows.filter(Cruise.partner_id == self._cruise_partner_id)
            rows = (
                rows
                .group_by(User.full_name, Cruise.id)
                .all()
            )

            data: dict[str, dict] = {}
            for row in rows:
                commission = float(row.total_commission or 0)
                if commission <= 0:
                    continue
                pname = row.partner_name or "Admin"
                if pname not in data:
                    data[pname] = {"commission": 0.0, "cruise_ids": set()}
                data[pname]["commission"] += commission
                data[pname]["cruise_ids"].add(row.cruise_id)

            if not data:
                return []

            # The pie's "percentage" is each partner's share of the admin's total
            # commission income — not their commission rate. Look up each partner's
            # actual configured rate(s) from Commission Management separately, so
            # the chart can show what the rate really is instead of the pie share.
            rate_rows = (
                self.db.query(
                    User.full_name.label("partner_name"),
                    CommissionRule.commission_percentage.label("pct"),
                )
                .select_from(CommissionRule)
                .join(Partner, Partner.id == CommissionRule.partner_id)
                .join(User, User.id == Partner.user_id)
                .filter(
                    CommissionRule.is_active == True,  # noqa: E712
                    CommissionRule.commission_type == "percentage",
                    CommissionRule.commission_percentage.isnot(None),
                )
                .all()
            )
            rates: dict[str, list[float]] = {}
            for r in rate_rows:
                rates.setdefault(r.partner_name, []).append(float(r.pct or 0))

            total = sum(v["commission"] for v in data.values())
            return sorted(
                [
                    {
                        "partner_name": name,
                        "commission_amount": round(d["commission"], 2),
                        "cruise_count": len(d["cruise_ids"]),
                        "percentage": round(d["commission"] / total * 100, 2),
                        "commission_rate": (
                            round(sum(rates[name]) / len(rates[name]), 2) if rates.get(name) else None
                        ),
                    }
                    for name, d in data.items()
                ],
                key=lambda x: -x["commission_amount"],
            )
        except Exception:
            return []
