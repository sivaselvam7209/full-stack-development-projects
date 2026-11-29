from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.repositories.payment_reconciliation_repository import PaymentReconciliationRepository
from app.schemas.payment_reconciliation import PaymentRecord


class PaymentReconciliationService:
    """
    Matches each paid booking against its underlying transaction.

    Wallet payments are fully verifiable: WalletService.pay_booking stores the
    WalletTransaction.transaction_reference back onto Booking.payment_reference,
    so we can look the ledger entry up and compare amounts.

    Stripe payments only carry a Checkout Session id (booking.payment_reference)
    recorded at confirmation time — there is no local ledger to re-verify the
    amount against without calling the Stripe API, so they're trusted as-is.
    Bookings paid via Stripe before this tracking existed have no reference at
    all and are reported as unmatched.
    """

    def __init__(self, db: Session):
        self.db = db
        self.repo = PaymentReconciliationRepository(db)

    def _check_match(self, booking: Booking) -> tuple[bool, str]:
        if not booking.payment_reference:
            if booking.payment_method == "stripe":
                return False, "Paid before reference tracking was added — verify manually in Stripe"
            return False, "No transaction reference recorded"

        if booking.payment_method == "wallet":
            txn = self.repo.get_wallet_transaction(booking.payment_reference)
            if not txn:
                return False, "Transaction reference not found in wallet ledger"
            if abs(float(txn.amount) - (booking.total_amount or 0)) > 0.01:
                return False, f"Amount mismatch: booking ${booking.total_amount:.2f} vs ledger ${float(txn.amount):.2f}"
            return True, "Matched against wallet ledger"

        if booking.payment_method == "stripe":
            return True, "Stripe transaction recorded at confirmation"

        return False, "Unknown payment method"

    def get_all(self) -> list[PaymentRecord]:
        records = []
        for booking in self.repo.get_paid_bookings():
            matched, note = self._check_match(booking)
            records.append(PaymentRecord(
                booking_reference=booking.booking_reference,
                traveler_name=booking.traveler_name,
                payment_method=booking.payment_method,
                amount=booking.total_amount or 0,
                booking_status=booking.booking_status,
                transaction_reference=booking.payment_reference,
                matched=matched,
                match_note=note,
            ))
        return records
