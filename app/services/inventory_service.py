"""Cabin seat inventory: live availability, holds ("seat blocking") and the
link between a booking and the cabins it occupies.

A unit's state is always derived, never stored:
  booked    — a reservation attached to a booking that is confirmed (and whose
              trip hasn't finished yet)
  held      — a reservation whose hold / payment window is still running
  available — everything else
so cancelling or refunding a booking frees its cabins with no extra bookkeeping.

A traveler (identified by the browser's hold token) keeps control of their own
cabins until they are paid for: picks that are still plain holds AND the cabins
of their own unpaid booking can be released, swapped, or carried over to a new
booking attempt. Once a booking is paid its cabins are booked and only a
cancellation / refund frees them.
"""
import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from app.models.booking import Booking
from app.models.cabin import Cabin
from app.models.cabin_inventory import CabinUnit, CabinUnitReservation
from app.models.cruise import Cruise, CruiseStatusEnum
from app.services.cruise_form_service import (
    cabin_amenities, cabin_deck_name, deck_slug, ensure_units, is_active_cabin, normalize_view_type,
    ship_decks,
)

HOLD_MINUTES = 15            # a picked seat is kept this long while the traveler fills the form
PAYMENT_WINDOW_MINUTES = 45  # once a booking exists, its seats wait this long for payment
MAX_HOLDS = 15               # same cap as passengers per booking

BOOKED_STATUSES = {"confirmed", "completed", "cancel_requested"}
DEAD_STATUSES = {"cancelled", "canceled", "refunded", "rejected", "failed", "expired"}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: Optional[datetime]) -> Optional[datetime]:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _trip_ended(booking: Booking) -> bool:
    """True once the sailing is over — its cabins are free for new bookings."""
    from app.services.booking_refund_service import _parse_departure_date

    end = _parse_departure_date(booking.return_date) if booking.return_date else None
    if end is None and booking.departure_date:
        start = _parse_departure_date(booking.departure_date)
        if start is not None:
            digits = re.search(r"\d+", str(booking.cruise.Duration if booking.cruise else "") or "")
            end = start + timedelta(days=int(digits.group()) if digits else 0)
    return bool(end and end < date.today())


def _is_unpaid(booking: Optional[Booking]) -> bool:
    """A booking that exists but hasn't been paid yet — its cabins are on hold."""
    if booking is None:
        return False
    status = (booking.booking_status or "").lower()
    return status not in BOOKED_STATUSES and status not in DEAD_STATUSES


def _owned_by(res: CabinUnitReservation, holder_key: Optional[str]) -> bool:
    """True while `holder_key` may still change this reservation: it is their
    pick, or a cabin of their own booking that hasn't been paid."""
    if not holder_key or res.holder_key != holder_key:
        return False
    return res.booking_id is None or _is_unpaid(res.booking)


def _trip_window(booking: Booking):
    """(first day, last day) of a booking's trip, or None when its dates can't be read."""
    from app.services.booking_refund_service import _parse_departure_date

    start = _parse_departure_date(booking.departure_date) if booking.departure_date else None
    if start is None:
        return None
    end = _parse_departure_date(booking.return_date) if booking.return_date else None
    if end is None:
        digits = re.search(r"\d+", str(booking.cruise.Duration if booking.cruise else "") or "")
        end = start + timedelta(days=max(int(digits.group()) - 1, 0) if digits else 0)
    return start, end


def _other_sailing(booking: Booking, window) -> bool:
    """True when a booking is for a different sailing than `window` (the one
    on sale) — their days don't overlap, so its cabins don't block this one."""
    if not window:
        return False
    trip = _trip_window(booking)
    return bool(trip and (trip[1] < window[0] or trip[0] > window[1]))


def reservation_state(res: CabinUnitReservation, now: Optional[datetime] = None, window=None) -> Optional[str]:
    """'booked' | 'held' | None (the reservation no longer blocks the unit).
    window: (start, end) of the sailing on sale — a booking for another
    sailing of the cruise doesn't block it."""
    if res.status == "released":
        return None
    now = now or _now()
    expires = _aware(res.expires_at)
    booking = res.booking
    if booking is not None:
        status = (booking.booking_status or "").lower()
        if status in DEAD_STATUSES:
            return None
        if _other_sailing(booking, window):
            return None
        if status in BOOKED_STATUSES:
            return None if _trip_ended(booking) else "booked"
    return "held" if expires and expires > now else None


class InventoryService:
    def __init__(self, db: Session):
        self.db = db

    # ── internal ───────────────────────────────────────────────────────────

    def _live_reservations(self, cruise_id: int) -> list:
        """(reservation, state) for every reservation still blocking a unit."""
        now = _now()
        rows = (
            self.db.query(CabinUnitReservation)
            .options(joinedload(CabinUnitReservation.booking).joinedload(Booking.cruise))
            .filter(CabinUnitReservation.cruise_id == cruise_id, CabinUnitReservation.status != "released")
            .all()
        )
        # Seats are per sailing: only bookings for the sailing on sale count
        from app.services.cruise_schedule import bookable_sailing
        cruise = self.db.get(Cruise, cruise_id)
        window = bookable_sailing(cruise) if cruise else None
        live = []
        for res in rows:
            state = reservation_state(res, now, window)
            if state:
                live.append((res, state))
        return live

    def _unit_states(self, cruise_id: int) -> dict:
        """{unit_id: (state, reservation)} — 'booked' wins over 'held'."""
        states: dict = {}
        for res, state in self._live_reservations(cruise_id):
            current = states.get(res.unit_id)
            if current is None or (state == "booked" and current[0] != "booked"):
                states[res.unit_id] = (state, res)
        return states

    def occupied_unit_ids(self, cruise_id: int) -> set:
        return set(self._unit_states(cruise_id).keys())

    def cabin_type_seats(self, cruise_id: int) -> dict:
        """{cabin_id: {"total", "available"}} for the cruise's cabin types that
        have seat inventory. Empty when the cruise has none (no seat map)."""
        cabins = self._active_cabins(cruise_id)
        self._sync_units(cabins)
        occupied = self.occupied_unit_ids(cruise_id)
        result = {}
        for cabin in cabins:
            units = cabin.units or []
            if units:
                result[cabin.id] = {
                    "total": len(units),
                    "available": sum(1 for u in units if u.id not in occupied),
                }
        return result

    def seat_summary(self, cruise_id: int) -> dict:
        """Seats of the sailing on sale: {"total", "available", "held", "booked"}
        (total 0 = the cruise has no seat inventory). The Explore cards' "Sold
        out" — every seat booked — comes from this."""
        cabins = self._active_cabins(cruise_id)
        self._sync_units(cabins)
        unit_ids = {u.id for c in cabins for u in (c.units or [])}
        summary = {"total": len(unit_ids), "available": 0, "held": 0, "booked": 0}
        if unit_ids:
            states = self._unit_states(cruise_id)
            for unit_id in unit_ids:
                summary[states.get(unit_id, ("available", None))[0]] += 1
        return summary

    def _active_cabins(self, cruise_id: int) -> list:
        cabins = (
            self.db.query(Cabin)
            .options(joinedload(Cabin.deck))
            .filter(Cabin.cruise_id == cruise_id)
            .order_by(Cabin.id.asc())
            .all()
        )
        return [c for c in cabins if is_active_cabin(c)]

    def _sync_units(self, cabins: list, commit: bool = True) -> None:
        """Cabin types saved before seat inventory existed (or through the old
        cabin builder) get their unit rows the first time they're looked at.
        commit=False only flushes — for callers running inside a savepoint."""
        changed = False
        for cabin in cabins:
            if (cabin.totalcabins or 0) > 0 and len(cabin.units or []) < cabin.totalcabins:
                ensure_units(self.db, cabin, occupied_unit_ids=set())
                changed = True
        if changed and commit:
            self.db.commit()

    def _get_cruise(self, cruise_id: int, public: bool = True) -> Cruise:
        query = self.db.query(Cruise).filter(Cruise.id == cruise_id, Cruise.is_deleted == False)  # noqa: E712
        if public:
            query = query.filter(Cruise.Status == CruiseStatusEnum.ACTIVE)
        cruise = query.first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise not found")
        return cruise

    # ── traveler seat map ──────────────────────────────────────────────────

    def availability(self, cruise_id: int, holder_key: Optional[str] = None) -> dict:
        self._get_cruise(cruise_id)
        cabins = self._active_cabins(cruise_id)
        self._sync_units(cabins)
        states = self._unit_states(cruise_id)

        units, summary = [], {"total": 0, "available": 0, "held": 0, "booked": 0}
        decks = ship_decks(cabins)   # every deck of this ship, bottom → top
        for cabin in cabins:
            amenities = cabin_amenities(cabin)
            deck = deck_slug(cabin_deck_name(cabin))
            deck_name, deck_order = decks[deck]
            view_type = cabin.view_type or normalize_view_type(None, cabin.cabin_type)
            for unit in sorted(cabin.units or [], key=lambda u: u.position or 0):
                state, res = states.get(unit.id, ("available", None))
                mine = bool(res and _owned_by(res, holder_key))
                summary["total"] += 1
                summary[state] += 1
                units.append({
                    "inventory_unit_id": unit.id,
                    "cabin_id": cabin.id,
                    "cabin_code": unit.cabin_code,
                    "cabin_type": cabin.cabin_type,
                    "view_type": view_type,
                    "deck": deck,
                    "deck_name": deck_name,
                    "deck_order": deck_order,
                    "price": float(cabin.price or 0),
                    "amenities": amenities,
                    "status": state,
                    "held_by_current_requester": mine and state == "held",
                    "hold_id": res.id if mine else None,
                    "hold_expires_at": _aware(res.expires_at).isoformat() if mine and res.expires_at else None,
                })
        return {
            "cruise_id": cruise_id,
            "hold_seconds": HOLD_MINUTES * 60,
            "server_time": _now().isoformat(),
            "cabins": units,
            "summary": summary,
        }

    def _my_holds(self, cruise_id: int, holder_key: str) -> list:
        now = _now()
        rows = (
            self.db.query(CabinUnitReservation)
            .filter(
                CabinUnitReservation.cruise_id == cruise_id,
                CabinUnitReservation.holder_key == holder_key,
                CabinUnitReservation.booking_id.is_(None),
                CabinUnitReservation.status == "held",
            )
            .all()
        )
        return [r for r in rows if r.expires_at and _aware(r.expires_at) > now]

    def _my_pending(self, cruise_id: int, holder_key: str, exclude_booking_id: Optional[int] = None) -> list:
        """This traveler's cabins that sit on their own unpaid booking(s) of the
        cruise — an earlier attempt they can still change or carry over."""
        rows = [
            res for res, state in self._live_reservations(cruise_id)
            if state == "held" and res.booking_id is not None and res.booking_id != exclude_booking_id
            and _owned_by(res, holder_key)
        ]
        return sorted(rows, key=lambda r: (r.booking_id, r.passenger_index if r.passenger_index is not None else 0, r.id))

    def hold(self, cruise_id: int, unit_id: int, holder_key: str, user_id: Optional[int] = None) -> dict:
        self._get_cruise(cruise_id)
        # Row lock so two travelers clicking the same cabin can't both get it
        unit = (
            self.db.query(CabinUnit)
            .filter(CabinUnit.id == unit_id, CabinUnit.cruise_id == cruise_id)
            .with_for_update()
            .first()
        )
        if not unit or not unit.cabin or not is_active_cabin(unit.cabin):
            raise HTTPException(status_code=404, detail="Cabin not found on this cruise")

        expires = _now() + timedelta(minutes=HOLD_MINUTES)
        mine = self._my_holds(cruise_id, holder_key)
        state = self._unit_states(cruise_id).get(unit.id)

        if state:
            current, res = state
            if current == "held" and _owned_by(res, holder_key):
                if res.booking_id is not None:
                    # A cabin of their own unpaid booking — already theirs, and
                    # it keeps that booking's payment window.
                    return self._hold_out(res, unit)
                reservation = res      # already mine — just keep it alive
            else:
                raise HTTPException(status_code=409, detail="This cabin was just taken. Please choose another one.")
        else:
            if len(mine) + len(self._my_pending(cruise_id, holder_key)) >= MAX_HOLDS:
                raise HTTPException(status_code=400, detail=f"You can select at most {MAX_HOLDS} cabins.")
            reservation = CabinUnitReservation(
                unit_id=unit.id, cruise_id=cruise_id, holder_key=holder_key, user_id=user_id, status="held",
            )
            self.db.add(reservation)

        # All of a traveler's holds run on one clock, restarted by their latest pick
        reservation.expires_at = expires
        for other in mine:
            other.expires_at = expires
        self._purge_stale(holder_key)
        self.db.commit()
        self.db.refresh(reservation)
        return self._hold_out(reservation, unit)

    def _purge_stale(self, holder_key: str) -> None:
        """Drop this traveler's dead holds so the table doesn't grow forever."""
        now = _now()
        rows = (
            self.db.query(CabinUnitReservation)
            .filter(CabinUnitReservation.holder_key == holder_key, CabinUnitReservation.booking_id.is_(None))
            .all()
        )
        for res in rows:
            if res.status == "released" or not res.expires_at or _aware(res.expires_at) <= now:
                self.db.delete(res)

    def _hold_out(self, res: CabinUnitReservation, unit: CabinUnit) -> dict:
        cabin = unit.cabin
        return {
            "hold_id": res.id,
            "inventory_unit_id": unit.id,
            "cabin_id": cabin.id,
            "cabin_code": unit.cabin_code,
            "cabin_type": cabin.cabin_type,
            "price": float(cabin.price or 0),
            "expires_at": _aware(res.expires_at).isoformat() if res.expires_at else None,
            "hold_seconds": HOLD_MINUTES * 60,
        }

    def release(self, hold_id: int, holder_key: str) -> dict:
        res = (
            self.db.query(CabinUnitReservation)
            .filter(CabinUnitReservation.id == hold_id, CabinUnitReservation.holder_key == holder_key)
            .first()
        )
        if res and _owned_by(res, holder_key):
            self.db.delete(res)
            self.db.commit()
        return {"released": True}

    def release_all(self, cruise_id: int, holder_key: str) -> dict:
        """Give up every cabin this traveler still controls on the cruise —
        their picks and the cabins of their own unpaid booking. Cabins of a
        paid booking are never touched."""
        rows = (
            self.db.query(CabinUnitReservation)
            .options(joinedload(CabinUnitReservation.booking))
            .filter(
                CabinUnitReservation.cruise_id == cruise_id,
                CabinUnitReservation.holder_key == holder_key,
            )
            .all()
        )
        released = 0
        for res in rows:
            if _owned_by(res, holder_key):
                self.db.delete(res)
                released += 1
        self.db.commit()
        return {"released": released}

    # ── bookings ───────────────────────────────────────────────────────────

    def attach_to_booking(self, booking: Booking, holder_key: Optional[str], unit_ids: Optional[list]) -> list:
        """Give the booking one cabin per passenger. Uses the cabins the traveler
        picked on the seat map; any passenger without one is given a free cabin
        of the booking's cabin type, so a cruise with seat inventory never ends
        up with a seatless booking. Returns the cabin codes in passenger order.
        Cruises without seat inventory are left alone (returns []).

        A retry (the traveler went back, or paying failed and a new booking was
        created) supersedes their earlier unpaid booking of this cruise: its
        cabins move over to this booking, and the ones no longer wanted go back
        on sale."""
        if not booking.cruise_id:
            return []
        cabins = self._active_cabins(booking.cruise_id)
        self._sync_units(cabins)
        all_units = {u.id: u for c in cabins for u in (c.units or [])}
        if not all_units:
            return []

        needed = max(1, int(booking.number_of_guests or 1))
        holder_key = (holder_key or "").strip() or f"booking-{booking.id}"
        expires = _now() + timedelta(minutes=PAYMENT_WINDOW_MINUTES)
        states = self._unit_states(booking.cruise_id)
        # Cabins of this traveler's earlier, still unpaid attempt(s)
        earlier = self._my_pending(booking.cruise_id, holder_key, exclude_booking_id=booking.id)

        chosen, seen = [], set()
        for raw in (unit_ids or []):
            try:
                unit_id = int(raw)
            except (TypeError, ValueError):
                continue
            if unit_id in seen or len(chosen) >= needed:
                continue
            seen.add(unit_id)
            unit = all_units.get(unit_id)
            if not unit:
                raise HTTPException(status_code=400, detail="A selected cabin does not belong to this cruise.")
            state = states.get(unit_id)
            if state:
                current, res = state
                if not (current == "held" and _owned_by(res, holder_key)):
                    raise HTTPException(
                        status_code=409,
                        detail=f"Cabin {unit.cabin_code} is no longer available. Please choose another cabin.",
                    )
                chosen.append((unit, res))
            else:
                chosen.append((unit, None))   # the hold lapsed but the cabin is still free

        # Nothing (or not enough) picked this time → keep the cabins of the
        # earlier attempt before handing out new ones.
        for res in earlier:
            if len(chosen) >= needed:
                break
            unit = all_units.get(res.unit_id)
            if unit and unit.id not in seen:
                seen.add(unit.id)
                chosen.append((unit, res))

        if len(chosen) < needed:
            taken = set(states.keys()) | {u.id for u, _ in chosen}
            wanted = (booking.cabin_type or "").strip().lower()
            preferred = [c for c in cabins if (c.cabin_type or "").strip().lower() == wanted] if wanted else []
            if chosen and not preferred:
                preferred = [chosen[0][0].cabin]
            pool = preferred + [c for c in cabins if c not in preferred]
            for cabin in pool:
                for unit in sorted(cabin.units or [], key=lambda u: u.position or 0):
                    if len(chosen) >= needed:
                        break
                    if unit.id not in taken:
                        taken.add(unit.id)
                        chosen.append((unit, None))
            if len(chosen) < needed:
                raise HTTPException(
                    status_code=409,
                    detail="Not enough cabins are available on this cruise for the number of passengers.",
                )

        codes = []
        for index, (unit, res) in enumerate(chosen):
            if res is None:
                res = CabinUnitReservation(
                    unit_id=unit.id, cruise_id=booking.cruise_id, holder_key=holder_key, status="held",
                )
                self.db.add(res)
            res.booking_id = booking.id
            res.user_id = booking.user_id
            res.passenger_index = index
            res.expires_at = expires
            codes.append(unit.cabin_code)

        # Picks beyond the passenger count, and cabins of the superseded
        # attempt that weren't carried over, go back on sale
        kept = {id(res) for _, res in chosen if res is not None}
        for leftover in self._my_holds(booking.cruise_id, holder_key) + earlier:
            if id(leftover) not in kept and leftover.booking_id != booking.id:
                self.db.delete(leftover)
        self.db.flush()
        return codes

    def booking_codes(self, booking_id: int) -> list:
        """Cabin codes of a booking, in passenger order."""
        rows = (
            self.db.query(CabinUnitReservation)
            .options(joinedload(CabinUnitReservation.unit))
            .filter(CabinUnitReservation.booking_id == booking_id, CabinUnitReservation.status != "released")
            .order_by(CabinUnitReservation.passenger_index.asc(), CabinUnitReservation.id.asc())
            .all()
        )
        return [r.unit.cabin_code for r in rows if r.unit]

    def booking_codes_map(self, booking_ids: list) -> dict:
        """{booking_id: [cabin codes in passenger order]} in a single query."""
        if not booking_ids:
            return {}
        rows = (
            self.db.query(CabinUnitReservation)
            .options(joinedload(CabinUnitReservation.unit))
            .filter(CabinUnitReservation.booking_id.in_(booking_ids), CabinUnitReservation.status != "released")
            .order_by(CabinUnitReservation.passenger_index.asc(), CabinUnitReservation.id.asc())
            .all()
        )
        result: dict = {}
        for res in rows:
            if res.unit:
                result.setdefault(res.booking_id, []).append(res.unit.cabin_code)
        return result

    def finalize_booking(self, booking: Booking) -> None:
        """Called when a booking is paid — from here on its cabins are booked.
        Makes sure it has one cabin per passenger: a cabin that was sold to
        someone else while the payment was pending is swapped for a free one of
        the same type, and a passenger left without a cabin (the traveler gave
        the hold up, or the booking never went through the seat map) gets one
        now. Only flushes — callers run it inside their own transaction."""
        if not booking.cruise_id:
            return
        rows = (
            self.db.query(CabinUnitReservation)
            .options(joinedload(CabinUnitReservation.unit).joinedload(CabinUnit.cabin))
            .filter(CabinUnitReservation.booking_id == booking.id, CabinUnitReservation.status != "released")
            .order_by(CabinUnitReservation.passenger_index.asc(), CabinUnitReservation.id.asc())
            .all()
        )
        live = self._live_reservations(booking.cruise_id)
        clash = {res.unit_id for res, state in live if state == "booked" and res.booking_id != booking.id}
        # A replacement must be genuinely free — not booked, and not on hold for someone else
        taken = {res.unit_id for res, _ in live} | {r.unit_id for r in rows}

        def free_unit(cabin):
            return next(
                (u for u in sorted(cabin.units or [], key=lambda u: u.position or 0) if u.id not in taken),
                None,
            ) if cabin else None

        for res in rows:
            res.expires_at = None
            if res.unit_id not in clash or not res.unit:
                continue
            replacement = free_unit(res.unit.cabin)
            if replacement:
                taken.add(replacement.id)
                res.unit_id = replacement.id

        missing = max(1, int(booking.number_of_guests or 1)) - len(rows)
        if missing > 0:
            cabins = self._active_cabins(booking.cruise_id)
            self._sync_units(cabins, commit=False)
            wanted = (booking.cabin_type or "").strip().lower()
            preferred = [c for c in cabins if (c.cabin_type or "").strip().lower() == wanted] if wanted else []
            if not preferred and rows and rows[0].unit and rows[0].unit.cabin:
                preferred = [rows[0].unit.cabin]
            pool = preferred + [c for c in cabins if c not in preferred]
            used_indexes = {r.passenger_index for r in rows if r.passenger_index is not None}
            index = 0
            for cabin in pool:
                while missing > 0:
                    unit = free_unit(cabin)
                    if not unit:
                        break
                    taken.add(unit.id)
                    while index in used_indexes:
                        index += 1
                    used_indexes.add(index)
                    self.db.add(CabinUnitReservation(
                        unit_id=unit.id, cruise_id=booking.cruise_id, holder_key=f"booking-{booking.id}",
                        user_id=booking.user_id, booking_id=booking.id, status="held",
                        passenger_index=index, expires_at=None,
                    ))
                    missing -= 1
        self.db.flush()

    # ── admin / partner cabin view ─────────────────────────────────────────

    def overview(self, cruise_id: int) -> dict:
        """Every cabin type of a cruise with its units and who holds what."""
        cruise = self._get_cruise(cruise_id, public=False)
        cabins = self._active_cabins(cruise_id)
        self._sync_units(cabins)
        states = self._unit_states(cruise_id)

        categories = []
        totals = {"total": 0, "available": 0, "held": 0, "booked": 0}
        decks = ship_decks(cabins)
        for cabin in cabins:
            counts = {"total": 0, "available": 0, "held": 0, "booked": 0}
            units = []
            for unit in sorted(cabin.units or [], key=lambda u: u.position or 0):
                state, res = states.get(unit.id, ("available", None))
                counts["total"] += 1
                counts[state] += 1
                booking = res.booking if res else None
                units.append({
                    "id": unit.id,
                    "code": unit.cabin_code,
                    "status": state,
                    "booking_reference": booking.booking_reference if booking else None,
                    "traveler_name": booking.traveler_name if booking else None,
                })
            for key, value in counts.items():
                totals[key] += value
            deck_name, deck_order = decks[deck_slug(cabin_deck_name(cabin))]
            categories.append({
                "cabin_id": cabin.id,
                "name": cabin.cabin_type,
                "deck": deck_name,
                "deck_order": deck_order,
                "price": float(cabin.price or 0),
                "amenities": cabin_amenities(cabin),
                **counts,
                "units": units,
            })
        # Bottom deck first, cabin types in the order they were listed
        categories.sort(key=lambda c: c["deck_order"])
        return {
            "cruise_id": cruise.id,
            "cruise_name": cruise.cruiseName,
            "ship_name": cruise.shipName,
            "categories": categories,
            "summary": totals,
        }
