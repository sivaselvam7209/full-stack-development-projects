"""
Wallet Repository — data-access layer for wallets and wallet_transactions.
"""

import logging
from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.wallet import Wallet, WalletTransaction
from app.utils.wallet_utils import (
    format_wallet_number,
    generate_refund_reference,
    generate_wallet_transaction_reference,
)

logger = logging.getLogger(__name__)


class WalletRepository:
    """CRUD + query operations for Wallet and WalletTransaction models."""

    def __init__(self, db: Session) -> None:
        self._db = db

    # ------------------------------------------------------------------
    # Wallet CRUD
    # ------------------------------------------------------------------

    def get_by_user_id(self, user_id: int, *, lock: bool = False) -> Optional[Wallet]:
        stmt = select(Wallet).where(Wallet.user_id == user_id)
        if lock:
            stmt = stmt.with_for_update()
        return self._db.execute(stmt).scalar_one_or_none()

    def get_or_create(self, user_id: int, currency: str = "USD") -> Wallet:
        wallet = self.get_by_user_id(user_id)
        if wallet is None:
            wallet = Wallet(
                user_id=user_id,
                balance=Decimal("0"),
                future_credit_balance=Decimal("0"),
                currency=currency,
            )
            self._db.add(wallet)
            self._db.flush()
            logger.info("Wallet created for user_id=%s number=%s", user_id, format_wallet_number(user_id))
        return wallet

    def credit(
        self,
        wallet: Wallet,
        amount: Decimal,
        *,
        description: str = "Credit",
        payment_reference: Optional[str] = None,
        transaction_reference: Optional[str] = None,
    ) -> tuple[Wallet, WalletTransaction]:
        """Add funds to wallet. Must be called inside an open transaction."""
        balance_before = wallet.balance
        wallet.balance += amount
        wallet.updated_at = datetime.utcnow()

        txn = self._record_transaction(
            wallet=wallet,
            transaction_type="CREDIT",
            amount=amount,
            balance_before=balance_before,
            balance_after=wallet.balance,
            description=description,
            payment_reference=payment_reference,
            status="SUCCESS",
            transaction_reference=transaction_reference or generate_wallet_transaction_reference(),
        )
        logger.info(
            "Wallet CREDIT user_id=%s amount=%s new_balance=%s",
            wallet.user_id, amount, wallet.balance,
        )
        return wallet, txn

    def debit(
        self,
        wallet: Wallet,
        amount: Decimal,
        *,
        description: str = "Debit",
        payment_reference: Optional[str] = None,
        transaction_reference: Optional[str] = None,
    ) -> tuple[Wallet, WalletTransaction]:
        """Deduct funds from wallet. Raises ValueError if insufficient balance."""
        if wallet.balance < amount:
            raise ValueError(
                f"Insufficient wallet balance. Available: {wallet.balance}, Required: {amount}"
            )

        balance_before = wallet.balance
        wallet.balance -= amount
        wallet.updated_at = datetime.utcnow()

        txn = self._record_transaction(
            wallet=wallet,
            transaction_type="DEBIT",
            amount=amount,
            balance_before=balance_before,
            balance_after=wallet.balance,
            description=description,
            payment_reference=payment_reference,
            status="SUCCESS",
            transaction_reference=transaction_reference or generate_wallet_transaction_reference(),
        )
        logger.info(
            "Wallet DEBIT user_id=%s amount=%s new_balance=%s",
            wallet.user_id, amount, wallet.balance,
        )
        return wallet, txn

    def reverse_debit(
        self,
        wallet: Wallet,
        amount: Decimal,
        *,
        description: str = "Debit Reversal",
        payment_reference: Optional[str] = None,
    ) -> tuple[Wallet, WalletTransaction]:
        """Reverse a previous debit — used in rollback scenarios."""
        balance_before = wallet.balance
        wallet.balance += amount
        wallet.updated_at = datetime.utcnow()

        txn = self._record_transaction(
            wallet=wallet,
            transaction_type="CREDIT",
            amount=amount,
            balance_before=balance_before,
            balance_after=wallet.balance,
            description=description,
            payment_reference=payment_reference,
            status="SUCCESS",
        )
        logger.warning(
            "Wallet DEBIT REVERSED user_id=%s amount=%s new_balance=%s",
            wallet.user_id, amount, wallet.balance,
        )
        return wallet, txn

    def apply_future_credit(
        self,
        wallet: Wallet,
        amount: Decimal,
    ) -> Wallet:
        """Deduct future cruise credit balance."""
        if wallet.future_credit_balance < amount:
            raise ValueError(
                f"Insufficient future credit. Available: {wallet.future_credit_balance}, Required: {amount}"
            )
        wallet.future_credit_balance -= amount
        wallet.updated_at = datetime.utcnow()
        self._db.flush()
        return wallet

    def add_future_credit(
        self,
        wallet: Wallet,
        amount: Decimal,
    ) -> Wallet:
        """Add future cruise credit balance."""
        wallet.future_credit_balance += amount
        wallet.updated_at = datetime.utcnow()
        self._db.flush()
        return wallet

    def refund(
        self,
        wallet: Wallet,
        amount: Decimal,
        *,
        description: str = "Refund",
        payment_reference: Optional[str] = None,
    ) -> tuple[Wallet, WalletTransaction]:
        """Credit wallet with a refund reference."""
        return self.credit(
            wallet,
            amount,
            description=description,
            payment_reference=payment_reference,
            transaction_reference=generate_refund_reference(),
        )

    # ------------------------------------------------------------------
    # Transaction queries
    # ------------------------------------------------------------------

    def get_transactions(
        self,
        wallet_id: int,
        *,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[WalletTransaction], int]:
        base = select(WalletTransaction).where(WalletTransaction.wallet_id == wallet_id)
        total = self._db.execute(
            select(func.count()).select_from(base.subquery())
        ).scalar_one()
        items = (
            self._db.execute(
                base.order_by(WalletTransaction.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
            .scalars()
            .all()
        )
        return list(items), total

    def get_all_transactions(self, wallet_id: int) -> list[WalletTransaction]:
        stmt = (
            select(WalletTransaction)
            .where(WalletTransaction.wallet_id == wallet_id)
            .order_by(WalletTransaction.created_at.asc())
        )
        return list(self._db.execute(stmt).scalars().all())

    def get_statement_totals(self, wallet_id: int) -> dict[str, Decimal]:
        credits = self._db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                WalletTransaction.wallet_id == wallet_id,
                WalletTransaction.transaction_type == "CREDIT",
                WalletTransaction.status == "SUCCESS",
            )
        ).scalar_one()
        debits = self._db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                WalletTransaction.wallet_id == wallet_id,
                WalletTransaction.transaction_type == "DEBIT",
                WalletTransaction.status == "SUCCESS",
            )
        ).scalar_one()
        first_txn = self._db.execute(
            select(WalletTransaction)
            .where(WalletTransaction.wallet_id == wallet_id)
            .order_by(WalletTransaction.created_at.asc())
            .limit(1)
        ).scalar_one_or_none()

        opening = first_txn.balance_before if first_txn else Decimal("0")
        return {
            "opening_balance": Decimal(str(opening)),
            "total_credits": Decimal(str(credits)),
            "total_debits": Decimal(str(debits)),
        }

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _record_transaction(
        self,
        *,
        wallet: Wallet,
        transaction_type: str,
        amount: Decimal,
        balance_before: Decimal,
        balance_after: Decimal,
        description: str,
        payment_reference: Optional[str],
        status: str,
        transaction_reference: Optional[str] = None,
    ) -> WalletTransaction:
        txn = WalletTransaction(
            wallet_id=wallet.id,
            transaction_reference=transaction_reference or generate_wallet_transaction_reference(),
            transaction_type=transaction_type,
            amount=amount,
            balance_before=balance_before,
            balance_after=balance_after,
            description=description,
            payment_reference=payment_reference,
            status=status,
        )
        self._db.add(txn)
        self._db.flush()
        return txn
