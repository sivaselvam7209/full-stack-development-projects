"""
Wallet Pydantic V2 schemas for iCruise Egypt.
"""

from datetime import datetime
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------

class WalletCreditRequest(BaseModel):
    """Credit wallet balance — admin or top-up flow."""

    user_id: int = Field(..., gt=0)
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    description: str = Field(default="Wallet Top-Up")
    payment_reference: Optional[str] = Field(None)


class WalletDebitRequest(BaseModel):
    """Debit wallet balance — used internally during payment flow."""

    user_id: int = Field(..., gt=0)
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    description: str = Field(default="Payment Deduction")
    payment_reference: Optional[str] = Field(None)


class TestWalletCreditRequest(BaseModel):
    """Development-only: directly credit the authenticated user's wallet."""

    amount: Decimal = Field(..., gt=0, decimal_places=2, description="Amount to credit for testing")


class PayBookingRequest(BaseModel):
    booking_reference: str = Field(..., min_length=1)
    amount: Decimal = Field(..., gt=0, decimal_places=2)


class PayPartialRequest(BaseModel):
    booking_reference: str = Field(..., min_length=1)
    wallet_amount: Decimal = Field(..., gt=0, decimal_places=2)
    payment_method: str = Field(default="credit_card")


class WalletRefundRequest(BaseModel):
    booking_reference: str = Field(..., min_length=1)
    refund_amount: Decimal = Field(..., gt=0, decimal_places=2)
    reason: str = Field(default="Booking Cancelled")


class ApplyFutureCreditRequest(BaseModel):
    booking_reference: str = Field(..., min_length=1)
    credit_amount: Decimal = Field(..., gt=0, decimal_places=2)


class SendPaymentOtpRequest(BaseModel):
    booking_reference: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)


class ResendPaymentOtpRequest(BaseModel):
    booking_reference: str = Field(..., min_length=1)


class VerifyPaymentOtpRequest(BaseModel):
    booking_reference: str = Field(..., min_length=1)
    otp: str = Field(..., min_length=6, max_length=6)


# ---------------------------------------------------------------------------
# Response Schemas
# ---------------------------------------------------------------------------

class WalletTransactionSchema(BaseModel):
    id: int
    transaction_reference: str
    transaction_type: str
    amount: Decimal
    balance_before: Decimal
    balance_after: Decimal
    description: Optional[str]
    payment_reference: Optional[str]
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class WalletTransactionSummarySchema(BaseModel):
    transaction_reference: str
    transaction_type: str
    amount: Decimal
    status: str
    created_at: datetime
    description: Optional[str] = None
    payment_reference: Optional[str] = None

    model_config = {"from_attributes": True}


class WalletBalanceResponse(BaseModel):
    wallet_number: str
    available_balance: Decimal
    currency: str
    status: str


class WalletTransactionsResponse(BaseModel):
    transactions: list[WalletTransactionSummarySchema]


class PayBookingResponse(BaseModel):
    success: bool
    transaction_reference: str
    remaining_balance: Decimal
    booking_reference: str


class PayPartialResponse(BaseModel):
    success: bool
    wallet_used: Decimal
    remaining_amount: Decimal
    payment_reference: str
    redirect_url: Optional[str] = None


class WalletRefundResponse(BaseModel):
    success: bool
    transaction_reference: str
    new_balance: Decimal


class FutureCreditResponse(BaseModel):
    credit_balance: Decimal
    currency: str


class ApplyFutureCreditResponse(BaseModel):
    success: bool
    credit_used: Decimal
    remaining_credit: Decimal


class SendPaymentOtpResponse(BaseModel):
    success: bool
    message: str


class VerifyPaymentOtpResponse(BaseModel):
    success: bool
    verified: bool = False
    attempts_remaining: int = 0
    max_attempts_reached: bool = False
    message: str


class WalletStatementResponse(BaseModel):
    wallet_number: str
    opening_balance: Decimal
    closing_balance: Decimal
    total_credits: Decimal
    total_debits: Decimal


class TestWalletCreditResponse(BaseModel):
    success: bool
    balance: Decimal


class WalletResponse(BaseModel):
    id: int
    balance: Decimal
    currency: str
    is_active: bool = True

    model_config = {"from_attributes": True}


class WalletDetailResponse(WalletResponse):
    """Wallet with transaction history."""

    transactions: list[WalletTransactionSchema] = []


class WalletCreditResponse(BaseModel):
    success: bool
    wallet_id: int
    user_id: int
    credited_amount: Decimal
    new_balance: Decimal
    transaction_reference: str
    message: str


class WalletDebitResponse(BaseModel):
    success: bool
    wallet_id: int
    user_id: int
    debited_amount: Decimal
    new_balance: Decimal
    transaction_reference: str
    message: str


class WalletTransactionListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[WalletTransactionSchema]


class WalletDashboardResponse(BaseModel):
    balance: Decimal
    currency: str
    total_added: Decimal
    total_used: Decimal
    last_transaction_date: Optional[datetime]
    recent_transactions: list[WalletTransactionSummarySchema]
