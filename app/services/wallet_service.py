"""
Wallet Service — business logic for wallet operations.
Coordinates WalletRepository inside SQLAlchemy transactions.
"""

import logging
import random
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Optional

from sqlalchemy.orm import Session

from app.core.exceptions import InsufficientWalletBalanceError, WalletInactiveError, WalletNotFoundError
from app.repositories.wallet_repository import WalletRepository
from app.schemas.wallet_schema import (
    ApplyFutureCreditResponse,
    FutureCreditResponse,
    PayBookingResponse,
    PayPartialResponse,
    SendPaymentOtpResponse,
    TestWalletCreditResponse,
    VerifyPaymentOtpResponse,
    WalletBalanceResponse,
    WalletCreditResponse,
    WalletDashboardResponse,
    WalletDebitResponse,
    WalletDetailResponse,
    WalletRefundResponse,
    WalletResponse,
    WalletStatementResponse,
    WalletTransactionListResponse,
    WalletTransactionSchema,
    WalletTransactionSummarySchema,
    WalletTransactionsResponse,
)
from app.utils.wallet_utils import format_wallet_number

logger = logging.getLogger(__name__)

# In-memory store for wallet payment OTPs, keyed by booking_reference.
# Mirrors the pattern used for signup OTPs in app.services.email_service.
_wallet_otp_storage: dict[str, dict] = {}

OTP_VALIDITY_MINUTES = 3
MAX_OTP_RESENDS = 3
MAX_OTP_ATTEMPTS = 3


class WalletService:
    """
    High-level wallet operations used by the payment flow and wallet API.
    """

    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = WalletRepository(db)

    # ------------------------------------------------------------------
    # Read operations
    # ------------------------------------------------------------------

    def _wallet_status(self, wallet) -> str:
        return "ACTIVE" if wallet.is_active else "INACTIVE"

    def get_wallet(self, user_id: int) -> WalletResponse:
        wallet = self._repo.get_by_user_id(user_id)
        if wallet is None:
            raise WalletNotFoundError(user_id)
        return WalletResponse.model_validate(wallet)

    def get_balance(self, user_id: int) -> WalletBalanceResponse:
        wallet = self._repo.get_or_create(user_id)
        return WalletBalanceResponse(
            wallet_number=format_wallet_number(wallet.user_id),
            available_balance=wallet.balance,
            currency=wallet.currency,
            status=self._wallet_status(wallet),
        )

    def get_dashboard(self, user_id: int) -> WalletDashboardResponse:
        wallet = self._repo.get_or_create(user_id)
        totals = self._repo.get_statement_totals(wallet.id)
        items, _ = self._repo.get_transactions(wallet.id, page=1, page_size=5)

        return WalletDashboardResponse(
            balance=wallet.balance,
            currency=wallet.currency,
            total_added=totals["total_credits"],
            total_used=totals["total_debits"],
            last_transaction_date=items[0].created_at if items else None,
            recent_transactions=[
                WalletTransactionSummarySchema(
                    transaction_reference=t.transaction_reference,
                    transaction_type=t.transaction_type.value if hasattr(t.transaction_type, "value") else str(t.transaction_type),
                    amount=t.amount,
                    status=t.status.value if hasattr(t.status, "value") else str(t.status),
                    created_at=t.created_at,
                    description=t.description,
                    payment_reference=t.payment_reference,
                )
                for t in items
            ],
        )

    def get_wallet_with_transactions(
        self,
        user_id: int,
        *,
        page: int = 1,
        page_size: int = 20,
    ) -> WalletDetailResponse:
        wallet = self._repo.get_by_user_id(user_id)
        if wallet is None:
            raise WalletNotFoundError(user_id)
        transactions, _ = self._repo.get_transactions(wallet.id, page=page, page_size=page_size)
        detail = WalletDetailResponse.model_validate(wallet)
        detail.transactions = [WalletTransactionSchema.model_validate(t) for t in transactions]
        return detail

    def get_transaction_history(self, user_id: int) -> WalletTransactionsResponse:
        wallet = self._repo.get_or_create(user_id)
        items, _ = self._repo.get_transactions(wallet.id, page=1, page_size=100)
        return WalletTransactionsResponse(
            transactions=[
                WalletTransactionSummarySchema(
                    transaction_reference=t.transaction_reference,
                    transaction_type=t.transaction_type.value if hasattr(t.transaction_type, "value") else str(t.transaction_type),
                    amount=t.amount,
                    status=t.status.value if hasattr(t.status, "value") else str(t.status),
                    created_at=t.created_at,
                )
                for t in items
            ]
        )

    def get_statement(self, user_id: int) -> WalletStatementResponse:
        wallet = self._repo.get_or_create(user_id)
        totals = self._repo.get_statement_totals(wallet.id)
        return WalletStatementResponse(
            wallet_number=format_wallet_number(wallet.user_id),
            opening_balance=totals["opening_balance"],
            closing_balance=wallet.balance,
            total_credits=totals["total_credits"],
            total_debits=totals["total_debits"],
        )

    def get_future_credit(self, user_id: int) -> FutureCreditResponse:
        wallet = self._repo.get_or_create(user_id)
        return FutureCreditResponse(
            credit_balance=wallet.future_credit_balance,
            currency=wallet.currency,
        )

    # ------------------------------------------------------------------
    # Write operations
    # ------------------------------------------------------------------

    def credit(
        self,
        user_id: int,
        amount: Decimal,
        *,
        description: str = "Wallet Top-Up",
        payment_reference: str | None = None,
    ) -> WalletCreditResponse:
        with self._db.begin_nested():
            wallet = self._repo.get_or_create(user_id)
            if not wallet.is_active:
                raise WalletInactiveError(user_id)
            wallet, txn = self._repo.credit(
                wallet,
                amount,
                description=description,
                payment_reference=payment_reference,
            )
        logger.info("WalletService.credit user_id=%s amount=%s", user_id, amount)
        return WalletCreditResponse(
            success=True,
            wallet_id=wallet.id,
            user_id=user_id,
            credited_amount=amount,
            new_balance=wallet.balance,
            transaction_reference=txn.transaction_reference,
            message="Wallet credited successfully",
        )

    def test_credit(self, user_id: int, amount: Decimal) -> TestWalletCreditResponse:
        result = self.credit(user_id, amount, description="Test Credit")
        return TestWalletCreditResponse(success=True, balance=result.new_balance)

    def debit(
        self,
        user_id: int,
        amount: Decimal,
        *,
        description: str = "Payment Deduction",
        payment_reference: str | None = None,
    ) -> WalletDebitResponse:
        with self._db.begin_nested():
            wallet = self._repo.get_by_user_id(user_id, lock=True)
            if wallet is None:
                raise WalletNotFoundError(user_id)
            if not wallet.is_active:
                raise WalletInactiveError(user_id)
            if wallet.balance < amount:
                raise InsufficientWalletBalanceError(float(wallet.balance), float(amount))
            wallet, txn = self._repo.debit(
                wallet,
                amount,
                description=description,
                payment_reference=payment_reference,
            )
        logger.info("WalletService.debit user_id=%s amount=%s", user_id, amount)
        return WalletDebitResponse(
            success=True,
            wallet_id=wallet.id,
            user_id=user_id,
            debited_amount=amount,
            new_balance=wallet.balance,
            transaction_reference=txn.transaction_reference,
            message="Wallet debited successfully",
        )

    def pay_booking(
        self,
        user_id: int,
        booking_reference: str,
        amount: Decimal,
    ) -> PayBookingResponse:
        from app.models.booking import Booking

        booking = (
            self._db.query(Booking)
            .filter(Booking.booking_reference == booking_reference)
            .first()
        )
        if not booking:
            raise ValueError("Booking not found")

        if booking.booking_status == "confirmed":
            raise ValueError("Booking already paid")

        # The amount actually debited must always be the booking's own stored
        # total_amount, never whatever the client sends. `amount` used to be
        # trusted directly here — a stale/wrong value in the frontend's payment
        # screen state (e.g. after the wallet top-up -> Stripe -> return-to-app
        # round trip re-renders this screen) would silently debit the wrong
        # amount from the traveler's wallet with no server-side check at all.
        amount = Decimal(str(booking.total_amount))

        otp_entry = _wallet_otp_storage.get(booking_reference)
        if not otp_entry or not otp_entry.get("verified"):
            raise ValueError("Payment OTP verification required")

        with self._db.begin_nested():
            wallet = self._repo.get_or_create(user_id)
            wallet = self._repo.get_by_user_id(user_id, lock=True)
            if not wallet.is_active:
                raise WalletInactiveError(user_id)
            if wallet.balance < amount:
                raise InsufficientWalletBalanceError(float(wallet.balance), float(amount))

            wallet, txn = self._repo.debit(
                wallet,
                amount,
                description=f"Booking payment {booking_reference}",
                payment_reference=booking_reference,
            )

            from app.utils.commission_snapshot import snapshot_commission
            snapshot_commission(booking, self._db)
            booking.booking_status = "confirmed"
            booking.payment_method = "wallet"
            booking.payment_reference = txn.transaction_reference
            # Lock the booking's cabins in now that it's paid (best-effort)
            try:
                from app.services.inventory_service import InventoryService
                with self._db.begin_nested():   # savepoint — a failure here can't poison the payment
                    InventoryService(self._db).finalize_booking(booking)
            except Exception:
                pass
            self._db.flush()

        from app.services.notification_service import notify_booking_status
        notify_booking_status(self._db, booking, "confirmed")

        try:
            if booking.traveler_email:
                from app.services.email_service import EmailService
                _pax = list(getattr(booking, "passengers", None) or [])
                EmailService(self._db).send_booking_confirmation(
                    to_email          = booking.traveler_email,
                    traveler_name     = booking.traveler_name or "Traveler",
                    booking_reference = booking.booking_reference,
                    cruise_name       = booking.cruise_name or "",
                    travel_dates      = f"{booking.departure_date or ''} - {booking.return_date or ''}".strip(" -"),
                    cabin_type        = booking.cabin_type or "",
                    locale            = getattr(booking, "locale", "en"),
                    passenger_count   = len(_pax) or booking.number_of_guests or 1,
                    passenger_names   = [p.full_name for p in _pax if p.full_name],
                )
        except Exception as exc:
            logger.error("Failed to send booking confirmation email: %s", exc)

        _wallet_otp_storage.pop(booking_reference, None)

        logger.info(
            "WalletService.pay_booking user_id=%s booking=%s amount=%s",
            user_id, booking_reference, amount
        )
        return PayBookingResponse(
            success=True,
            transaction_reference=txn.transaction_reference,
            remaining_balance=wallet.balance,
            booking_reference=booking_reference
        )

    # ------------------------------------------------------------------
    # Wallet payment OTP
    # ------------------------------------------------------------------

    def send_payment_otp(self, booking_reference: str, email: str) -> SendPaymentOtpResponse:
        from app.services.email_service import EmailService

        otp = f"{random.randint(100000, 999999)}"
        _wallet_otp_storage[booking_reference] = {
            "otp": otp,
            "email": email,
            "expires_at": datetime.utcnow() + timedelta(minutes=OTP_VALIDITY_MINUTES),
            "attempts": 0,
            "resend_count": 0,
            "verified": False,
        }

        email_sent = EmailService(self._db).send_wallet_payment_otp(email, otp)
        if not email_sent:
            raise ValueError("Failed to send OTP email")

        return SendPaymentOtpResponse(success=True, message="OTP sent successfully")

    def resend_payment_otp(self, booking_reference: str) -> SendPaymentOtpResponse:
        from app.services.email_service import EmailService

        entry = _wallet_otp_storage.get(booking_reference)
        if not entry:
            raise ValueError("No OTP session found for this booking")

        if entry["resend_count"] >= MAX_OTP_RESENDS:
            raise ValueError("maximum_resends_reached")

        otp = f"{random.randint(100000, 999999)}"
        entry["otp"] = otp
        entry["expires_at"] = datetime.utcnow() + timedelta(minutes=OTP_VALIDITY_MINUTES)
        entry["resend_count"] += 1
        entry["verified"] = False

        email_sent = EmailService(self._db).send_wallet_payment_otp(entry["email"], otp)
        if not email_sent:
            raise ValueError("Failed to send OTP email")

        return SendPaymentOtpResponse(success=True, message="OTP resent successfully")

    def verify_payment_otp(self, booking_reference: str, otp: str) -> VerifyPaymentOtpResponse:
        entry = _wallet_otp_storage.get(booking_reference)
        if not entry:
            return VerifyPaymentOtpResponse(
                success=False,
                message="No OTP session found for this booking. Please try paying again.",
            )

        if entry["attempts"] >= MAX_OTP_ATTEMPTS:
            return VerifyPaymentOtpResponse(
                success=False,
                attempts_remaining=0,
                max_attempts_reached=True,
                message="You have reached the maximum number of attempts. Please close this booking and start again.",
            )

        if datetime.utcnow() > entry["expires_at"]:
            return VerifyPaymentOtpResponse(
                success=False,
                attempts_remaining=MAX_OTP_ATTEMPTS - entry["attempts"],
                message="OTP has expired. Please resend a new OTP.",
            )

        if otp != entry["otp"]:
            entry["attempts"] += 1
            attempts_remaining = MAX_OTP_ATTEMPTS - entry["attempts"]
            max_reached = attempts_remaining <= 0
            return VerifyPaymentOtpResponse(
                success=False,
                attempts_remaining=max(attempts_remaining, 0),
                max_attempts_reached=max_reached,
                message=(
                    "You have reached the maximum number of attempts. Please close this booking and start again."
                    if max_reached
                    else f"Incorrect OTP. {attempts_remaining} attempt(s) remaining."
                ),
            )

        entry["verified"] = True
        return VerifyPaymentOtpResponse(success=True, verified=True, message="OTP verified successfully")

    def pay_partial(
        self,
        user_id: int,
        booking_reference: str,
        wallet_amount: Decimal,
        payment_method: str,
    ) -> PayPartialResponse:
        from app.models.booking import Booking
        from app.models.payment import PaymentStatus
        from app.repositories.payment_repository import PaymentRepository
        from app.services.payment_service import PaymentService

        booking = (
            self._db.query(Booking)
            .filter(Booking.booking_reference == booking_reference)
            .first()
        )
        if not booking:
            raise ValueError("Booking not found")

        booking_total = Decimal(str(booking.total_amount or 0))
        if wallet_amount >= booking_total:
            raise ValueError("wallet_amount must be less than booking total for partial payment")

        remaining_amount = booking_total - wallet_amount

        payment_repo = PaymentRepository(self._db)
        existing = payment_repo.get_payment_by_booking(booking.id)
        if existing and existing.status == PaymentStatus.COMPLETED:
            raise ValueError("Booking already paid")

        txn_reference: Optional[str] = None
        try:
            with self._db.begin_nested():
                wallet = self._repo.get_by_user_id(user_id, lock=True)
                if wallet is None:
                    wallet = self._repo.get_or_create(user_id)
                if not wallet.is_active:
                    raise WalletInactiveError(user_id)
                if wallet.balance < wallet_amount:
                    raise InsufficientWalletBalanceError(float(wallet.balance), float(wallet_amount))

                wallet, txn = self._repo.debit(
                    wallet,
                    wallet_amount,
                    description=f"Partial booking payment {booking_reference}",
                    payment_reference=booking_reference,
                )
                txn_reference = txn.transaction_reference

            payment_service = PaymentService(self._db)
            result = payment_service.initiate_payment(
                booking_id=booking_reference,
                user_id=user_id,
                payment_method=payment_method,
                amount=float(remaining_amount),
                wallet_amount_used=float(wallet_amount),
            )
        except Exception:
            self.rollback_debit(user_id, wallet_amount, payment_reference=booking_reference)
            raise

        return PayPartialResponse(
            success=True,
            wallet_used=wallet_amount,
            remaining_amount=remaining_amount,
            payment_reference=result["payment_reference"],
            redirect_url=result.get("redirect_url"),
        )

    def refund_to_wallet(
        self,
        user_id: int,
        booking_reference: str,
        refund_amount: Decimal,
        reason: str,
    ) -> WalletRefundResponse:
        with self._db.begin_nested():
            wallet = self._repo.get_or_create(user_id)
            if not wallet.is_active:
                raise WalletInactiveError(user_id)
            wallet, txn = self._repo.refund(
                wallet,
                refund_amount,
                description=f"{reason} — {booking_reference}",
                payment_reference=booking_reference,
            )
        logger.info(
            "WalletService.refund_to_wallet user_id=%s booking=%s amount=%s",
            user_id, booking_reference, refund_amount,
        )
        return WalletRefundResponse(
            success=True,
            transaction_reference=txn.transaction_reference,
            new_balance=wallet.balance,
        )

    def apply_future_credit(
        self,
        user_id: int,
        booking_reference: str,
        credit_amount: Decimal,
    ) -> ApplyFutureCreditResponse:
        from app.models.booking import Booking

        booking = (
            self._db.query(Booking)
            .filter(Booking.booking_reference == booking_reference)
            .first()
        )
        if not booking:
            raise ValueError("Booking not found")

        with self._db.begin_nested():
            wallet = self._repo.get_or_create(user_id)
            wallet = self._repo.get_by_user_id(user_id, lock=True)
            if not wallet.is_active:
                raise WalletInactiveError(user_id)
            wallet = self._repo.apply_future_credit(wallet, credit_amount)

            current_total = Decimal(str(booking.total_amount or 0))
            booking.total_amount = float(max(Decimal("0"), current_total - credit_amount))
            self._db.flush()

        return ApplyFutureCreditResponse(
            success=True,
            credit_used=credit_amount,
            remaining_credit=wallet.future_credit_balance,
        )

    def rollback_debit(
        self,
        user_id: int,
        amount: Decimal,
        payment_reference: str | None = None,
    ) -> None:
        """Reverse a wallet debit — called when gateway payment fails."""
        with self._db.begin_nested():
            wallet = self._repo.get_by_user_id(user_id, lock=True)
            if wallet is None:
                logger.error("rollback_debit: wallet not found for user_id=%s", user_id)
                return
            self._repo.reverse_debit(
                wallet,
                amount,
                description="Wallet Debit Reversal - Payment Failed",
                payment_reference=payment_reference,
            )
        logger.warning(
            "WalletService.rollback_debit user_id=%s amount=%s ref=%s",
            user_id, amount, payment_reference,
        )

    def get_available_for_payment(self, user_id: int, requested: Decimal) -> Decimal:
        """
        Return how much of `requested` can be covered by the wallet balance.
        Returns 0 if the user has no wallet.
        """
        wallet = self._repo.get_by_user_id(user_id)
        if wallet is None:
            return Decimal("0")
        return min(wallet.balance, requested)

    def get_transactions(
        self,
        user_id: int,
        *,
        page: int = 1,
        page_size: int = 20,
    ) -> WalletTransactionListResponse:
        wallet = self._repo.get_by_user_id(user_id)
        if wallet is None:
            raise WalletNotFoundError(user_id)
        items, total = self._repo.get_transactions(wallet.id, page=page, page_size=page_size)
        return WalletTransactionListResponse(
            total=total,
            page=page,
            page_size=page_size,
            items=[WalletTransactionSchema.model_validate(t) for t in items],
        )
