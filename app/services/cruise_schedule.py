"""
A cruise's sailings, as entered in the Add / Edit Cruise form (admin, or a
partner's request): the first sailing — Start Sailing → Return Sailing
(Cruise.sailing_start_date / sailing_end_date) — and any next sailings added
after it (Cruise.next_sailings, a JSON list of {"start", "end"}). Sailings
never overlap: each starts after the one before has returned.

Booking closes N days before each sailing departs, each sailing with its own
N (the form's "Booking close"): the first sailing's in Cruise.booking_close_days
(a cruise saved without one: the day before), a next sailing's in its
next_sailings entry ("close_days"; none: the first sailing's). The sailing's
last booking day is its start date minus N. A sailing that has already left
takes no booking close.

Travelers (booking without AI, SeShat AI) see one sailing at a time — the
first whose booking is still open. Once its booking closes, the next one takes
its place. A cruise with no sailing open is still listed on Explore while its
next sailing hasn't left ("Booking closed") or its last one is under way
("Sailing now"), but SeShat never offers it; one with every sailing returned
isn't listed.

  upcoming        a sailing's booking is open: listed and bookable
  booking_closed  none open, the next sailing departs soon (its booking closed)
  sailing_now     no sailing left to book, the last one is under way
  sailed          every sailing has returned
  unscheduled     no sailing dates yet

Admin / partner listings also show a sailing that is under way ("ongoing").

A sailing can never be saved starting in the past (Add / Edit Cruise, admin or
a partner's request) — only one already saved and still under way (travelers
on board) may keep its date; a finished one needs a new date.

Testing switch — ALLOW_PAST_DATES=true in .env: a cruise whose sailings have
all gone is still on sale (its latest sailing), and a traveler who picks a
past sailing's day (SeShat's date step) books that sailing. A sailing that
hasn't left but whose booking has closed stays closed.
"""
import json
import os
from datetime import date, timedelta
from types import SimpleNamespace
from typing import Iterable, List, Optional, Tuple

from fastapi import HTTPException

# How far ahead a sailing can be scheduled (catches a mistyped year)
MAX_YEARS_AHEAD = 3
# Next sailings one cruise can list after its first
MAX_NEXT_SAILINGS = 24
# Booking closes this many days before departure — the default (a cruise saved
# without one) and the most the form allows
DEFAULT_BOOKING_CLOSE_DAYS = 1
MAX_BOOKING_CLOSE_DAYS = 60

Sailing = Tuple[date, date]


def past_dates_allowed() -> bool:
    """Testing: sailings in the past can be saved and booked (ALLOW_PAST_DATES)."""
    return os.getenv("ALLOW_PAST_DATES", "false").strip().lower() in {"1", "true", "yes", "on"}


def _parse_day(raw, label: str) -> date:
    if isinstance(raw, date):
        return raw
    text = str(raw or "").strip()[:10]
    try:
        return date.fromisoformat(text)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"{label} must be a valid date (YYYY-MM-DD).")


def _duration_days(duration) -> Optional[int]:
    digits = "".join(ch for ch in str(duration or "").split(" ")[0] if ch.isdigit())
    return int(digits) if digits else None


def _check_one(start_raw, end_raw, days: Optional[int], *, start_label: str, end_label: str, prefix: str,
               kept: bool, today: date) -> Sailing:
    """One sailing's dates: both given, start not in the past (unless kept as
    it was and still under way), at most MAX_YEARS_AHEAD out, return on/after
    start and exactly the cruise's duration later."""
    if not str(start_raw or "").strip():
        raise HTTPException(status_code=400, detail=f"{start_label} is required.")
    if not str(end_raw or "").strip():
        raise HTTPException(status_code=400, detail=f"{end_label} is required.")
    start = _parse_day(start_raw, start_label)
    end = _parse_day(end_raw, end_label)
    if start < today and not (kept and end >= today):
        if kept:
            raise HTTPException(status_code=400, detail=(
                f"{prefix}{'this' if prefix else 'This'} sailing ended on {end.isoformat()} — "
                f"choose a new start date, {today.isoformat()} or later."))
        raise HTTPException(status_code=400,
                            detail=f"{start_label} can't be in the past — choose {today.isoformat()} or later.")
    if start > today + timedelta(days=366 * MAX_YEARS_AHEAD):
        raise HTTPException(status_code=400, detail=f"{start_label} can be at most {MAX_YEARS_AHEAD} years ahead.")
    if end < start:
        raise HTTPException(status_code=400, detail=f"{end_label} must be on or after the start sailing date.")
    if days:
        expected = start + timedelta(days=days - 1)
        if end != expected:
            raise HTTPException(
                status_code=400,
                detail=(f"{prefix}{'for' if prefix else 'For'} a {days}-day cruise sailing on {start.isoformat()}, "
                        f"the return sailing date is {expected.isoformat()}."),
            )
    return start, end


def check_sailing_dates(start_raw, end_raw, duration, *, current_start: Optional[date] = None,
                        today: Optional[date] = None) -> Sailing:
    """The form's first sailing (Start Sailing / Return Sailing). An edit may
    keep a start date that has since passed (`current_start`) while that
    sailing is under way, so the rest of the cruise stays editable."""
    today = today or date.today()
    start_text = str(start_raw or "").strip()[:10]
    kept = bool(current_start and start_text == current_start.isoformat())
    return _check_one(
        start_raw, end_raw, _duration_days(duration),
        start_label="Start sailing date", end_label="Return sailing date", prefix="",
        kept=kept, today=today,
    )


def _sailing_items(raw) -> list:
    if raw is None or raw == "":
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            raise HTTPException(status_code=400, detail="Next sailings must be a list of start / return dates.")
    if not isinstance(raw, list):
        raise HTTPException(status_code=400, detail="Next sailings must be a list of start / return dates.")
    return raw


def check_next_sailings(raw, first: Sailing, duration, *, kept: Iterable[Sailing] = (),
                        today: Optional[date] = None) -> List[Sailing]:
    """The next sailings after the first, in order: each like the first (dates,
    duration), and each starting after the sailing before it has returned.
    One already saved and left as it was (`kept`) may have started — not ended."""
    today = today or date.today()
    items = _sailing_items(raw)
    if len(items) > MAX_NEXT_SAILINGS:
        raise HTTPException(status_code=400, detail=f"A cruise can list at most {MAX_NEXT_SAILINGS} next sailings.")
    if items and not (first and first[0]):
        raise HTTPException(status_code=400, detail="Add the first sailing's dates before its next sailings.")
    kept = set(kept)
    days = _duration_days(duration)
    previous_end = first[1] if first else None
    out: List[Sailing] = []
    for n, item in enumerate(items, start=1):
        if not isinstance(item, dict):
            raise HTTPException(status_code=400, detail="Next sailings must be a list of start / return dates.")
        start_raw = item.get("start", item.get("sailing_start_date"))
        end_raw = item.get("end", item.get("sailing_end_date"))
        label = f"Next sailing {n}"
        try:
            pair = (_parse_day(start_raw, label), _parse_day(end_raw, label)) if start_raw and end_raw else None
        except HTTPException:
            pair = None
        start, end = _check_one(
            start_raw, end_raw, days,
            start_label=f"{label} start date", end_label=f"{label} return date", prefix=f"{label}: ",
            kept=pair in kept, today=today,
        )
        if previous_end and start <= previous_end:
            raise HTTPException(
                status_code=400,
                detail=f"{label} must start after the sailing before it returns ({previous_end.isoformat()}).",
            )
        out.append((start, end))
        previous_end = end
    return out


def _day(d: date) -> str:
    return f"{d:%b} {d.day}, {d.year}"


def _close_days_value(raw, prefix: str = "") -> Optional[int]:
    """A booking close as entered: a whole number from 1 to
    MAX_BOOKING_CLOSE_DAYS, None when blank."""
    text = str(raw).strip() if raw is not None else ""
    if not text:
        return None
    if not text.isdigit():
        raise HTTPException(status_code=400, detail=f"{prefix}Booking close must be a whole number of days.")
    days = int(text)
    if not 1 <= days <= MAX_BOOKING_CLOSE_DAYS:
        raise HTTPException(
            status_code=400,
            detail=f"{prefix}Booking can close 1 to {MAX_BOOKING_CLOSE_DAYS} days before departure.",
        )
    return days


def _check_open(sailing: Sailing, days: int, kept, today: date, prefix: str = "") -> None:
    """A sailing this save enters or changes must still be open for booking
    today. One already saved (`kept`) may have closed; one that has left
    (under way, or departing today) takes no booking close."""
    start, end = sailing
    if (start, end) in kept or start <= today:
        return
    lead = (start - today).days
    if lead < days:
        raise HTTPException(status_code=400, detail=(
            f"{prefix}With booking closing {days} days before departure, the {_day(start)} sailing would "
            f"already be closed (on {_day(start - timedelta(days=days))}). Close booking at most "
            f"{lead} day{'s' if lead != 1 else ''} before, or choose a later sailing."))


def check_booking_close(raw, sailings: Iterable[Sailing], *, kept: Iterable[Sailing] = (),
                        current=None, today: Optional[date] = None) -> Optional[int]:
    """The first sailing's booking close (the form's "close booking N days
    before departure"), None when not sent (the cruise keeps `current`,
    else the default) — checked against that sailing (`sailings`)."""
    days = _close_days_value(raw)
    effective = days or booking_close_days(SimpleNamespace(booking_close_days=current))
    today = today or date.today()
    kept = set(kept)
    for sailing in sorted(sailings):
        _check_open(sailing, effective, kept, today)
    return days


def check_next_close_days(raw, sailings: List[Sailing], *, kept: Iterable[Sailing] = (), default=None,
                          today: Optional[date] = None) -> List[Optional[int]]:
    """Each next sailing's own booking close ("close_days" in its entry of
    `raw`, in the order of `sailings` from check_next_sailings): None when
    not given (it follows `default`, the first sailing's)."""
    items = _sailing_items(raw)
    fallback = booking_close_days(SimpleNamespace(booking_close_days=default))
    today = today or date.today()
    kept = set(kept)
    out = []
    for n, (item, sailing) in enumerate(zip(items, sailings), start=1):
        prefix = f"Next sailing {n}: "
        days = _close_days_value(item.get("close_days") if isinstance(item, dict) else None, prefix)
        _check_open(sailing, days or fallback, kept, today, prefix)
        out.append(days)
    return out


def sailings_out(sailings: Iterable[Sailing], close_days: Optional[List[Optional[int]]] = None) -> list:
    """Sailings for a JSON payload — with each one's own booking close when given."""
    out = []
    for i, (s, e) in enumerate(sailings):
        item = {"start": s.isoformat(), "end": e.isoformat()}
        if close_days is not None and i < len(close_days) and close_days[i] is not None:
            item["close_days"] = close_days[i]
        out.append(item)
    return out


def next_sailings_json(sailings: List[Sailing], close_days: Optional[List[Optional[int]]] = None) -> Optional[str]:
    """How next sailings are stored on the cruise (None when there are none)."""
    if not sailings:
        return None
    return json.dumps(sailings_out(sailings, close_days))


def stored_next_sailings(cruise) -> List[Sailing]:
    """The next sailings saved on a cruise (a bad stored value counts as none)."""
    try:
        items = _sailing_items(getattr(cruise, "next_sailings", None))
    except HTTPException:
        return []
    out = []
    for item in items:
        try:
            out.append((_parse_day(item.get("start"), "start"), _parse_day(item.get("end"), "end")))
        except (HTTPException, AttributeError):
            continue
    return out


def stored_next_close_days(cruise) -> dict:
    """{(start, end): days} — the next sailings saved with their own booking close."""
    try:
        items = _sailing_items(getattr(cruise, "next_sailings", None))
    except HTTPException:
        return {}
    out = {}
    for item in items:
        try:
            days = int(item.get("close_days"))
            pair = (_parse_day(item.get("start"), "start"), _parse_day(item.get("end"), "end"))
        except (HTTPException, AttributeError, TypeError, ValueError):
            continue
        if 1 <= days <= MAX_BOOKING_CLOSE_DAYS:
            out[pair] = days
    return out


def all_sailings(cruise) -> List[Sailing]:
    """Every sailing of a cruise, earliest first."""
    start = getattr(cruise, "sailing_start_date", None)
    first = [(start, getattr(cruise, "sailing_end_date", None) or start)] if start else []
    return sorted(first + stored_next_sailings(cruise), key=lambda s: s[0])


def booking_close_days(cruise) -> int:
    """Days before departure that a sailing's booking closes."""
    try:
        days = int(getattr(cruise, "booking_close_days", None))
    except (TypeError, ValueError):
        return DEFAULT_BOOKING_CLOSE_DAYS
    return days if 1 <= days <= MAX_BOOKING_CLOSE_DAYS else DEFAULT_BOOKING_CLOSE_DAYS


def sailing_close_days(cruise, sailing: Optional[Sailing]) -> int:
    """Days before departure that this sailing's booking closes: a next
    sailing's own, else the first sailing's (the cruise's)."""
    own = stored_next_close_days(cruise).get(tuple(sailing)) if sailing else None
    return own or booking_close_days(cruise)


def booking_closes_on(cruise, sailing: Sailing) -> date:
    """A sailing's last booking day."""
    return sailing[0] - timedelta(days=sailing_close_days(cruise, sailing))


def bookable_sailing(cruise, today: Optional[date] = None) -> Optional[Sailing]:
    """The sailing travelers see and book: the first whose booking is still
    open (testing with past dates allowed: when no sailing is left to depart,
    the latest one)."""
    today = today or date.today()
    sailings = all_sailings(cruise)
    on_sale = next((s for s in sailings if booking_closes_on(cruise, s) >= today), None)
    if on_sale or not past_dates_allowed() or any(s[0] > today for s in sailings):
        return on_sale
    return sailings[-1] if sailings else None


def closed_sailing(cruise, today: Optional[date] = None) -> Optional[Sailing]:
    """With no sailing on sale: the next one to depart, whose booking has
    closed — travelers see it as "Booking closed"."""
    today = today or date.today()
    if bookable_sailing(cruise, today):
        return None
    return next((s for s in all_sailings(cruise) if s[0] > today), None)


def pickable_sailings(cruise, today: Optional[date] = None) -> List[Sailing]:
    """The sailings a traveler can pick by day (SeShat's date step): the one
    on sale — and, with past dates allowed, those that have already left.
    One whose booking has closed is never offered."""
    today = today or date.today()
    on_sale = bookable_sailing(cruise, today)
    picks = [on_sale] if on_sale else []
    if past_dates_allowed():
        picks += [s for s in all_sailings(cruise) if s[0] <= today and s != on_sale]
    return sorted(picks)


def sailing_starting(cruise, day: Optional[date], today: Optional[date] = None) -> Optional[Sailing]:
    """The sailing a traveler picked by its start day (see pickable_sailings)."""
    if not cruise or not day:
        return None
    return next((s for s in pickable_sailings(cruise, today) if s[0] == day), None)


def ongoing_sailing(cruise, today: Optional[date] = None) -> Optional[Sailing]:
    """A sailing under way today (it has set sail and not yet returned)."""
    today = today or date.today()
    return next((s for s in reversed(all_sailings(cruise)) if s[0] <= today <= s[1]), None)


def has_bookable_sailing(cruise, today: Optional[date] = None) -> bool:
    return bookable_sailing(cruise, today) is not None


def sailing_status(cruise, today: Optional[date] = None) -> str:
    """Where a cruise stands for travelers (see the module docstring)."""
    today = today or date.today()
    if bookable_sailing(cruise, today):
        return "upcoming"
    sailings = all_sailings(cruise)
    if not sailings:
        return "unscheduled"
    if closed_sailing(cruise, today):
        return "booking_closed"
    return "sailing_now" if ongoing_sailing(cruise, today) else "sailed"


def traveler_listed(cruise, today: Optional[date] = None) -> bool:
    """Shown on Explore: a sailing to book, one whose booking has just closed,
    or one under way right now. (SeShat offers only bookable ones.)"""
    return sailing_status(cruise, today) in ("upcoming", "booking_closed", "sailing_now")


def traveler_sailing(cruise, today: Optional[date] = None) -> Optional[Sailing]:
    """The sailing a traveler is shown: the bookable one, else the next one
    whose booking has closed, else the one under way, else (a cruise opened
    from a shared link) the last one."""
    sailings = all_sailings(cruise)
    return (bookable_sailing(cruise, today) or closed_sailing(cruise, today) or ongoing_sailing(cruise, today)
            or (sailings[-1] if sailings else None))


def schedule_fields(cruise, today: Optional[date] = None) -> dict:
    """Traveler-facing: the one sailing they see, whether it can be booked,
    and its last booking day."""
    today = today or date.today()
    sailing = traveler_sailing(cruise, today)
    status = sailing_status(cruise, today)
    closes = booking_closes_on(cruise, sailing) if sailing else None
    return {
        "sailing_start_date": sailing[0].isoformat() if sailing else None,
        "sailing_end_date": sailing[1].isoformat() if sailing else None,
        "sailing_status": status,
        "booking_open": status == "upcoming",
        "booking_closed": status == "booking_closed",
        # Book by this day (the open sailing's), or the day booking closed
        "booking_closes_on": closes.isoformat() if closes and (
            status == "booking_closed" or (status == "upcoming" and closes >= today)) else None,
        "booking_close_days": sailing_close_days(cruise, sailing),
    }


def traveler_dates(cruise, today: Optional[date] = None) -> dict:
    """The dates of the sailing travelers see, and its last booking day
    (SeShat's recommendations)."""
    fields = schedule_fields(cruise, today)
    return {key: fields[key] for key in ("sailing_start_date", "sailing_end_date", "booking_closes_on")}


def date_fields(cruise, today: Optional[date] = None) -> dict:
    """Admin / partner: the sailings as entered (the form's first sailing and
    its next sailings), plus where they stand today — a sailing under way,
    and the next one to set sail."""
    today = today or date.today()
    start = getattr(cruise, "sailing_start_date", None)
    end = getattr(cruise, "sailing_end_date", None)
    sailings = all_sailings(cruise)
    nexts, own_close = stored_next_sailings(cruise), stored_next_close_days(cruise)
    ongoing = ongoing_sailing(cruise, today)
    upcoming = bookable_sailing(cruise, today)
    closed = closed_sailing(cruise, today)
    if not sailings:
        state = "unscheduled"
    elif ongoing:
        state = "ongoing"
    elif upcoming:
        state = "upcoming"
    elif closed:
        state = "booking_closed"
    else:
        state = "completed"
    return {
        "sailing_start_date": start.isoformat() if start else None,
        "sailing_end_date": end.isoformat() if end else None,
        "next_sailings": sailings_out(nexts, [own_close.get(s) for s in nexts]),
        "sailing_state": state,
        "ongoing_sailing": sailings_out([ongoing])[0] if ongoing else None,
        "upcoming_sailing": sailings_out([upcoming])[0] if upcoming else None,
        "closed_sailing": sailings_out([closed])[0] if closed else None,
        "upcoming_count": sum(1 for s in sailings if s[0] > today),
        "booking_close_days": booking_close_days(cruise),
        "booking_closes_on": booking_closes_on(cruise, upcoming or closed).isoformat() if (upcoming or closed) else None,
    }


def upcoming_clause(today: Optional[date] = None):
    """SQL pre-filter for cruises that may still have a sailing to book or
    under way (the first sailing hasn't returned, or there are next
    sailings) — callers narrow it with has_bookable_sailing() / traveler_listed()."""
    from sqlalchemy import or_
    from app.models.cruise import Cruise
    if past_dates_allowed():
        return or_(Cruise.sailing_start_date.isnot(None), Cruise.next_sailings.isnot(None))
    return or_(Cruise.sailing_end_date >= (today or date.today()), Cruise.next_sailings.isnot(None))


def booking_closed_reason(cruise, today: Optional[date] = None) -> Optional[str]:
    """Why booking without AI can't book this cruise now, or None if it can."""
    status = sailing_status(cruise, today)
    if status == "upcoming":
        return None
    if status == "booking_closed":
        sailing = closed_sailing(cruise, today)
        days = sailing_close_days(cruise, sailing)
        return (f"Booking for this cruise closed on {_day(booking_closes_on(cruise, sailing))} — "
                f"its next sailing departs on {_day(sailing[0])}, and booking closes "
                f"{days} day{'s' if days != 1 else ''} before departure.")
    if status == "sailing_now":
        return "This cruise is sailing now and has no upcoming sailing to book yet."
    if status == "sailed":
        return "This cruise has already sailed. Choose an upcoming sailing."
    return "Sailing dates for this cruise haven't been announced yet."
