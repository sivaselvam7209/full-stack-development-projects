"""
Wallet models for iCruise Egypt.

Exports required by app/models/__init__.py:
    Wallet, WalletTopup, WalletTopupStatus,
    WalletTransaction, WalletTransactionStatus, WalletTransactionType
"""

import enum
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    TIMESTAMP,
    Text,
    text,
)
from sqlalchemy.orm import relationship

from app.db.base import Base


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class WalletTransactionType(str, enum.Enum):
    CREDIT = "CREDIT"
    DEBIT = "DEBIT"


class WalletTransactionStatus(str, enum.Enum):
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    PENDING = "PENDING"
    REVERSED = "REVERSED"


class WalletTopupStatus(str, enum.Enum):
    PENDING = "PENDING"
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


# ---------------------------------------------------------------------------
# Wallet
# ---------------------------------------------------------------------------

class Wallet(Base):
    __tablename__ = "wallets"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    user_id = Column(
        BigInteger,
        nullable=False,
        unique=True,
        index=True
    )

    balance = Column(
        Numeric(18, 2),
        nullable=False,
        default=0
    )

    future_credit_balance = Column(
        Numeric(18, 2),
        nullable=False,
        default=0,
    )

    currency = Column(
        String(10),
        nullable=False,
        default="USD"
    )

    is_active = Column(
        Boolean,
        nullable=False,
        default=True
    )

    created_at = Column(
        TIMESTAMP(timezone=True),
        server_default=text("NOW()"),
        nullable=False
    )

    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=text("NOW()"),
        onupdate=datetime.utcnow,
        nullable=False
    )

    transactions = relationship(
        "WalletTransaction",
        back_populates="wallet",
        cascade="all, delete-orphan"
    )

    topups = relationship(
        "WalletTopup",
        back_populates="wallet",
        cascade="all, delete-orphan"
    )

    def __repr__(self):
        return (
            f"<Wallet id={self.id} "
            f"user_id={self.user_id} "
            f"balance={self.balance} "
            f"currency={self.currency}>"
        )


# ---------------------------------------------------------------------------
# Wallet Topups
# ---------------------------------------------------------------------------

class WalletTopup(Base):
    """Records every top-up attempt (gateway payment → wallet credit)."""

    __tablename__ = "wallet_topups"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    wallet_id = Column(
        BigInteger,
        ForeignKey("wallets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    topup_reference = Column(
        String(50),
        unique=True,
        nullable=False,
        index=True
    )

    amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    currency = Column(
        String(10),
        nullable=False,
        default="USD"
    )

    payment_reference = Column(
        String(255),
        nullable=True,
        index=True
    )

    gateway = Column(
        String(50),
        nullable=True
    )

    status = Column(
        Enum(WalletTopupStatus, name="wallettopupstatus"),
        nullable=False,
        default=WalletTopupStatus.PENDING,
    )

    notes = Column(
        Text,
        nullable=True
    )

    created_at = Column(
        TIMESTAMP(timezone=True),
        server_default=text("NOW()"),
        nullable=False
    )

    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=text("NOW()"),
        onupdate=datetime.utcnow,
        nullable=False
    )

    wallet = relationship(
        "Wallet",
        back_populates="topups"
    )

    __table_args__ = (
        Index("ix_wallet_topups_status", "status"),
    )

    def __repr__(self):
        return (
            f"<WalletTopup id={self.id} "
            f"wallet_id={self.wallet_id} "
            f"amount={self.amount} "
            f"status={self.status}>"
        )


# ---------------------------------------------------------------------------
# Wallet Transactions
# ---------------------------------------------------------------------------

class WalletTransaction(Base):
    """Records every debit/credit movement against a wallet."""

    __tablename__ = "wallet_transactions"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    wallet_id = Column(
        BigInteger,
        ForeignKey("wallets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    transaction_reference = Column(
        String(50),
        unique=True,
        nullable=False,
        index=True
    )

    transaction_type = Column(
        Enum(
            WalletTransactionType,
            name="wallettransactiontype"
        ),
        nullable=False,
    )

    amount = Column(
        Numeric(18, 2),
        nullable=False
    )

    balance_before = Column(
        Numeric(18, 2),
        nullable=False
    )

    balance_after = Column(
        Numeric(18, 2),
        nullable=False
    )

    description = Column(
        String(255),
        nullable=True
    )

    payment_reference = Column(
        String(255),
        nullable=True,
        index=True
    )

    status = Column(
        Enum(
            WalletTransactionStatus,
            name="wallettransactionstatus"
        ),
        nullable=False,
        default=WalletTransactionStatus.SUCCESS,
    )

    created_at = Column(
        TIMESTAMP(timezone=True),
        server_default=text("NOW()"),
        nullable=False
    )

    wallet = relationship(
        "Wallet",
        back_populates="transactions"
    )

    __table_args__ = (
        Index(
            "ix_wallet_transactions_type_status",
            "transaction_type",
            "status"
        ),
    )

    def __repr__(self):
        return (
            f"<WalletTransaction id={self.id} "
            f"wallet_id={self.wallet_id} "
            f"type={self.transaction_type} "
            f"amount={self.amount} "
            f"status={self.status}>"
        )
