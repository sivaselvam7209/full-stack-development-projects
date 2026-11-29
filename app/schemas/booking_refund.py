from pydantic import BaseModel
from typing import Optional


class BookingRefundCreate(BaseModel):
    booking_reference: str
    reason: Optional[str] = None
    eligibility: str = "Eligible"        # "Eligible" | "Not Eligible"


class BookingRefundProcess(BaseModel):
    refund_method: str                   # "original" | "manual"
    cancellation_fee: float = 0.0


class TravelerCancelRequest(BaseModel):
    reason: str
    refund_method: Optional[str] = None   # traveler's choice: "original" | "wallet"


class BookingRefundResponse(BaseModel):
    id: int
    booking_reference: str
    booking_status: Optional[str] = None
    traveler_name: Optional[str] = None
    traveler_email: Optional[str] = None
    cruise_name: Optional[str] = None
    travel_dates: Optional[str] = None
    departure_date: Optional[str] = None
    booking_date: Optional[str] = None
    requested_on: Optional[str] = None
    reason: Optional[str] = None
    eligibility: str
    original_amount: float
    cancellation_fee: float
    refund_amount: Optional[float] = None
    refund_method: Optional[str] = None
    refund_status: str
    transaction_id: Optional[str] = None
    refunded_at: Optional[str] = None        # when the admin completed it (ISO date-time)
    # Which cancellation-policy rule the refund came from (booking_refund_service.policy_fields)
    cancelled_on: Optional[str] = None
    refund_percent: float = 0.0              # share of the amount paid that's refunded
    policy: Optional[dict] = None            # tier, percent, label, rule, detail, …
    policy_amount: Optional[float] = None    # what the policy alone refunds
    amount_adjusted: bool = False            # admin set another amount / marked it Not Eligible
