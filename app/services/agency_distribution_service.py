"""
Distribution API — what a B2B distribution agency can do with the cruises the
admin shared with it (Listings → share icon → External Distribution):

  * browse those cruises and their full details (cabins, itinerary, amenities,
    sailing dates, live prices);
  * check live cabin availability and hold ("block") cabins for a customer —
    the same seat inventory the iCruise site uses, so a cabin held or booked
    by an agency is taken for everyone, and the other way round;
  * price a booking, book it, confirm it once the agency has the customer's
    money, look its bookings up, and cancel them.

Prices are always worked out here, never taken from the agency: base price
(± today's override) + the cabin of each passenger, less the cruise's active
discount, plus 8% tax — the same rule as a booking on the iCruise site.

Each agency customer session has its own hold token (any 16–64 characters
A–Z a–z 0–9 _ -). It is stored namespaced by agency, so one agency can never
see or release another agency's holds, or a traveler's.
"""
import hashlib
import os
import re
import uuid
from datetime import date
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.services.cruise_schedule import traveler_dates
from app.models.agency import DistributionAgency
from app.models.booking import Booking
from app.models.cabin_inventory import CabinUnitReservation
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.cruise_distribution import CruiseDistribution
from app.services.cruise_pricing import active_discount, apply_discount, effective_base_price
from app.services.inventory_service import (
    BOOKED_STATUSES, DEAD_STATUSES, HOLD_MINUTES, MAX_HOLDS, PAYMENT_WINDOW_MINUTES, InventoryService, _aware,
)

TAX_RATE = 0.08
_TOKEN = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def _money(value: float) -> float:
    return round(float(value or 0), 2)


class AgencyDistributionService:
    def __init__(self, db: Session, agency: DistributionAgency):
        self.db = db
        self.agency = agency

    # ── cruises shared with this agency ───────────────────────────────────

    def _shared(self):
        return (
            self.db.query(Cruise)
            .join(CruiseDistribution, CruiseDistribution.cruise_id == Cruise.id)
            .filter(
                CruiseDistribution.agency_id == self.agency.id,
                Cruise.Status == CruiseStatusEnum.ACTIVE,
                Cruise.is_deleted == False,  # noqa: E712
            )
        )

    def cruise(self, cruise_id: int) -> Cruise:
        cruise = self._shared().filter(Cruise.id == cruise_id).first()
        if not cruise:
            # Same answer whether it doesn't exist or isn't shared with them
            raise HTTPException(status_code=404, detail="Cruise not found or not shared with your agency")
        return cruise

    @staticmethod
    def _dates(cruise: Cruise) -> dict:
        return {
            # The sailing on sale (the next to set sail)
            **traveler_dates(cruise),
        }

    def list_cruises(self) -> list:
        from app.api.traveler_booking import _cruise_to_card
        cruises = self._shared().order_by(Cruise.id.desc()).all()
        return [{**_cruise_to_card(c), **self._dates(c)} for c in cruises]

    def cruise_details(self, cruise_id: int) -> dict:
        from app.api.traveler_booking import _cabin_to_dict, _cruise_amenities, _cruise_to_card, _parse_itinerary
        from app.services.cruise_form_service import is_active_cabin

        cruise = self.cruise(cruise_id)
        seats = InventoryService(self.db).cabin_type_seats(cruise.id)
        details = _cruise_to_card(cruise)
        details.update(self._dates(cruise))
        # cabin_type = what a booking / quote takes as "cabin_type"
        details["cabins"] = [
            {**_cabin_to_dict(cab, seats.get(cab.id)), "cabin_type": cab.cabin_type}
            for cab in sorted(cruise.cabins, key=lambda x: x.id)
            if is_active_cabin(cab)
        ]
        details["has_seat_map"] = bool(seats)
        details["itinerary"] = _parse_itinerary(cruise)
        details["amenities"] = _cruise_amenities(cruise)
        details["pricing_rules"] = {
            "per_person": "base_price + the passenger's cabin price",
            "discount": "the active discount, off the subtotal",
            "tax_rate": TAX_RATE,
            "hold_minutes": HOLD_MINUTES,
            "payment_window_minutes": PAYMENT_WINDOW_MINUTES,
            "max_passengers": MAX_HOLDS,
        }
        return details

    # ── seat blocking ──────────────────────────────────────────────────────

    def holder(self, token: Optional[str], required: bool = True) -> Optional[str]:
        token = (token or "").strip()
        if not token:
            if required:
                raise HTTPException(status_code=400, detail="Missing hold_token")
            return None
        if not _TOKEN.match(token):
            raise HTTPException(status_code=400, detail="Invalid hold_token: use 16–64 characters A–Z a–z 0–9 _ -")
        return f"ag{self.agency.id}-{hashlib.sha256(token.encode()).hexdigest()[:40]}"

    def availability(self, cruise_id: int, token: Optional[str]) -> dict:
        self.cruise(cruise_id)
        return InventoryService(self.db).availability(cruise_id, self.holder(token, required=False))

    def hold(self, cruise_id: int, unit_id: int, token: str) -> dict:
        self.cruise(cruise_id)
        return InventoryService(self.db).hold(cruise_id, unit_id, self.holder(token))

    def release(self, hold_id: int, token: str) -> dict:
        return InventoryService(self.db).release(hold_id, self.holder(token))

    def release_all(self, cruise_id: int, token: str) -> dict:
        self.cruise(cruise_id)
        return InventoryService(self.db).release_all(cruise_id, self.holder(token))

    # ── pricing ────────────────────────────────────────────────────────────

    def _active_cabins(self, cruise: Cruise) -> list:
        from app.services.cruise_form_service import is_active_cabin
        return [c for c in sorted(cruise.cabins or [], key=lambda x: x.id) if is_active_cabin(c)]

    def _booking_cabin(self, cruise: Cruise, cabin_type: Optional[str], unit_ids: list):
        """The cabin type the booking is for: the first picked cabin's type, else
        the one asked for, else the cheapest. Prices every passenger without a
        picked cabin."""
        cabins = self._active_cabins(cruise)
        if not cabins:
            return None
        if unit_ids:
            from app.models.cabin_inventory import CabinUnit
            unit = self.db.query(CabinUnit).filter(
                CabinUnit.id == unit_ids[0], CabinUnit.cruise_id == cruise.id,
            ).first()
            if not unit or unit.cabin not in cabins:
                raise HTTPException(status_code=400, detail="A selected cabin does not belong to this cruise.")
            return unit.cabin
        if cabin_type:
            wanted = cabin_type.strip().lower()
            match = next((c for c in cabins if (c.cabin_type or "").strip().lower() == wanted), None)
            if not match:
                raise HTTPException(status_code=400, detail=f'This cruise has no "{cabin_type}" cabin.')
            return match
        priced = [c for c in cabins if c.price]
        return min(priced, key=lambda c: c.price) if priced else cabins[0]

    def _breakdown(self, cruise: Cruise, cabin_prices: list) -> dict:
        base = effective_base_price(cruise)
        subtotal = sum(base + p for p in cabin_prices)
        discount_type, discount_value = active_discount(cruise)
        discount = apply_discount(subtotal, discount_type, discount_value)
        taxable = max(0.0, subtotal - discount)
        tax = round(taxable * TAX_RATE, 2)
        return {
            "currency": "USD",
            "passengers": len(cabin_prices),
            "base_price_per_person": _money(base),
            "cabin_prices": [_money(p) for p in cabin_prices],
            "subtotal": _money(subtotal),
            "discount_type": discount_type,
            "discount_value": discount_value,
            "discount": _money(discount),
            "tax_rate": TAX_RATE,
            "tax": _money(tax),
            "total": _money(taxable + tax),
            "agency_commission_pct": self.agency.commission_rate or 0,
            "agency_commission": _money((taxable + tax) * (self.agency.commission_rate or 0) / 100),
        }

    def quote(self, cruise_id: int, passengers: int, cabin_type: Optional[str], unit_ids: list) -> dict:
        cruise = self.cruise(cruise_id)
        prices = self._cabin_prices(cruise, passengers, cabin_type, unit_ids)
        return {"cruise_id": cruise.id, "cruise_name": cruise.cruiseName, **self._breakdown(cruise, prices)}

    def _cabin_prices(self, cruise: Cruise, passengers: int, cabin_type: Optional[str], unit_ids: list) -> list:
        from app.models.cabin_inventory import CabinUnit
        default = self._booking_cabin(cruise, cabin_type, unit_ids)
        default_price = float(default.price or 0) if default else 0.0
        picked = []
        for unit_id in unit_ids[:passengers]:
            unit = self.db.query(CabinUnit).filter(CabinUnit.id == unit_id, CabinUnit.cruise_id == cruise.id).first()
            if not unit or not unit.cabin:
                raise HTTPException(status_code=400, detail="A selected cabin does not belong to this cruise.")
            picked.append(float(unit.cabin.price or 0))
        return picked + [default_price] * (passengers - len(picked))

    # ── bookings ───────────────────────────────────────────────────────────

    def _booking(self, reference: str) -> Booking:
        booking = self.db.query(Booking).filter(
            func.upper(Booking.booking_reference) == (reference or "").upper().strip(),
            Booking.agency_id == self.agency.id,
        ).first()
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")
        return booking

    def create_booking(self, data) -> dict:
        from app.models.traveler_details import TravelerDetails
        from app.api.booking_api import _normalize_gender
        from app.utils.arabic_translator import (
            normalize_flexible_date_text, translate_name_to_arabic, translate_name_to_english, translate_to_english,
        )

        cruise = self.cruise(data.cruise_id)
        holder = self.holder(data.hold_token, required=False)
        unit_ids = list(dict.fromkeys(int(u) for u in (data.cabin_unit_ids or [])))
        if len(unit_ids) > data.passengers:
            raise HTTPException(status_code=400, detail="More cabins were selected than there are passengers.")
        if unit_ids and not holder:
            raise HTTPException(status_code=400, detail="hold_token is required with cabin_unit_ids (the token that held them)")
        if data.agency_reference:
            dup = self.db.query(Booking.id).filter(
                Booking.agency_id == self.agency.id, Booking.agency_reference == data.agency_reference,
                ~func.lower(func.coalesce(Booking.booking_status, "")).in_(list(DEAD_STATUSES)),
            ).first()
            if dup:
                raise HTTPException(status_code=409, detail="You already have a booking with this agency_reference.")

        # A cruise with sailing dates is booked on its sailing on sale (the next
        # to set sail) — the agency's travel_date only counts for one without
        from app.services.cruise_schedule import all_sailings, bookable_sailing, booking_closed_reason
        sailing = bookable_sailing(cruise)
        if all_sailings(cruise) and not sailing:
            raise HTTPException(status_code=400, detail=booking_closed_reason(cruise))
        departure = sailing[0].isoformat() if sailing else (normalize_flexible_date_text(data.travel_date) or data.travel_date)
        return_day = sailing[1].isoformat() if sailing else None

        cabin = self._booking_cabin(cruise, data.cabin_type, unit_ids)
        lead = data.travelers[0]
        lead_name = translate_name_to_english(f"{lead.first_name} {lead.last_name or ''}".strip())
        booking = Booking(
            booking_reference=f"AGY-{uuid.uuid4().hex[:8].upper()}",
            booking_status="pending",
            booking_date=date.today(),
            total_amount=0,
            number_of_guests=data.passengers,
            cruise_id=cruise.id,
            cruise_name=cruise.cruiseName,
            cabin_type=cabin.cabin_type if cabin else None,
            cabin_price=float(cabin.price or 0) if cabin else 0,
            departure_date=departure,
            return_date=return_day,
            traveler_name=lead_name,
            traveler_name_ar=translate_name_to_arabic(lead_name) if lead_name else None,
            traveler_age=lead.age,
            traveler_passport=lead.passport_id_no,
            traveler_email=(lead.email or "").lower().strip() or None,
            traveler_contact=lead.phone,
            payment_method="agency",
            special_requests=translate_to_english(data.special_requests) if data.special_requests else None,
            locale=data.locale or "en",
            agency_id=self.agency.id,
            agency_reference=data.agency_reference,
        )
        self.db.add(booking)
        self.db.flush()
        for i, t in enumerate(data.travelers):
            full_name = f"{t.first_name} {t.last_name or ''}".strip()
            self.db.add(TravelerDetails(
                booking_id=booking.id,
                full_name=translate_name_to_english(full_name) or full_name,
                age=t.age,
                gender=_normalize_gender(t.gender),
                passport_id_no=t.passport_id_no,
                contact_number=t.phone or None,
                email_id=(t.email or "").lower().strip() or None,
                passenger_type="Child" if str(t.age or "").isdigit() and int(t.age) < 18 else "Adult",
                is_primary=1 if i == 0 else 0,
            ))

        # One cabin per passenger — the ones the agency held, the rest assigned
        # here. A held cabin that was taken in the meantime undoes the booking.
        inventory = InventoryService(self.db)
        try:
            inventory.attach_to_booking(booking, holder, unit_ids)   # no holder → its own key
        except HTTPException:
            self.db.rollback()
            raise

        # Price exactly the cabins this booking got
        prices = self._assigned_prices(booking.id) or self._cabin_prices(cruise, data.passengers, data.cabin_type, unit_ids)
        breakdown = self._breakdown(cruise, prices)
        booking.total_amount = breakdown["total"]
        booking.discount = breakdown["discount"]
        booking.taxes = breakdown["tax"]
        self.db.commit()
        self.db.refresh(booking)

        if data.confirm:
            self.confirm(booking.booking_reference, notify_traveler=data.notify_traveler)
            self.db.refresh(booking)
        return self.booking_out(booking)

    def _assigned_prices(self, booking_id: int) -> list:
        rows = (
            self.db.query(CabinUnitReservation)
            .filter(CabinUnitReservation.booking_id == booking_id, CabinUnitReservation.status != "released")
            .order_by(CabinUnitReservation.passenger_index.asc(), CabinUnitReservation.id.asc())
            .all()
        )
        return [float(r.unit.cabin.price or 0) for r in rows if r.unit and r.unit.cabin]

    def confirm(self, reference: str, notify_traveler: bool = True) -> dict:
        """The agency has its customer's money: the booking is confirmed and its
        cabins are booked — same as a paid booking on the iCruise site."""
        booking = self._booking(reference)
        status = (booking.booking_status or "").lower()
        if status in BOOKED_STATUSES:
            return self.booking_out(booking)          # already confirmed — nothing to do
        if status in DEAD_STATUSES:
            raise HTTPException(status_code=409, detail=f"This booking is {status} and can't be confirmed.")

        inventory = InventoryService(self.db)
        needed = max(1, int(booking.number_of_guests or 1))
        has_inventory = bool(inventory.cabin_type_seats(booking.cruise_id)) if booking.cruise_id else False
        savepoint = self.db.begin_nested()
        inventory.finalize_booking(booking)   # keeps / replaces / assigns one cabin per passenger
        if has_inventory and not self._cabins_secured(inventory, booking, needed):
            savepoint.rollback()
            raise HTTPException(
                status_code=409,
                detail="The cabins for this booking are no longer available (its payment window ran out "
                       "and they were sold). Cancel it and book again.",
            )
        savepoint.commit()

        from app.utils.commission_snapshot import snapshot_commission
        snapshot_commission(booking, self.db)
        rate = float(self.agency.commission_rate or 0)
        booking.agency_commission_pct = rate
        booking.agency_commission_amount = _money((booking.total_amount or 0) * rate / 100)
        booking.booking_status = "confirmed"
        booking.payment_method = "agency"
        booking.payment_reference = booking.agency_reference or f"agency:{self.agency.agency_code}"
        self.db.commit()
        self.db.refresh(booking)

        from app.services.notification_service import notify_booking_status
        notify_booking_status(self.db, booking, "confirmed")
        try:
            from app.api.eticket_api import ensure_eticket_for_booking
            ensure_eticket_for_booking(self.db, booking)
        except Exception:
            pass
        if notify_traveler and booking.traveler_email:
            try:
                from app.services.email_service import EmailService
                pax = list(getattr(booking, "passengers", None) or [])
                EmailService(self.db).send_booking_confirmation(
                    to_email=booking.traveler_email,
                    traveler_name=booking.traveler_name or "Traveler",
                    booking_reference=booking.booking_reference,
                    cruise_name=booking.cruise_name or "",
                    travel_dates=f"{booking.departure_date or ''} - {booking.return_date or ''}".strip(" -"),
                    cabin_type=booking.cabin_type or "",
                    cruise_id=booking.cruise_id,
                    locale=getattr(booking, "locale", "en"),
                    passenger_count=len(pax) or booking.number_of_guests or 1,
                    passenger_names=[p.full_name for p in pax if p.full_name],
                )
            except Exception:
                pass   # email trouble never blocks a confirmation
        return self.booking_out(booking)

    def _cabins_secured(self, inventory: InventoryService, booking: Booking, needed: int) -> bool:
        """One cabin per passenger, and none of them booked by anyone else.
        (finalize_booking swaps a cabin sold in the meantime for a free one of
        the same type — but keeps the clashing one when there's none left.)"""
        rows = (
            self.db.query(CabinUnitReservation)
            .filter(CabinUnitReservation.booking_id == booking.id, CabinUnitReservation.status != "released")
            .all()
        )
        if len(rows) < needed:
            return False
        sold = {
            res.unit_id for res, state in inventory._live_reservations(booking.cruise_id)
            if state == "booked" and res.booking_id != booking.id
        }
        return not any(r.unit_id in sold for r in rows)

    def cancel(self, reference: str, reason: Optional[str]) -> dict:
        """Not confirmed yet → cancelled, and its cabins go back on sale.
        Confirmed → a cancellation request with the standard refund policy,
        which the iCruise admin settles with the agency (Refund dashboard)."""
        from app.services.booking_refund_service import _refund_percentage
        from app.services.notification_service import notify_booking_status, notify_refund_event
        from app.repositories.booking_refund_repository import BookingRefundRepository

        booking = self._booking(reference)
        status = (booking.booking_status or "").lower()
        if status in ("cancelled", "canceled", "cancel_requested", "refunded"):
            raise HTTPException(status_code=400, detail="This booking is already cancelled or awaiting cancellation.")
        reason = (reason or "Cancelled by agency").strip()[:500]

        if status != "confirmed":
            booking.booking_status = "cancelled"
            self.db.commit()
            notify_booking_status(self.db, booking, "cancelled")
            return {**self.booking_out(booking), "refund": None}

        booking.booking_status = "cancel_requested"
        repo = BookingRefundRepository(self.db)
        refund = repo.get_by_booking_id(booking.id)
        if not refund:
            pct = _refund_percentage(booking.departure_date, booking.booking_date)
            refund_amount = round((booking.total_amount or 0.0) * pct, 2)
            refund = repo.create(
                booking_id=booking.id,
                refund_reference=f"REF{date.today().year}{booking.id:04d}",
                reason=f"[Agency {self.agency.agency_code}] {reason}",
                eligibility="Eligible" if pct > 0 else "Not Eligible",
                original_amount=booking.total_amount,
                cancellation_fee=round((booking.total_amount or 0.0) - refund_amount, 2),
                refund_amount=refund_amount,
                refund_method="manual",     # settled with the agency, not to a card / wallet
                refund_status="Processing",
            )
        self.db.commit()
        notify_refund_event(self.db, booking.booking_reference, booking.cruise_name, "refund_initiated", "Agency Cancellation Request")
        return {
            **self.booking_out(booking),
            "refund": {
                "refund_reference": refund.refund_reference,
                "refund_amount": refund.refund_amount,
                "cancellation_fee": refund.cancellation_fee,
                "refund_status": refund.refund_status,
            },
        }

    def list_bookings(self, status: Optional[str], limit: int, offset: int) -> dict:
        query = self.db.query(Booking).filter(Booking.agency_id == self.agency.id)
        if status:
            query = query.filter(func.lower(Booking.booking_status) == status.lower().strip())
        total = query.count()
        rows = query.order_by(Booking.id.desc()).offset(offset).limit(limit).all()
        codes = InventoryService(self.db).booking_codes_map([b.id for b in rows])
        return {"total": total, "items": [self.booking_out(b, codes.get(b.id, []), brief=True) for b in rows]}

    def booking_details(self, reference: str) -> dict:
        return self.booking_out(self._booking(reference))

    def booking_out(self, booking: Booking, cabin_codes: Optional[list] = None, brief: bool = False) -> dict:
        if cabin_codes is None:
            cabin_codes = InventoryService(self.db).booking_codes(booking.id)
        expires = None
        if (booking.booking_status or "").lower() == "pending":
            row = (
                self.db.query(func.max(CabinUnitReservation.expires_at))
                .filter(CabinUnitReservation.booking_id == booking.id)
                .scalar()
            )
            expires = _aware(row).isoformat() if row else None
        out = {
            "booking_reference": booking.booking_reference,
            "agency_reference": booking.agency_reference,
            "status": booking.booking_status,
            "cruise_id": booking.cruise_id,
            "cruise_name": booking.cruise_name,
            "travel_date": booking.departure_date,
            "passengers": booking.number_of_guests,
            "cabin_type": booking.cabin_type,
            "cabin_codes": cabin_codes,
            "lead_traveler": booking.traveler_name,
            "total_amount": _money(booking.total_amount),
            "currency": "USD",
            "booked_on": booking.booking_date.isoformat() if booking.booking_date else None,
            "confirm_before": expires,   # a pending booking's cabins are held until then
        }
        if brief:
            return out
        out.update({
            "discount": _money(booking.discount),
            "tax": _money(booking.taxes),
            "agency_commission_pct": booking.agency_commission_pct,
            "agency_commission_amount": booking.agency_commission_amount,
            "contact": {"email": booking.traveler_email, "phone": booking.traveler_contact},
            "special_requests": booking.special_requests,
            "travelers": [
                {
                    "full_name": p.full_name, "age": p.age, "gender": p.gender,
                    "passport_id_no": p.passport_id_no, "email": p.email_id, "phone": p.contact_number,
                    "passenger_type": p.passenger_type, "is_primary": bool(p.is_primary),
                }
                for p in (getattr(booking, "passengers", None) or [])
            ],
            "eticket": self._eticket(booking),
        })
        return out

    def _eticket(self, booking: Booking) -> Optional[dict]:
        if (booking.booking_status or "").lower() not in BOOKED_STATUSES:
            return None
        from app.models.eticket import ETicket
        ticket = self.db.query(ETicket).filter(ETicket.booking_id == booking.id).first()
        if not ticket:
            return None
        return {
            "ticket_id": ticket.ticket_id,
            "qr_code_url": f"/api/media/etickets/{os.path.basename(ticket.qr_code_path)}" if ticket.qr_code_path else None,
            "pdf_url": f"/api/media/etickets/pdf/{os.path.basename(ticket.pdf_path)}" if ticket.pdf_path else None,
        }
