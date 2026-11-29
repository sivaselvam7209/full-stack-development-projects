"""
Push travelers who SAVED a cruise when its booking closes and when it opens
again (booking without AI — app/services/cruise_schedule.py):

  closes  the sailing on sale reached its booking close (N days before it
          departs) or has set sail, and no next sailing is open
  opens   a sailing can be booked again — the admin added a next sailing (or
          a partner's request adding one was approved), or a cruise saved
          before it had any dates got them

Each cruise remembers the booking state its travelers were last told about
(Cruise.booking_alert_state, "open" / "closed"). A change is pushed once per
traveler; the first look at a cruise only records its state, so nothing old
is announced. Checked hourly (app/main.py) and right after the admin saves a
cruise or approves a partner's request.
"""
import logging
from datetime import date
from typing import Optional

from sqlalchemy.orm import Session

from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.push_notification import PushNotification
from app.models.saved_cruise import SavedCruise
from app.services.cruise_schedule import all_sailings, bookable_sailing, closed_sailing, ongoing_sailing, sailing_status

logger = logging.getLogger(__name__)

PUSH_TYPE = "booking_status"


def booking_state(cruise, today: Optional[date] = None) -> str:
    """'open' when a sailing can be booked, else 'closed'."""
    return "open" if sailing_status(cruise, today) == "upcoming" else "closed"


def _day(d: date) -> str:
    return f"{d:%b} {d.day}, {d.year}"


def _message(cruise, state: str, previous: str, today: Optional[date]) -> tuple:
    """(title, body, reference) for the push about this change."""
    name = cruise.cruiseName
    if state == "open":
        start, end = bookable_sailing(cruise, today)
        title = "🎉 Booking is open again!" if previous == "closed" and all_sailings(cruise)[0][0] < start else "🎉 Booking is open!"
        body = f"{name} — next sailing {_day(start)} → {_day(end)}. Book your cabin before it fills up."
        return title, body, f"cruise:{cruise.id}:booking:open:{start.isoformat()}"
    closed = closed_sailing(cruise, today)
    if closed:
        body = (f"Booking for {name}'s {_day(closed[0])} sailing has closed. "
                "We'll let you know as soon as its next sailing opens.")
        return "⛵ Booking closed", body, f"cruise:{cruise.id}:booking:closed:{closed[0].isoformat()}"
    now = ongoing_sailing(cruise, today)
    if now:
        body = f"{name} is sailing now, so booking has closed. We'll let you know as soon as its next sailing opens."
        key = now[0].isoformat()
    else:
        body = f"Booking for {name} has closed. We'll let you know as soon as a new sailing opens."
        sailings = all_sailings(cruise)
        key = sailings[-1][0].isoformat() if sailings else "none"
    return "⛵ Booking closed", body, f"cruise:{cruise.id}:booking:closed:{key}"


def check_booking_status(db: Session, cruise, today: Optional[date] = None) -> int:
    """Compare the cruise's booking state with the one last told; on a change,
    push its savers and remember the new state. Returns pushes sent."""
    from app.services.push_service import _first_cruise_image, _one_at_a_time, cruise_page, send_to_user

    if cruise is None or cruise.is_deleted or cruise.Status != CruiseStatusEnum.ACTIVE:
        return 0
    with _one_at_a_time(db, f"booking-state:{cruise.id}"):
        db.refresh(cruise)   # another worker may have just handled it
        state = booking_state(cruise, today)
        previous = cruise.booking_alert_state
        if previous == state:
            return 0
        cruise.booking_alert_state = state
        db.commit()
        if previous is None:
            return 0   # first look: record it, announce nothing

        user_ids = [row[0] for row in
                    db.query(SavedCruise.user_id).filter(SavedCruise.cruise_id == cruise.id).distinct().all()]
        if not user_ids:
            return 0
        title, body, reference = _message(cruise, state, previous, today)
        told = {row[0] for row in
                db.query(PushNotification.user_id)
                .filter(PushNotification.type == PUSH_TYPE, PushNotification.reference == reference)
                .distinct().all()}
        sent = 0
        for uid in user_ids:
            if uid in told:
                continue
            if send_to_user(
                db, uid, type=PUSH_TYPE, title=title, body=body,
                icon_url=_first_cruise_image(cruise), url=cruise_page(cruise.id),
                reference=reference, cruise_id=cruise.id,
            ):
                sent += 1
        return sent


def check_all_booking_statuses(db: Session, today: Optional[date] = None) -> int:
    """The hourly sweep: every active cruise (booking closes as time passes)."""
    sent = 0
    ids = [row[0] for row in db.query(Cruise.id).filter(
        Cruise.is_deleted == False, Cruise.Status == CruiseStatusEnum.ACTIVE,  # noqa: E712
    ).all()]
    for cruise_id in ids:
        try:
            sent += check_booking_status(db, db.get(Cruise, cruise_id), today)
        except Exception:
            logger.exception("booking status check failed (cruise_id=%s)", cruise_id)
            db.rollback()
    return sent


def check_after_save(db: Session, cruise) -> None:
    """Right after the admin saves a cruise / approves a request (best-effort)."""
    try:
        check_booking_status(db, cruise)
    except Exception:
        logger.exception("booking status check after save failed")
        try:
            db.rollback()
        except Exception:
            pass
