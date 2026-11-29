from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.booking import Booking
from app.models.refund import Refund


def _time_range(time_filter: str):
    now = datetime.utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if time_filter == "Today":
        return today_start, today_start + timedelta(days=1)
    if time_filter == "Yesterday":
        return today_start - timedelta(days=1), today_start
    if time_filter == "Last 7 Days":
        return today_start - timedelta(days=7), today_start + timedelta(days=1)
    if time_filter == "Last 30 Days":
        return today_start - timedelta(days=30), today_start + timedelta(days=1)
    return None, None


def _relative_time(dt) -> str:
    if not dt:
        return ""
    delta = datetime.utcnow() - dt.replace(tzinfo=None)
    seconds = delta.total_seconds()
    if seconds < 60:
        return "Just now"
    if seconds < 3600:
        return f"{int(seconds // 60)} min ago"
    if seconds < 86400:
        return f"{int(seconds // 3600)} hr ago"
    days = int(seconds // 86400)
    return f"{days} day{'s' if days != 1 else ''} ago"


class AlertNotificationService:
    """Powers the admin Alerts & Notification bell — low availability, high demand, and recent booking activity."""

    def __init__(self, db: Session):
        self.db = db

    def _active_cruises(self):
        return (
            self.db.query(Cruise)
            .filter(Cruise.is_deleted == False, Cruise.Status == CruiseStatusEnum.ACTIVE)  # noqa: E712
            .all()
        )

    def get_low_availability(self) -> list[dict]:
        cruises = sorted(
            (c for c in self._active_cruises() if c.available_seats is not None and c.available_seats <= 5),
            key=lambda c: c.available_seats,
        )
        return [
            {
                "name": c.cruiseName,
                "sub": "Sold out" if c.available_seats == 0 else f"Only {c.available_seats} cabin(s) remaining",
            }
            for c in cruises
        ]

    def get_high_demand(self) -> list[dict]:
        result = []
        for c in self._active_cruises():
            if not c.capacity:
                continue
            occupancy = (c.capacity - (c.available_seats or 0)) / c.capacity * 100
            if occupancy >= 80:
                result.append({"text": f"{c.cruiseName} is trending — {occupancy:.0f}% capacity booked"})
        return result

    def get_booking_activity(self, time_filter: str = "All Time", limit: int = 20) -> list[dict]:
        start, end = _time_range(time_filter)

        bookings_q = self.db.query(Booking)
        refunds_q = self.db.query(Refund)
        if start and end:
            bookings_q = bookings_q.filter(Booking.created_at >= start, Booking.created_at < end)
            refunds_q = refunds_q.filter(Refund.created_at >= start, Refund.created_at < end)

        events = []
        for b in bookings_q.order_by(Booking.created_at.desc()).limit(limit).all():
            status = (b.booking_status or "").lower()
            if status == "confirmed":
                events.append((b.created_at, b.booking_reference, "New Booking Confirmed", "confirmed"))
            elif status == "cancelled":
                events.append((b.created_at, b.booking_reference, "Booking Cancelled", "cancelled"))
            elif status == "cancel_requested":
                events.append((b.created_at, b.booking_reference, "Cancellation Requested", "cancelled"))

        for r in refunds_q.order_by(Refund.created_at.desc()).limit(limit).all():
            ref = r.booking.booking_reference if r.booking else r.refund_reference
            status = (r.refund_status or "").lower()
            if status == "completed":
                events.append((r.created_at, ref, "Refund Completed", "refund"))
            elif status == "rejected":
                events.append((r.created_at, ref, "Refund Rejected", "refund"))
            else:
                events.append((r.created_at, ref, "Refund Initiated", "refund"))

        events.sort(key=lambda e: e[0] or datetime.min, reverse=True)

        return [
            {"id": ref, "status": status_text, "type": etype, "time": _relative_time(created_at)}
            for created_at, ref, status_text, etype in events[:limit]
        ]

    def get_all(self, time_filter: str = "All Time") -> dict:
        low = self.get_low_availability()
        high = self.get_high_demand()
        booking_activity = self.get_booking_activity(time_filter)
        return {
            "summary": {
                "low_availability": len(low),
                "high_demand": len(high),
                "booking_notification": len(booking_activity),
            },
            "low_availability": low,
            "high_demand": high,
            "booking_activity": booking_activity,
        }
