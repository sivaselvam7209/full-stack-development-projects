# app/schemas/traveler_support.py
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
from enum import Enum


class TicketCategory(str, Enum):
    payment_issue = "Payment Issue"
    booking_issue = "Booking Issue"
    refund_query = "Refund Query"
    account_issue = "Account Issue"
    other = "Other"


# ── CREATE TICKET FROM CHAT ──────────────────────────────
class CreateTravelerTicketRequest(BaseModel):
    category: str
    issue: str
    booking_reference: str  # Required — traveler must specify which booking


# ── RESPONSE ─────────────────────────────────────────────
class TravelerTicketResponse(BaseModel):
    ticket_id: str
    category: str
    issue: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class TicketMessageResponse(BaseModel):
    id: int
    text: str
    sender_type: str
    created_at: datetime

    class Config:
        from_attributes = True


class TravelerTicketDetailResponse(BaseModel):
    ticket_id: str
    category: str
    issue: str
    status: str
    resolution_notes: Optional[str]
    resolution_type: Optional[str]
    resolved_at: Optional[datetime]
    created_at: datetime
    messages: Optional[list[TicketMessageResponse]] = []  # For chat messages

    class Config:
        from_attributes = True


class TravelerDashboardResponse(BaseModel):
    open_tickets: int
    resolved_tickets: int
    pending_tickets: int
    recent_tickets: list[TravelerTicketResponse]
