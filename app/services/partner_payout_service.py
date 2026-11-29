from datetime import date, datetime, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.models.booking import Booking
from app.models.cruise import Cruise
from app.models.partner_payout import PartnerPayout
from app.models.user import User


def _commission_type(b: Booking) -> str:
    pct = float(b.commission_pct or 0)
    amt = float(b.commission_amount or 0)
    if pct > 0:
        return "percentage"
    if amt > 0:
        return "flat"
    return "none"


def _payout_info(b: Booking, payout: Optional[PartnerPayout], run, open_run, today: date) -> dict:
    """The booking's payment in Partner Payouts: paid (when, how, how much after
    Stripe's fees) or still to pay (its payment date — the day before the
    sailing — a scheduled Auto Pay, or the last cancelled attempt)."""
    from app.services.partner_payout_schedule_service import PartnerPayoutScheduleService, _sailing, sailing_label

    start, end = _sailing(b)
    info = {
        "sailing_start": start.isoformat() if start else None,
        "sailing_label": sailing_label(start, end),
        "payout_state": None,
        "payout_date": None,
        "payout_method": None,
        "payout_paid_amount": None,
        "payout_fee": 0.0,
        "payout_transfer_id": None,
        "payout_transfer_reference": None,
        "payout_reason": None,
    }
    if payout:
        info.update(
            payout_state="paid",
            payout_date=payout.processed_at.date().isoformat() if payout.processed_at else None,
            payout_method=("Manual Pay" if run.mode == "manual" else "Auto Pay · Stripe") if run else "Recorded payout",
            payout_paid_amount=round(float(payout.payout_amount or 0), 2),
            payout_fee=round(float(payout.fee_amount or 0), 2),
            payout_transfer_id=run.stripe_transfer_id if run else None,
            payout_transfer_reference=run.manual_reference if run else None,
        )
        return info
    due = PartnerPayoutScheduleService.due_date(start)
    info.update(payout_state="due" if due is None or due <= today else "upcoming",
                payout_date=due.isoformat() if due else None)
    if open_run is not None and open_run.status == "scheduled":
        info.update(payout_state="scheduled",
                    payout_date=open_run.scheduled_for.isoformat() if open_run.scheduled_for else info["payout_date"])
    elif open_run is not None and open_run.status == "processing":
        info.update(payout_state="processing")
    elif open_run is not None and open_run.status == "cancelled":
        info.update(payout_state="cancelled", payout_reason=open_run.reason)
    return info


def _row(b: Booking, partner: Optional[User], payout: Optional[PartnerPayout], info: Optional[dict] = None) -> dict:
    amount     = float(b.total_amount or 0)
    commission = float(b.commission_amount or 0)
    return {
        "booking_id":        b.id,
        "booking_reference": b.booking_reference,
        "booking_date":      str(b.booking_date) if b.booking_date else None,
        "booking_status":    b.booking_status,
        "partner_id":        partner.id if partner else None,
        "partner_name":      (partner.full_name or partner.email) if partner else None,
        "cruise_id":         b.cruise_id,
        "cruise_name":       (b.cruise.cruiseName if b.cruise else None) or b.cruise_name,
        "traveler_name":     b.traveler_name,
        "amount":            round(amount, 2),
        "commission":        round(commission, 2),
        "commission_pct":    float(b.commission_pct or 0),
        "commission_type":   _commission_type(b),
        "partner_payout":    round(amount - commission, 2),
        "payment_method":    b.payment_method,
        # Only confirmed (paid) bookings are listed, so the payment is in
        "payment_status":    "received" if (b.booking_status or "").lower() == "confirmed" else (b.booking_status or "—"),
        "payout_status":     "processed" if payout else "pending",
        "payout_reference":  payout.reference if payout else None,
        "payout_notes":      payout.notes if payout else None,
        "payout_processed_at": payout.processed_at.isoformat() if payout and payout.processed_at else None,
        **(info or {}),
    }


class PartnerPayoutService:
    """Admin view of per-booking commission vs. partner payout, and payout processing."""

    def __init__(self, db: Session):
        self.db = db

    def _base_query(self):
        # Partner-owned cruises only (an admin-owned cruise has no partner to pay).
        # Confirmed bookings are payable; anything already paid out stays listed
        # even if its status changed afterwards.
        paid_out_ids = self.db.query(PartnerPayout.booking_id)
        return (
            self.db.query(Booking)
            .join(Cruise, Booking.cruise_id == Cruise.id)
            .filter(Cruise.partner_id.isnot(None))
            .filter(or_(func.lower(Booking.booking_status) == "confirmed", Booking.id.in_(paid_out_ids)))
            .options(joinedload(Booking.cruise))
        )

    def list_rows(self, search: Optional[str] = None, payout_status: Optional[str] = None) -> list[dict]:
        query = self._base_query()
        if search:
            like = f"%{search.strip()}%"
            query = query.outerjoin(User, User.id == Cruise.partner_id).filter(or_(
                Booking.booking_reference.ilike(like),
                Booking.cruise_name.ilike(like),
                Cruise.cruiseName.ilike(like),
                Booking.traveler_name.ilike(like),
                User.full_name.ilike(like),
            ))
        bookings = query.order_by(Booking.booking_date.desc(), Booking.id.desc()).all()

        partner_ids = {b.cruise.partner_id for b in bookings if b.cruise and b.cruise.partner_id}
        partners = {u.id: u for u in self.db.query(User).filter(User.id.in_(partner_ids))} if partner_ids else {}
        payouts = {
            p.booking_id: p
            for p in self.db.query(PartnerPayout).filter(PartnerPayout.booking_id.in_([b.id for b in bookings]))
        } if bookings else {}

        from app.services.partner_payout_schedule_service import _sailing

        runs_by_ref, open_runs = self._runs(partner_ids, {p.reference for p in payouts.values() if p.reference})
        estimates = self._fee_estimates(bookings, payouts)
        today = date.today()
        rows = []
        for b in bookings:
            payout = payouts.get(b.id)
            partner_id = b.cruise.partner_id if b.cruise else None
            open_run = None if payout else open_runs.get((partner_id, b.cruise_id, _sailing(b)[0]))
            info = _payout_info(b, payout, runs_by_ref.get(payout.reference) if payout else None, open_run, today)
            info.update(estimates.get(b.id, {"payout_estimated_fee": None, "payout_estimated_net": None}))
            rows.append(_row(b, partners.get(partner_id), payout, info))
        if payout_status in ("pending", "processed"):
            rows = [r for r in rows if r["payout_status"] == payout_status]
        return rows

    def _fee_estimates(self, bookings, payouts) -> dict:
        """Unpaid bookings: their part of Stripe's fee estimate on their sailing's
        payment (Partner Payouts pays a sailing at once) — split by share, the
        way a payment records it — and what the partner receives after it."""
        from collections import defaultdict
        from app.repositories.partner_account_repository import PartnerAccountRepository
        from app.services import partner_bank_verification as bank_check, payout_fees
        from app.services.partner_payout_schedule_service import _sailing, _share

        groups = defaultdict(list)
        for b in bookings:
            if b.id not in payouts and b.cruise and (b.booking_status or "").lower() == "confirmed":
                groups[(b.cruise.partner_id, b.cruise_id, _sailing(b)[0])].append(b)
        repo = PartnerAccountRepository(self.db)
        accounts = {pid: repo.get_primary(pid) for pid in {key[0] for key in groups}}
        out = {}
        for (pid, _, _), group in groups.items():
            account = accounts.get(pid)
            total = round(sum(_share(b) for b in group), 2)
            est = payout_fees.estimate(bank_check.provider_for(account), account.country if account else None,
                                       account.currency if account else None, total)
            allocated = 0.0
            for i, b in enumerate(group):
                fee = round(est["total"] - allocated, 2) if i == len(group) - 1 else round(est["total"] * _share(b) / (total or 1), 2)
                allocated += fee
                out[b.id] = {"payout_estimated_fee": fee, "payout_estimated_net": round(_share(b) - fee, 2)}
        return out

    def _runs(self, partner_ids, references):
        """Partner Payouts payments: by reference, and each sailing's latest one."""
        from app.models.partner_payout_run import PartnerPayoutRun

        by_ref, latest = {}, {}
        if references:
            by_ref = {r.reference: r for r in self.db.query(PartnerPayoutRun).filter(PartnerPayoutRun.reference.in_(references))}
        if partner_ids:
            for run in (self.db.query(PartnerPayoutRun)
                        .filter(PartnerPayoutRun.partner_id.in_(partner_ids), PartnerPayoutRun.cruise_id.isnot(None))
                        .order_by(PartnerPayoutRun.id.asc())):
                latest[(run.partner_id, run.cruise_id, run.sailing_start)] = run
        return by_ref, latest

    def process(self, booking_reference: str, admin_id: Optional[int],
                reference: Optional[str] = None, notes: Optional[str] = None) -> dict:
        booking = (
            self._base_query()
            .filter(func.upper(Booking.booking_reference) == booking_reference.upper().strip())
            .first()
        )
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found or not payable to a partner")
        if (booking.booking_status or "").lower() != "confirmed":
            raise HTTPException(status_code=400, detail="Only confirmed (paid) bookings can be paid out")
        if self.db.query(PartnerPayout).filter(PartnerPayout.booking_id == booking.id).first():
            raise HTTPException(status_code=409, detail="Payout already processed for this booking")

        partner_id = booking.cruise.partner_id if booking.cruise else None
        amount     = float(booking.total_amount or 0)
        commission = float(booking.commission_amount or 0)
        payout = PartnerPayout(
            booking_id=booking.id,
            partner_id=partner_id,
            booking_amount=round(amount, 2),
            commission_amount=round(commission, 2),
            payout_amount=round(amount - commission, 2),
            status="processed",
            reference=(reference or "").strip() or None,
            notes=(notes or "").strip() or None,
            processed_by_admin_id=admin_id,
            processed_at=datetime.now(timezone.utc),
        )
        self.db.add(payout)
        self.db.commit()
        self.db.refresh(payout)

        # Best-effort: tell the partner their payout went out
        if partner_id:
            try:
                from app.services.notification_service import NotificationService
                NotificationService(self.db).create(
                    type="payout_processed",
                    title="Payout Processed",
                    message=f"{booking.booking_reference} — ${payout.payout_amount:,.2f} paid out",
                    reference=booking.booking_reference,
                    section="bookings",
                    partner_id=partner_id,
                )
            except Exception:
                import logging
                logging.getLogger(__name__).exception("Payout notification failed")

        partner = self.db.query(User).filter(User.id == partner_id).first() if partner_id else None
        return _row(booking, partner, payout)


class PartnerEarningsService:
    """Partner-side "Earnings & Payouts": what each confirmed booking on the
    partner's own cruises earned, what iCruise kept as commission, and whether
    the partner's share has been paid out yet."""

    def __init__(self, db: Session):
        self.db = db

    def _bookings(self, partner_user_id: int):
        paid_out_ids = self.db.query(PartnerPayout.booking_id)
        return (
            self.db.query(Booking)
            .join(Cruise, Booking.cruise_id == Cruise.id)
            .filter(Cruise.partner_id == partner_user_id)
            .filter(or_(func.lower(Booking.booking_status) == "confirmed", Booking.id.in_(paid_out_ids)))
            .options(joinedload(Booking.cruise))
        )

    @staticmethod
    def _row(b: Booking, payout: Optional[PartnerPayout]) -> dict:
        amount     = float(b.total_amount or 0)
        commission = float(b.commission_amount or 0)
        return {
            "booking_reference": b.booking_reference,
            "date":              str(b.booking_date) if b.booking_date else None,
            "cruise_name":       (b.cruise.cruiseName if b.cruise else None) or b.cruise_name,
            "traveler_name":     b.traveler_name,
            "booking_amount":    round(amount, 2),
            "commission":        round(commission, 2),
            "commission_pct":    float(b.commission_pct or 0),
            "payout":            round(amount - commission, 2),
            # "Confirmed" = iCruise has paid this booking's share out to the partner
            "status":            "Confirmed" if payout else "Pending",
            "payout_processed_at": payout.processed_at.isoformat() if payout and payout.processed_at else None,
        }

    def overview(self, partner_user_id: int, search: Optional[str] = None, status: Optional[str] = None) -> dict:
        bookings = (
            self._bookings(partner_user_id)
            .order_by(Booking.booking_date.desc(), Booking.id.desc())
            .all()
        )
        payouts = {
            p.booking_id: p
            for p in self.db.query(PartnerPayout).filter(PartnerPayout.booking_id.in_([b.id for b in bookings]))
        } if bookings else {}
        rows = [self._row(b, payouts.get(b.id)) for b in bookings]

        # Cards always describe every booking, whatever the table is filtered to.
        # Earnings count once iCruise has paid them out to the partner's bank;
        # what's still on its way shows as Pending Payout.
        paid = [r for r in rows if r["status"] == "Confirmed"]
        summary = {
            "total_booking_revenue":  round(sum(r["booking_amount"] for r in paid), 2),
            "commission_paid":        round(sum(r["commission"] for r in paid), 2),
            "total_partner_earnings": round(sum(r["payout"] for r in paid), 2),
            "pending_payout":         round(sum(r["payout"] for r in rows if r["status"] == "Pending"), 2),
        }

        wanted = (status or "").strip().lower()
        if wanted in ("confirmed", "pending"):
            rows = [r for r in rows if r["status"].lower() == wanted]
        query = (search or "").strip().lower()
        if query:
            rows = [
                r for r in rows
                if query in (r["booking_reference"] or "").lower()
                or query in (r["traveler_name"] or "").lower()
                or query in (r["cruise_name"] or "").lower()
            ]
        return {"summary": summary, "rows": rows}

    def history(self, partner_user_id: int, booking_reference: str) -> dict:
        booking = (
            self._bookings(partner_user_id)
            .filter(func.upper(Booking.booking_reference) == booking_reference.upper().strip())
            .first()
        )
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")
        payout = self.db.query(PartnerPayout).filter(PartnerPayout.booking_id == booking.id).first()
        row = self._row(booking, payout)

        events = [
            {
                "key": "booked",
                "title": "Booking confirmed",
                "detail": f"{row['cruise_name'] or 'Cruise'} — {booking.number_of_guests or 1} guest(s)",
                "amount": row["booking_amount"],
                "date": row["date"],
                "done": True,
            },
            {
                "key": "payment",
                "title": "Payment received by iCruise",
                "detail": f"Paid by {(booking.payment_method or 'card').title()}"
                          + (f" · Ref {booking.payment_reference}" if booking.payment_reference else ""),
                "amount": row["booking_amount"],
                "date": row["date"],
                "done": True,
            },
            {
                "key": "commission",
                "title": "iCruise commission deducted",
                "detail": f"{row['commission_pct']:g}% of the booking amount" if row["commission_pct"] else "Flat commission",
                "amount": -row["commission"],
                "date": row["date"],
                "done": True,
            },
        ]
        if payout:
            detail = "Transferred to your payout account"
            if payout.reference:
                detail += f" · Ref {payout.reference}"
            if payout.notes:
                detail += f" · {payout.notes}"
            events.append({
                "key": "payout",
                "title": "Payout processed",
                "detail": detail,
                "amount": float(payout.payout_amount or 0),
                "date": payout.processed_at.isoformat() if payout.processed_at else None,
                "done": True,
            })
        else:
            events.append({
                "key": "payout",
                "title": "Payout pending",
                "detail": "Waiting for iCruise to transfer your share",
                "amount": row["payout"],
                "date": None,
                "done": False,
            })
        return {**row, "events": events}
