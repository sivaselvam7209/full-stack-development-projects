from pydantic import BaseModel
from typing import Optional


class PaymentRecord(BaseModel):
    booking_reference: str
    traveler_name: Optional[str] = None
    payment_method: Optional[str] = None
    amount: float
    booking_status: str
    transaction_reference: Optional[str] = None
    matched: bool
    match_note: str
