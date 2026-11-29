"""When a booked trip ends — shared by the traveler dashboard (Completed status,
"Rate your Trip") and the rating API, so both always agree."""
import re
from datetime import date, timedelta
from typing import Optional


def trip_end_date(booking) -> Optional[date]:
    """The trip's last day: the return date when the booking has one, else the
    departure date plus the cruise's duration (a 5-day cruise ends on day 5).
    None for bookings without a real date (e.g. "My Dates are Flexible")."""
    from app.services.booking_refund_service import _parse_departure_date

    end = _parse_departure_date(booking.return_date) if getattr(booking, "return_date", None) else None
    if end is None and getattr(booking, "departure_date", None):
        start = _parse_departure_date(booking.departure_date)
        if start is not None:
            cruise = getattr(booking, "cruise", None)
            digits = re.search(r"\d+", str(getattr(cruise, "Duration", "") or ""))
            days = int(digits.group()) if digits else 1
            end = start + timedelta(days=max(days - 1, 0))
    return end


def trip_completed(booking, today: Optional[date] = None) -> bool:
    """A trip counts as completed once a full day has passed after its last
    day — from then on the traveler can rate it."""
    end = trip_end_date(booking)
    return bool(end and end < (today or date.today()))
