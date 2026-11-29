import os
import random
import stripe
from datetime import date, datetime, timezone
from decimal import Decimal
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.refund import Refund
from app.repositories.booking_refund_repository import BookingRefundRepository
from app.schemas.booking_refund import BookingRefundCreate, BookingRefundProcess, BookingRefundResponse
from app.services.notification_service import notify_booking_status, notify_refund_event
from app.services.wallet_service import WalletService

stripe.api_key = os.getenv("STRIPE_SECRET_KEY", "")

# Booking.departure_date is stored as whatever display string the booking flow
# sent (observed in the DB as "June 30, 2026", not ISO) — try every format
# actually in use before giving up and treating it as a flexible-date booking.
# "%d-%m-%Y" covers the raw date-picker value some booking flows store as-is
# (e.g. "18-07-2026", the same format ETicket.jsx's formatTicketDate() parses
# on the frontend) — verified this can never collide with "%Y-%m-%d" above:
# strptime's %Y requires a full year, so a DD-MM-YYYY string is never
# misread as YYYY-MM-DD by the format that's tried first.
_DEPARTURE_DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%B %d, %Y", "%d %B %Y", "%m/%d/%Y")


def _parse_departure_date(departure_date_str: str) -> date | None:
    s = str(departure_date_str).strip()
    for fmt in _DEPARTURE_DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    try:
        return date.fromisoformat(s[:10])
    except ValueError:
        return None


# Fixed-departure bookings: the share refunded by how many days before
# departure the cancellation happens (the first tier reached; under 15 days,
# or after departure → nothing). Same table as the admin's Refund review.
REFUND_TIERS = (
    # (id, at least this many days before, share refunded, rule)
    ("90_plus", 90, 1.0, "90+ days before departure"),
    ("60_89", 60, 0.75, "60–89 days before departure"),
    ("30_59", 30, 0.5, "30–59 days before departure"),
    ("15_29", 15, 0.25, "15–29 days before departure"),
)
# "My Dates are Flexible" bookings have no departure date to count down from:
# a full refund within this many days of booking, nothing after.
FLEXIBLE_REFUND_DAYS = 60


def _refund_label(share: float) -> str:
    return {1.0: "Full refund", 0.5: "Half refund", 0.0: "No refund"}.get(share, f"{round(share * 100)}% refund")


def refund_policy(departure_date_str: str | None, booking_date: date | None = None,
                  cancelled_on: date | None = None) -> dict:
    """Which rule of the cancellation-refund policy applies to a cancellation
    on `cancelled_on` (default today), and the share of the amount paid it
    refunds — e.g. {"tier": "30_59", "share": 0.5, "percent": 50.0,
    "label": "Half refund", "rule": "30–59 days before departure",
    "detail": "Cancelled 45 days before the 2026-12-20 departure.", ...}."""
    on = cancelled_on or date.today()
    if isinstance(booking_date, datetime):
        booking_date = booking_date.date()
    departure = _parse_departure_date(departure_date_str) if departure_date_str else None
    days_before = days_since = None

    if departure is not None:
        days_before = (departure - on).days
        tier, share, rule = "under_15", 0.0, "Less than 15 days before departure"
        for tier_id, min_days, tier_share, tier_rule in REFUND_TIERS:
            if days_before >= min_days:
                tier, share, rule = tier_id, tier_share, tier_rule
                break
        if days_before < 0:
            tier, rule = "after_departure", "Cancelled after departure"
            detail = f"Cancelled {-days_before} day(s) after the {departure.isoformat()} departure."
        else:
            detail = f"Cancelled {days_before} day(s) before the {departure.isoformat()} departure."
    elif booking_date:
        days_since = (on - booking_date).days
        if days_since <= FLEXIBLE_REFUND_DAYS:
            tier, share, rule = "flexible_within", 1.0, f"Flexible dates — cancelled within {FLEXIBLE_REFUND_DAYS} days of booking"
        else:
            tier, share, rule = "flexible_after", 0.0, f"Flexible dates — cancelled more than {FLEXIBLE_REFUND_DAYS} days after booking"
        detail = f"Cancelled {days_since} day(s) after booking (no fixed departure date)."
    else:
        # No usable date info at all — default to full refund rather than
        # silently short-changing a traveler on bad/missing data.
        tier, share, rule = "no_date", 1.0, "No travel date on the booking"
        detail = "The booking has no travel date, so the full amount is refundable."

    return {
        "tier": tier,
        "share": share,
        "percent": round(share * 100, 1),
        "label": _refund_label(share),
        "rule": rule,
        "detail": detail,
        "departure_date": departure.isoformat() if departure else None,
        "days_before_departure": days_before,
        "days_since_booking": days_since,
        "flexible": departure is None and booking_date is not None,
    }


def _refund_percentage(departure_date_str: str | None, booking_date: date | None = None) -> float:
    """The share of the amount paid refunded for a cancellation today (see refund_policy)."""
    return refund_policy(departure_date_str, booking_date)["share"]


def policy_fields(refund: Refund) -> dict:
    """The policy rule behind a refund — judged on the day it was requested,
    as its amount was — and how the amount refunded compares with it (an
    admin may have set a manual amount or marked it Not Eligible)."""
    booking = refund.booking
    cancelled_on = refund.created_at.date() if refund.created_at else date.today()
    policy = refund_policy(
        booking.departure_date if booking else None,
        booking.booking_date if booking else None,
        cancelled_on,
    )
    original = refund.original_amount or 0.0
    policy_amount = round(original * policy["share"], 2)
    amount = refund.refund_amount if refund.refund_amount is not None else policy_amount
    return {
        "cancelled_on": cancelled_on.isoformat(),
        "refund_percent": round(amount / original * 100, 1) if original else 0.0,
        "policy": policy,
        "policy_amount": policy_amount,
        "amount_adjusted": abs(amount - policy_amount) > 0.01,
    }


class BookingRefundService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = BookingRefundRepository(db)

    def _to_response(self, refund: Refund) -> BookingRefundResponse:
        booking = refund.booking
        cruise_name = None
        travel_dates = None
        traveler_name = None
        traveler_email = None
        departure_date = None
        booking_date = None
        if booking:
            traveler_name = booking.traveler_name
            traveler_email = booking.traveler_email
            cruise_name = booking.cruise_name or (booking.cruise.cruiseName if booking.cruise else None)
            departure_date = booking.departure_date
            booking_date = str(booking.booking_date) if booking.booking_date else None
            if booking.departure_date or booking.return_date:
                travel_dates = f"{booking.departure_date or ''} - {booking.return_date or ''}".strip(" -")

        return BookingRefundResponse(
            id=refund.id,
            booking_reference=booking.booking_reference if booking else "",
            booking_status=booking.booking_status if booking else None,
            traveler_name=traveler_name,
            traveler_email=traveler_email,
            cruise_name=cruise_name,
            travel_dates=travel_dates,
            departure_date=departure_date,
            booking_date=booking_date,
            requested_on=str(refund.created_at.date()) if refund.created_at else None,
            reason=refund.reason,
            eligibility=refund.eligibility,
            original_amount=refund.original_amount,
            cancellation_fee=refund.cancellation_fee or 0.0,
            refund_amount=refund.refund_amount,
            refund_method=refund.refund_method,
            refund_status=refund.refund_status,
            transaction_id=refund.transaction_id,
            refunded_at=refund.refunded_at.isoformat() if refund.refunded_at else None,
            **policy_fields(refund),
        )

    def list_refunds(self, search: str | None = None, status: str | None = None) -> list[BookingRefundResponse]:
        return [self._to_response(r) for r in self.repo.list_all(search=search, status=status)]

    def get_refund_by_booking(self, booking_reference: str) -> BookingRefundResponse:
        booking = self.repo.get_booking_by_reference(booking_reference)
        if not booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
        refund = self.repo.get_by_booking_id(booking.id)
        if not refund:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No refund request found for this booking")
        return self._to_response(refund)

    @staticmethod
    def _owns_booking(booking, user) -> bool:
        """A booking belongs to the traveler if linked by user_id OR by traveler_email
        (direct/non-AI bookings have user_id=None and link only by email)."""
        if booking.user_id is not None and booking.user_id == getattr(user, "id", None):
            return True
        email = (getattr(user, "email", "") or "").lower().strip()
        return bool(email) and (booking.traveler_email or "").lower().strip() == email

    def get_traveler_refund_status(self, booking_reference: str, user) -> dict:
        booking = self.repo.get_booking_by_reference(booking_reference)
        if not booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
        if not self._owns_booking(booking, user):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not own this booking")

        refund = self.repo.get_by_booking_id(booking.id)
        return {
            "booking_reference": booking.booking_reference,
            "booking_status": booking.booking_status,
            "refund_status": refund.refund_status if refund else None,
            "refund_amount": refund.refund_amount if refund else None,
            "requested_on": str(refund.created_at.date()) if refund and refund.created_at else None,
        }

    def create_refund_request(self, data: BookingRefundCreate) -> BookingRefundResponse:
        booking = self.repo.get_booking_by_reference(data.booking_reference)
        if not booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

        existing = self.repo.get_by_booking_id(booking.id)
        if existing:
            return self._to_response(existing)

        # Same tiered policy as cancel_booking_by_traveler — this path was
        # bypassing it entirely and always granting a full refund regardless
        # of how close to departure the cancellation happened.
        pct = _refund_percentage(booking.departure_date, booking.booking_date)
        if data.eligibility == "Not Eligible":
            pct = 0.0
        refund_amount = round((booking.total_amount or 0.0) * pct, 2)
        cancellation_fee = round((booking.total_amount or 0.0) - refund_amount, 2)

        refund = self.repo.create(
            booking_id=booking.id,
            refund_reference=f"REF{date.today().year}{booking.id:04d}",
            reason=data.reason,
            eligibility="Eligible" if pct > 0 else "Not Eligible",
            original_amount=booking.total_amount,
            cancellation_fee=cancellation_fee,
            refund_amount=refund_amount,
            refund_status="Pending",
        )
        notify_refund_event(self.db, booking.booking_reference, booking.cruise_name, "refund_initiated", "Refund Initiated")
        return self._to_response(refund)

    @staticmethod
    def _normalize_traveler_method(refund_method: str | None, booking) -> str:
        """Normalize the traveler's chosen refund destination.

        Travelers pick "original" (back to card/bank) or "wallet". A wallet-paid
        booking can only ever go back to the wallet, so force that regardless of
        what was sent. Defaults to "original" when nothing was chosen."""
        method = (refund_method or "").lower().strip()
        if (booking.payment_method or "").lower() == "wallet":
            return "wallet"
        return "wallet" if method == "wallet" else "original"

    def cancel_booking_by_traveler(self, booking_reference: str, user, reason: str, refund_method: str | None = None) -> dict:
        """
        Traveler self-service cancellation.

        Flips the booking to 'cancelled' and — only if money actually changed
        hands (booking.payment_method is set) — opens a real Refund record so
        it shows up in the admin Refund Dashboard. Bookings that were cancelled
        before payment have nothing to refund, so no Refund row is created.
        """
        booking = self.repo.get_booking_by_reference(booking_reference)
        if not booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

        if not self._owns_booking(booking, user):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not own this booking")

        if (booking.booking_status or "").lower() in ("cancelled", "cancel_requested"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Booking is already cancelled or pending cancellation review")

        # payment_method is set at booking creation (the traveler's chosen method),
        # not proof payment was ever received — only booking_status == "confirmed"
        # (set exclusively by the Stripe webhook/verify step, or wallet debit)
        # means money has actually changed hands. Block cancellation before that,
        # otherwise the refund-eligibility math below would calculate a refund
        # for a booking that was never actually paid.
        if (booking.booking_status or "").lower() != "confirmed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Hi there! This booking can't be cancelled yet — we're still confirming that your payment "
                       "has been received. Please check back in a few minutes once your booking shows as Confirmed.",
            )

        booking.booking_status = "cancel_requested"

        refund = self.repo.get_by_booking_id(booking.id)
        if booking.payment_method and not refund:
            pct = _refund_percentage(booking.departure_date, booking.booking_date)
            refund_amount = round((booking.total_amount or 0.0) * pct, 2)
            cancellation_fee = round((booking.total_amount or 0.0) - refund_amount, 2)
            refund = self.repo.create(
                booking_id=booking.id,
                refund_reference=f"REF{date.today().year}{booking.id:04d}",
                reason=reason,
                eligibility="Eligible" if pct > 0 else "Not Eligible",
                original_amount=booking.total_amount,
                cancellation_fee=cancellation_fee,
                refund_amount=refund_amount,
                refund_method=self._normalize_traveler_method(refund_method, booking),
                refund_status="Processing",
            )

        self.db.commit()

        if refund:
            # Money is involved — surface this as a refund/cancellation request
            # pointing at the Refund & Cancellation table, not a plain "cancelled" notice.
            notify_refund_event(self.db, booking.booking_reference, booking.cruise_name, "refund_initiated", "Refund Cancellation Request")
        else:
            # Nothing was ever paid — a simple booking-cancelled notice is enough.
            notify_booking_status(self.db, booking, "cancelled")

        return {
            "booking_reference": booking.booking_reference,
            "booking_status": booking.booking_status,
            "refund_initiated": refund is not None,
            "refund": self._to_response(refund) if refund else None,
        }

    # ── Refund destinations ─────────────────────────────────────────────────
    def _refund_via_stripe(self, booking, refund) -> None:
        """Refund the money back to the traveler's card via Stripe."""
        if booking.payment_method != "stripe" or not booking.payment_reference:
            self.db.rollback()
            raise HTTPException(
                status_code=400,
                detail="This booking wasn't paid via Stripe, so it can't be refunded to a card. Use iCruise Wallet or Manual.",
            )
        try:
            intents = stripe.PaymentIntent.search(
                query=f"metadata['booking_reference']:'{booking.booking_reference}'"
            )
            if not intents.data:
                self.db.rollback()
                raise HTTPException(status_code=500, detail="Could not find a valid Stripe payment intent to refund.")
            payment_intent_id = intents.data[0].id
            stripe_refund = stripe.Refund.create(
                payment_intent=payment_intent_id,
                amount=int(refund.refund_amount * 100),
            )
            refund.transaction_id = stripe_refund.id
        except stripe.error.StripeError as e:
            self.db.rollback()
            raise HTTPException(status_code=400, detail=f"Stripe Refund Failed: {str(e.user_message or e)}")

    def _refund_to_wallet(self, booking, refund) -> None:
        """Credit the refund amount to the traveler's iCruise wallet."""
        # Direct/non-AI bookings have user_id=None but link by email — resolve the
        # account from traveler_email so wallet refunds still work for them.
        user_id = booking.user_id
        if not user_id and booking.traveler_email:
            from app.models.user import User
            u = self.db.query(User).filter(User.email.ilike(booking.traveler_email.strip())).first()
            user_id = u.id if u else None
        if not user_id:
            self.db.rollback()
            raise HTTPException(
                status_code=400,
                detail="This booking isn't linked to a user account, so it can't be refunded to a wallet. Use Stripe or Manual.",
            )
        try:
            wallet_response = WalletService(self.db).refund_to_wallet(
                user_id=user_id,
                booking_reference=booking.booking_reference,
                refund_amount=Decimal(str(refund.refund_amount)),
                reason="Booking Refund",
            )
            refund.transaction_id = wallet_response.transaction_reference
        except HTTPException:
            raise
        except Exception as e:
            self.db.rollback()
            raise HTTPException(status_code=400, detail=f"Wallet Refund Failed: {str(e)}")

    def process_refund(self, booking_reference: str, data: BookingRefundProcess) -> BookingRefundResponse:
        booking = self.repo.get_booking_by_reference(booking_reference)
        if not booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

        refund = self.repo.get_by_booking_id(booking.id)
        if not refund:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No refund request found for this booking")

        refund.cancellation_fee = data.cancellation_fee
        refund.refund_amount = max(refund.original_amount - data.cancellation_fee, 0)
        refund.refund_method = data.refund_method
        refund.refund_status = "Completed"
        refund.refunded_at = datetime.now(timezone.utc)
        booking.booking_status = "cancelled"

        method = (data.refund_method or "").lower()

        # Move real money only when there's a positive amount and a real destination.
        if refund.refund_amount > 0:
            if method in ("wallet", "icruise wallet"):
                self._refund_to_wallet(booking, refund)
            elif method in ("stripe", "card"):
                self._refund_via_stripe(booking, refund)
            elif method in ("original", "original payment method"):
                # Auto-route by the original payment method.
                if booking.payment_method == "stripe":
                    self._refund_via_stripe(booking, refund)
                elif booking.payment_method == "wallet":
                    self._refund_to_wallet(booking, refund)
            # "manual" (or unknown) → offline refund, no gateway/wallet movement.

        # Fallback reference for manual / zero-dollar refunds without a gateway txn.
        if not refund.transaction_id:
            refund.transaction_id = f"TXN{random.randint(100000, 999999)}{booking.id}"

        self.db.commit()
        self.db.refresh(refund)
        notify_refund_event(self.db, booking.booking_reference, booking.cruise_name, "refund_completed", "Refund Completed")
        return self._to_response(refund)

    def reject_refund(self, booking_reference: str) -> BookingRefundResponse:
        booking = self.repo.get_booking_by_reference(booking_reference)
        if not booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

        refund = self.repo.get_by_booking_id(booking.id)
        if not refund:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No refund request found for this booking")

        refund.refund_status = "Rejected"
        booking.booking_status = "confirmed"
        self.db.commit()
        self.db.refresh(refund)
        notify_refund_event(self.db, booking.booking_reference, booking.cruise_name, "refund_rejected", "Refund Rejected")
        return self._to_response(refund)
