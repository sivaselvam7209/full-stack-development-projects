"""
Partner Payouts (admin Partner Management): what iCruise owes each partner for
each sailing, and paying it — one payment per partner per sailing, the day
before the sailing departs.

  Payment date  the sailing's start − PARTNER_PAYOUT_DAYS_BEFORE_SAILING (default
                1 day: sails 14 Oct → paid 13 Oct). Flexible-date bookings: at once.
  Auto Pay      through Stripe (Stripe Connect, to the partner's bank). Before the
                payment date it is scheduled and the background job pays it on
                that date.
  Manual Pay    the admin paid by their own transfer: recorded.
  Payout fees   Stripe's charges (payout_fees.py — payout fee, the partner
                country's cross-border fee, currency conversion) are taken from
                the partner's share: the partner receives the share minus them.

Both are cancelled — no money moves — while the partner's payout details don't
match the verified ones or Stripe (partner_bank_verification.py). Every
outcome notifies the admin; a completed payment also notifies the partner.
"""
import json
import logging
import os
import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.booking import Booking
from app.models.cruise import Cruise
from app.models.partner import Partner
from app.models.partner_payout import PartnerPayout
from app.models.partner_payout_run import PartnerPayoutRun
from app.models.user import User
from app.repositories.partner_account_repository import PartnerAccountRepository
from app.services import global_payouts, partner_bank_verification as bank_check, payout_fees

logger = logging.getLogger(__name__)

# A payment still "processing" after this long was interrupted
STALE_PROCESSING_MINUTES = 15
PROVIDER_NAMES = {"stripe": "Auto Pay (Stripe)", "manual": "Manual Pay"}


def payout_days_before() -> int:
    try:
        return max(0, min(30, int(os.getenv("PARTNER_PAYOUT_DAYS_BEFORE_SAILING", "1"))))
    except ValueError:
        return 1


def _now():
    return datetime.now(timezone.utc)


def _parse_day(raw) -> Optional[date]:
    if not raw:
        return None
    from app.services.booking_refund_service import _parse_departure_date
    return _parse_departure_date(raw)


def _sailing(booking):
    """(start, end) of the sailing a booking is on; (None, None) for flexible dates."""
    start = _parse_day(booking.departure_date)
    if not start:
        return None, None
    end = _parse_day(booking.return_date)
    if not end and booking.cruise:
        from app.services.cruise_schedule import all_sailings
        end = next((e for s, e in all_sailings(booking.cruise) if s == start), None)
    return start, end or start


def _share(booking) -> float:
    return float(booking.total_amount or 0) - float(booking.commission_amount or 0)


def _naive(moment):
    return moment.replace(tzinfo=None) if moment and moment.tzinfo else moment


def _day(moment) -> Optional[str]:
    return moment.date().isoformat() if moment else None


def _iso(day) -> Optional[str]:
    return day.isoformat() if day else None


def sailing_label(start, end) -> str:
    if not start:
        return "flexible dates"
    if not end or end == start:
        return f"{start:%d %b %Y}"
    return f"{start:%d %b} – {end:%d %b %Y}"


def destination(account) -> Optional[str]:
    """Where the money goes, for notes and notifications."""
    if not account:
        return None
    return f"{account.bank_name} · ****{str(account.account_number)[-4:]} · {account.country or '—'} · {account.currency}"


class PartnerPayoutScheduleService:

    def __init__(self, db: Session):
        self.db = db
        self.accounts = PartnerAccountRepository(db)

    # ── Data ──────────────────────────────────────────────────────────────

    def _bookings(self, partner_id: Optional[int] = None, cruise_id: Optional[int] = None) -> list:
        """Bookings on partner cruises that are payable (confirmed) or already paid."""
        paid_ids = self.db.query(PartnerPayout.booking_id)
        query = (
            self.db.query(Booking)
            .join(Cruise, Booking.cruise_id == Cruise.id)
            .filter(Cruise.partner_id.isnot(None))
            .filter(or_(func.lower(Booking.booking_status) == "confirmed", Booking.id.in_(paid_ids)))
            .options(joinedload(Booking.cruise))
        )
        if partner_id is not None:
            query = query.filter(Cruise.partner_id == partner_id)
        if cruise_id is not None:
            query = query.filter(Cruise.id == cruise_id)
        return query.all()

    def _payouts(self, bookings) -> dict:
        ids = [b.id for b in bookings]
        if not ids:
            return {}
        return {p.booking_id: p for p in self.db.query(PartnerPayout).filter(PartnerPayout.booking_id.in_(ids))}

    def _runs(self, partner_id, cruise_id, sailing_start) -> list:
        query = self.db.query(PartnerPayoutRun).filter(
            PartnerPayoutRun.partner_id == partner_id, PartnerPayoutRun.cruise_id == cruise_id)
        query = query.filter(PartnerPayoutRun.sailing_start == sailing_start) if sailing_start \
            else query.filter(PartnerPayoutRun.sailing_start.is_(None))
        return query.order_by(PartnerPayoutRun.id.asc()).all()

    @staticmethod
    def due_date(start) -> Optional[date]:
        return start - timedelta(days=payout_days_before()) if start else None

    @staticmethod
    def cruise_status(start, end, today: date) -> str:
        if not start:
            return "flexible"
        if today < start:
            return "upcoming"
        if today <= (end or start):
            return "sailing"
        return "completed"

    def _group(self, partner_id: int, cruise_id: int, sailing_start: Optional[date]):
        """One sailing's bookings: (cruise, bookings, pending, sailing end)."""
        bookings = [b for b in self._bookings(partner_id, cruise_id) if _sailing(b)[0] == sailing_start]
        if not bookings:
            raise HTTPException(status_code=404, detail="No bookings found for this partner sailing.")
        payouts = self._payouts(bookings)
        pending = [b for b in bookings if b.id not in payouts and (b.booking_status or "").lower() == "confirmed"]
        end = max((_sailing(b)[1] for b in bookings if _sailing(b)[1]), default=None)
        return bookings[0].cruise, bookings, pending, end

    @staticmethod
    def _payment_state(pending, paid, run, runs_by_ref, due, today) -> dict:
        state = {"status": None, "date": None, "mode": None, "reference": None, "reason": None, "transfer_id": None}
        if not pending:
            last = max(paid, key=lambda p: _naive(p.processed_at) or datetime.min) if paid else None
            paid_by = runs_by_ref.get(last.reference) if last else None
            state.update(
                status="completed",
                date=_day(last.processed_at) if last else None,
                mode=paid_by.mode if paid_by else "manual",
                provider=(paid_by.provider or ("stripe" if paid_by.stripe_transfer_id else None)) if paid_by else None,
                reference=last.reference if last else None,
                transfer_id=paid_by.stripe_transfer_id if paid_by else None,
            )
        elif run and run.status == "scheduled":
            state.update(status="scheduled", mode="auto", reference=run.reference, date=_iso(run.scheduled_for))
        elif run and run.status == "processing":
            state.update(status="processing", mode=run.mode, reference=run.reference, date=today.isoformat())
        elif run and run.status == "cancelled":
            state.update(status="cancelled", mode=run.mode, reference=run.reference, reason=run.reason,
                         date=_day(run.processed_at or run.created_at))
        elif due is None or due <= today:
            state.update(status="due", date=_iso(due))
        else:
            state.update(status="upcoming", date=_iso(due))
        return state

    # ── Admin table ───────────────────────────────────────────────────────

    def overview(self, today: Optional[date] = None) -> dict:
        """One row per partner sailing: what it owes or paid, when it is paid
        (the day before it sails), the payout fees, and the breakdown."""
        from app.services.partner_account_service import PartnerAccountService

        today = today or date.today()
        bookings = self._bookings()
        payouts = self._payouts(bookings)
        groups = defaultdict(list)
        for b in bookings:
            start, end = _sailing(b)
            groups[(b.cruise.partner_id, b.cruise_id, start)].append((b, end))

        partner_ids = {key[0] for key in groups}
        partners = {p.user_id: p for p in self.db.query(Partner).filter(Partner.user_id.in_(partner_ids))} if partner_ids else {}
        users = {u.id: u for u in self.db.query(User).filter(User.id.in_(partner_ids))} if partner_ids else {}
        accounts = {pid: self.accounts.get_primary(pid) for pid in partner_ids}
        latest_run, runs_by_ref = {}, {}
        if partner_ids:
            for run in (self.db.query(PartnerPayoutRun).filter(PartnerPayoutRun.partner_id.in_(partner_ids))
                        .order_by(PartnerPayoutRun.id.asc())):
                runs_by_ref[run.reference] = run
                if run.cruise_id is not None:   # sailing runs (older weekly ones don't map to a row)
                    latest_run[(run.partner_id, run.cruise_id, run.sailing_start)] = run

        rows = []
        for (pid, cruise_id, start), items in groups.items():
            group = [b for b, _ in items]
            end = max((e for _, e in items if e), default=None)
            pending = [b for b in group if b.id not in payouts and (b.booking_status or "").lower() == "confirmed"]
            paid = [payouts[b.id] for b in group if b.id in payouts]
            due = self.due_date(start)
            payable = due is None or due <= today
            account = accounts.get(pid)
            provider = bank_check.provider_for(account)
            user = users.get(pid)
            cruise = group[0].cruise
            pending_amount = round(sum(_share(b) for b in pending), 2)
            booking_amount = round(sum(float(b.total_amount or 0) for b in group), 2)
            commission = round(sum(float(b.commission_amount or 0) for b in group), 2)
            paid_net = round(sum(float(p.payout_amount or 0) for p in paid), 2)
            paid_fees = round(sum(float(p.fee_amount or 0) for p in paid), 2)
            status = self.cruise_status(start, end, today)
            payment = self._payment_state(pending, paid, latest_run.get((pid, cruise_id, start)), runs_by_ref, due, today)
            sailing_item = {
                "cruise_id": cruise_id,
                "cruise_name": cruise.cruiseName if cruise else None,
                "sailing_start": _iso(start),
                "sailing_end": _iso(end),
                "sailing_label": sailing_label(start, end),
                "cruise_status": status,
                "booking_count": len(group),
                "booking_amount": booking_amount,
                "commission": commission,
                "partner_amount": round(booking_amount - commission, 2),
                "pending_count": len(pending),
                "pending_amount": pending_amount,
                "paid_amount": paid_net,
                "paid_fees": paid_fees,
                "due_date": _iso(due),
                "state": "paid" if not pending else "due" if payable else "upcoming",
                "state_date": payment["date"] if not pending else _iso(due),
            }
            rows.append({
                "key": f"{pid}-{cruise_id}-{_iso(start) or 'flexible'}",
                "partner_user_id": pid,
                "partner_name": (user.full_name or user.email) if user else f"Partner #{pid}",
                "agency_name": (partners[pid].company_name if pid in partners else None) or "",
                "email": user.email if user else None,
                "cruise_id": cruise_id,
                "cruise_name": cruise.cruiseName if cruise else None,
                "cruise_names": [cruise.cruiseName] if cruise else [],
                "sailing_start": _iso(start),
                "sailing_end": _iso(end),
                "sailing_label": sailing_label(start, end),
                "cruise_status": status,
                "status_counts": {status: 1},
                "sailing_count": 1,
                "booking_count": len(group),
                "payment_date": _iso(due),
                "due_amount": pending_amount if payable else 0,
                "due_count": len(pending) if payable else 0,
                "due_sailings": 1 if pending and payable else 0,
                "upcoming_amount": 0 if payable else pending_amount,
                "upcoming_sailings": 0 if payable or not pending else 1,
                "next_payment_date": None if payable else _iso(due),
                "paid_amount": paid_net,
                "paid_fees": paid_fees,
                "paid_fee_lines": self._fee_lines({p.reference for p in paid}, runs_by_ref),
                "booking_amount": booking_amount,
                "commission": commission,
                "partner_amount": round(booking_amount - commission, 2),
                "provider": provider,
                "fees": payout_fees.estimate(provider, account.country if account else None,
                                             account.currency if account else None, pending_amount) if pending else None,
                "payment": payment,
                "currency": account.currency if account else None,
                "account": PartnerAccountService._account_out(account),
                "sailings": [sailing_item],
                # The bookings it covers (the same Booking IDs as Revenue & Commission)
                "bookings": [{
                    "reference": b.booking_reference,
                    "traveler_name": b.traveler_name,
                    "booking_amount": round(float(b.total_amount or 0), 2),
                    "commission": round(float(b.commission_amount or 0), 2),
                    "share": round(_share(b), 2),
                    "paid": b.id in payouts,
                    "paid_amount": round(float(payouts[b.id].payout_amount or 0), 2) if b.id in payouts else None,
                    "fee": round(float(payouts[b.id].fee_amount or 0), 2) if b.id in payouts else None,
                } for b in sorted(group, key=lambda x: x.booking_reference or "")],
            })
        # Still to pay first, completed last — later dates on top in each
        def order(r):
            done = r["payment"]["status"] == "completed"
            day = r["payment"]["date"] if done else r["payment_date"]
            return (r["currency"] or "~", done, -(date.fromisoformat(day).toordinal() if day else date.max.toordinal()),
                    r["partner_name"].lower())
        rows.sort(key=order)
        return {
            "rows": rows,
            "today": today.isoformat(),
            "days_before_sailing": payout_days_before(),
            "stripe": {"configured": bank_check.stripe_client() is not None, "test_mode": bank_check.stripe_test_mode()},
        }

    @staticmethod
    def _fee_lines(references, runs_by_ref) -> list:
        """The fees taken by the payments that paid these bookings, summed per kind."""
        totals = {}
        for ref in sorted(r for r in references if r):
            run = runs_by_ref.get(ref)
            for line in json.loads(run.fee_breakdown) if run and run.fee_breakdown else []:
                totals[line["label"]] = round(totals.get(line["label"], 0) + float(line["amount"]), 2)
        return [{"label": label, "amount": amount} for label, amount in totals.items()]

    # ── Paying ────────────────────────────────────────────────────────────

    def _new_run(self, *, partner_id, cruise, sailing_start, end, mode, status, pending, account, admin_id, **extra):
        run = PartnerPayoutRun(
            reference=f"PAY-{_now():%Y%m%d}-{uuid.uuid4().hex[:6].upper()}",
            partner_id=partner_id,
            cruise_id=cruise.id if cruise else None,
            sailing_start=sailing_start,
            sailing_end=end,
            mode=mode,
            status=status,
            amount=round(sum(_share(b) for b in pending), 2),
            gross_amount=round(sum(_share(b) for b in pending), 2),
            booking_count=len(pending),
            account_currency=account.currency if account else None,
            bank_summary=destination(account),
            admin_id=admin_id,
            **extra,
        )
        self.db.add(run)
        return run

    def _result(self, run) -> dict:
        cruise = self.db.get(Cruise, run.cruise_id) if run.cruise_id else None
        user = self.db.get(User, run.partner_id)
        return {
            "reference": run.reference,
            "status": run.status,
            "mode": run.mode,
            "provider": run.provider,
            "partner_name": (user.full_name or user.email) if user else None,
            "cruise_name": cruise.cruiseName if cruise else None,
            "sailing_label": sailing_label(run.sailing_start, run.sailing_end),
            "amount": round(float(run.amount or 0), 2),             # what the partner receives
            "gross_amount": round(float(run.gross_amount if run.gross_amount is not None else run.amount or 0), 2),
            "fee_amount": round(float(run.fee_amount or 0), 2),
            "fee_lines": json.loads(run.fee_breakdown) if run.fee_breakdown else [],
            "booking_count": run.booking_count,
            "bank_summary": run.bank_summary,
            "scheduled_for": _iso(run.scheduled_for),
            "processed_at": run.processed_at.isoformat() if run.processed_at else None,
            "transfer_id": run.stripe_transfer_id,
            "manual_reference": run.manual_reference,
            "reason": run.reason,
        }

    def _notify(self, run) -> None:
        """Admin: every outcome. Partner: a completed payment."""
        try:
            from app.services.notification_service import NotificationService

            user = self.db.get(User, run.partner_id)
            cruise = self.db.get(Cruise, run.cruise_id) if run.cruise_id else None
            who = f"{(user.full_name or user.email) if user else 'Partner'} · {cruise.cruiseName if cruise else 'Cruise'} ({sailing_label(run.sailing_start, run.sailing_end)})"
            how = PROVIDER_NAMES.get(run.provider or ("manual" if run.mode == "manual" else "stripe"), "Auto Pay")
            bookings = f"{run.booking_count} booking{'' if run.booking_count == 1 else 's'}"
            fees = f" after ${run.fee_amount:,.2f} payout fees" if run.fee_amount else ""
            service = NotificationService(self.db)
            if run.status == "completed":
                extra = f" · {run.stripe_transfer_id}" if run.stripe_transfer_id else ""
                if run.manual_reference:
                    extra += f" · Transfer ref {run.manual_reference}"
                service.create(type="partner_payout_completed", title="Partner Payment Completed",
                               message=f"{who} — ${run.amount:,.2f}{fees} for {bookings} paid by {how} to {run.bank_summary} · Ref {run.reference}{extra}",
                               reference=run.reference, section="partner_payouts", partner_id=None)
                service.create(type="payout_processed", title="Payout Processed",
                               message=f"{cruise.cruiseName if cruise else 'Cruise'}: ${run.amount:,.2f} paid out for {bookings}{fees} · Ref {run.reference}",
                               reference=run.reference, section="bookings", partner_id=run.partner_id)
            elif run.status == "cancelled":
                service.create(type="partner_payout_cancelled", title="Partner Payment Cancelled",
                               message=f"{who} — {how} of ${run.amount:,.2f} cancelled: {run.reason}",
                               reference=run.reference, section="partner_payouts", partner_id=None)
            elif run.status == "scheduled":
                service.create(type="partner_payout_scheduled", title="Auto Pay Scheduled",
                               message=f"{who} — ${run.amount:,.2f} will be paid on {run.scheduled_for:%d %b %Y}",
                               reference=run.reference, section="partner_payouts", partner_id=None)
        except Exception:
            logger.exception("Partner payout notification failed")
            self.db.rollback()   # keep the session usable for the response (the payment itself is already saved)

    def _cancel(self, run, reason: str) -> dict:
        run.status = "cancelled"
        run.reason = reason
        run.processed_at = _now()
        self.db.commit()
        self._notify(run)
        return self._result(run)

    @staticmethod
    def _apply_fees(run, pending, account, provider) -> dict:
        """Work out the provider's fees on this payment and put them on the run."""
        gross = round(sum(_share(b) for b in pending), 2)
        fees = payout_fees.estimate(provider, account.country if account else None,
                                    account.currency if account else None, gross)
        run.provider = provider
        run.gross_amount = gross
        run.fee_amount = fees["total"]
        run.fee_breakdown = json.dumps(fees["lines"])
        run.amount = fees["net"]
        run.booking_count = len(pending)
        return fees

    def _record_paid(self, run, pending, account, note: str, admin_id, transfer_id: Optional[str] = None) -> dict:
        """One PartnerPayout per booking: its share minus its part of the fees."""
        now = _now()
        gross = sum(_share(b) for b in pending) or 1
        fee_total = float(run.fee_amount or 0)
        allocated = 0.0
        for i, b in enumerate(pending):
            amount, commission = float(b.total_amount or 0), float(b.commission_amount or 0)
            share = amount - commission
            fee = round(fee_total - allocated, 2) if i == len(pending) - 1 else round(fee_total * share / gross, 2)
            allocated += fee
            self.db.add(PartnerPayout(
                booking_id=b.id,
                partner_id=run.partner_id,
                booking_amount=round(amount, 2),
                commission_amount=round(commission, 2),
                payout_amount=round(share - fee, 2),
                fee_amount=fee,
                status="processed",
                reference=run.reference,
                notes=note,
                processed_by_admin_id=admin_id,
                processed_at=now,
            ))
        run.status = "completed"
        run.processed_at = now
        run.stripe_transfer_id = transfer_id
        run_id = run.id
        try:
            self.db.commit()
        except IntegrityError:
            # partner_payouts.booking_id is unique: another payment recorded
            # (some of) these bookings between our read and this commit
            self.db.rollback()
            if transfer_id and transfer_id.startswith("obp_"):   # a Global Payouts payment
                try:
                    global_payouts.cancel(transfer_id)
                except Exception:
                    logger.exception("Could not cancel Stripe payout %s — cancel it in the Stripe Dashboard", transfer_id)
            elif transfer_id:
                try:
                    bank_check.stripe_client().Transfer.create_reversal(transfer_id)
                except Exception:
                    logger.exception("Could not reverse Stripe transfer %s — reverse it in the Stripe Dashboard", transfer_id)
            run = self.db.get(PartnerPayoutRun, run_id) if run_id else None
            if run is None:
                raise HTTPException(status_code=409, detail="A payment for this sailing was just recorded. Refresh to see what is still owed.")
            return self._cancel(run, "Another payment for these bookings was recorded at the same moment, so this one was stopped.")
        self._notify(run)
        return self._result(run)

    def _execute_auto(self, run, pending, account, admin_id) -> dict:
        """Send the partner's share, minus Stripe's fees, and record it."""
        provider = bank_check.provider_for(account)
        run.status = "processing"
        run.account_currency = account.currency
        run.bank_summary = destination(account)
        self._apply_fees(run, pending, account, provider)
        self.db.commit()
        refs = ",".join(b.booking_reference for b in pending)[:450]

        partner = self.db.query(Partner).filter(Partner.user_id == run.partner_id).first()
        if provider == "stripe" and global_payouts.uses_global_payouts(account):
            return self._execute_global(run, pending, account, partner, admin_id)
        stripe = bank_check.stripe_client()
        if provider != "stripe" or stripe is None or not partner or not partner.stripe_account_id:
            return self._cancel(run, "Stripe payouts are not configured on the server.")
        try:
            transfer = stripe.Transfer.create(
                amount=int(round(run.amount * 100)),
                currency="usd",
                destination=partner.stripe_account_id,
                description=f"iCruise partner payout {run.reference}",
                transfer_group=run.reference,
                metadata={
                    "icruise_reference": run.reference,
                    "partner_user_id": str(run.partner_id),
                    "cruise_id": str(run.cruise_id or ""),
                    "sailing_start": run.sailing_start.isoformat() if run.sailing_start else "flexible",
                    "gross_amount": f"{run.gross_amount:.2f}",
                    "payout_fees": f"{run.fee_amount:.2f}",
                    "bookings": refs,
                },
                idempotency_key=run.reference,
            )
        except Exception as e:
            return self._cancel(run, f"Stripe didn't send the payment: {bank_check.stripe_message(e)}")
        note = f"Stripe Auto Pay {transfer.id} to {account.bank_name} (account ending {str(account.account_number)[-4:]})"
        return self._record_paid(run, pending, account, note, admin_id, transfer_id=transfer.id)

    def _execute_global(self, run, pending, account, partner, admin_id) -> dict:
        """Auto Pay through Stripe Global Payouts: an outbound payment from
        iCruise's Treasury financial account to the partner's bank."""
        if not partner or not partner.stripe_recipient_id or not account.stripe_bank_account_id:
            return self._cancel(run, "The partner isn't set up on Stripe Global Payouts yet.")
        try:
            payment = global_payouts.send(partner, account, run.amount, f"iCruise partner payout {run.reference}",
                                          reference=run.reference)
        except Exception as e:
            return self._cancel(run, f"Stripe didn't send the payment: {global_payouts.message(e)}")
        note = (f"Stripe Global Payouts {payment['id']} to {account.bank_name} "
                f"(account ending {str(account.account_number)[-4:]})")
        return self._record_paid(run, pending, account, note, admin_id, transfer_id=payment["id"])

    def _open_runs(self, partner_id, cruise_id, sailing_start):
        """The sailing's scheduled Auto Pay (if any); refuses while a payment is
        in progress, and frees one that was interrupted."""
        runs = self._runs(partner_id, cruise_id, sailing_start)
        for run in runs:
            if run.status != "processing":
                continue
            started = _naive(run.updated_at or run.created_at)
            if started and _naive(_now()) - started > timedelta(minutes=STALE_PROCESSING_MINUTES):
                self._cancel(run, (
                    "The payment was interrupted before it finished. Check Stripe for "
                    f"{run.reference} before paying again."
                ))
            else:
                raise HTTPException(status_code=409, detail="A payment for this sailing is already in progress.")
        return next((r for r in runs if r.status == "scheduled"), None)

    def auto_pay(self, partner_id: int, cruise_id: int, sailing_start: Optional[date] = None,
                 admin_id: Optional[int] = None, today: Optional[date] = None) -> dict:
        today = today or date.today()
        cruise, _, pending, end = self._group(partner_id, cruise_id, sailing_start)
        if not pending:
            raise HTTPException(status_code=400, detail="Everything on this sailing is already paid.")
        scheduled = self._open_runs(partner_id, cruise_id, sailing_start)

        check = bank_check.check_before_payment(self.db, partner_id, require_stripe=True)
        self.db.commit()
        if not check.ok:
            if scheduled:
                self.db.delete(scheduled)
            run = self._new_run(partner_id=partner_id, cruise=cruise, sailing_start=sailing_start, end=end, mode="auto",
                                status="processing", pending=pending, account=check.account, admin_id=admin_id)
            return self._cancel(run, check.reason)

        due = self.due_date(sailing_start)
        if due and due > today:   # paid the day before it sails
            if scheduled:
                return self._result(scheduled)
            run = self._new_run(partner_id=partner_id, cruise=cruise, sailing_start=sailing_start, end=end, mode="auto",
                                status="scheduled", pending=pending, account=check.account, admin_id=admin_id,
                                scheduled_for=due)
            self._apply_fees(run, pending, check.account, bank_check.provider_for(check.account))
            self.db.commit()
            self._notify(run)
            return self._result(run)

        run = scheduled or self._new_run(partner_id=partner_id, cruise=cruise, sailing_start=sailing_start, end=end,
                                         mode="auto", status="processing", pending=pending, account=check.account,
                                         admin_id=admin_id)
        return self._execute_auto(run, pending, check.account, admin_id)

    def manual_pay(self, partner_id: int, cruise_id: int, sailing_start: Optional[date] = None,
                   admin_id: Optional[int] = None, transfer_reference: Optional[str] = None) -> dict:
        cruise, _, pending, end = self._group(partner_id, cruise_id, sailing_start)
        if not pending:
            raise HTTPException(status_code=400, detail="Everything on this sailing is already paid.")
        scheduled = self._open_runs(partner_id, cruise_id, sailing_start)
        transfer_reference = (transfer_reference or "").strip()[:120] or None

        check = bank_check.check_before_payment(self.db, partner_id, require_stripe=False)
        self.db.commit()
        run = self._new_run(partner_id=partner_id, cruise=cruise, sailing_start=sailing_start, end=end, mode="manual",
                            status="processing", pending=pending, account=check.account, admin_id=admin_id,
                            manual_reference=transfer_reference, provider="manual")
        if not check.ok:
            return self._cancel(run, check.reason)
        if scheduled:
            self.db.delete(scheduled)   # paid by hand instead
        account = check.account
        self._apply_fees(run, pending, account, "manual")   # nothing deducted
        note = f"Manual bank transfer to {account.bank_name} (account ending {str(account.account_number)[-4:]})"
        if transfer_reference:
            note += f" · Ref {transfer_reference}"
        self.db.flush()
        return self._record_paid(run, pending, account, note, admin_id)

    def cancel_schedule(self, partner_id: int, cruise_id: int, sailing_start: Optional[date] = None) -> dict:
        run = next((r for r in self._runs(partner_id, cruise_id, sailing_start) if r.status == "scheduled"), None)
        if not run:
            raise HTTPException(status_code=404, detail="No Auto Pay is scheduled for this sailing.")
        self.db.delete(run)
        self.db.commit()
        return {"status": "unscheduled"}

    def run_due_autopays(self, today: Optional[date] = None) -> int:
        """Background job: pay every scheduled Auto Pay whose payment date has come."""
        today = today or date.today()
        runs = (self.db.query(PartnerPayoutRun)
                .filter(PartnerPayoutRun.status == "scheduled", PartnerPayoutRun.scheduled_for <= today)
                .order_by(PartnerPayoutRun.id.asc()).all())
        paid = 0
        for run in runs:
            try:
                if run.cruise_id is None and run.week_start is not None:
                    # scheduled under the old weekly payouts: now per sailing
                    self._cancel(run, "Payouts are now made per sailing — use Auto Pay on the sailing's row again.")
                    continue
                try:
                    _, _, pending, _ = self._group(run.partner_id, run.cruise_id, run.sailing_start)
                except HTTPException:
                    pending = []
                if not pending:
                    self.db.delete(run)   # already paid another way
                    self.db.commit()
                    continue
                check = bank_check.check_before_payment(self.db, run.partner_id, require_stripe=True)
                self.db.commit()
                if not check.ok:
                    self._apply_fees(run, pending, check.account, bank_check.provider_for(check.account))
                    self._cancel(run, check.reason)
                    continue
                if self._execute_auto(run, pending, check.account, run.admin_id)["status"] == "completed":
                    paid += 1
            except Exception:
                self.db.rollback()
                logger.exception("Scheduled Auto Pay %s failed", run.reference)
        return paid
