from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.wallet import WalletTransaction


class PaymentReconciliationRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_paid_bookings(self) -> list[Booking]:
        return (
            self.db.query(Booking)
            .filter(Booking.payment_method.isnot(None))
            .order_by(Booking.created_at.desc())
            .all()
        )

    def get_wallet_transaction(self, transaction_reference: str) -> WalletTransaction | None:
        return (
            self.db.query(WalletTransaction)
            .filter(WalletTransaction.transaction_reference == transaction_reference)
            .first()
        )
