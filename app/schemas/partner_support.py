from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime


# ── PENDING ─────────────────────────────────────────────
class PendingTicketRequest(BaseModel):
    ticket_id: str                                         # e.g. "IC..."
    # What's being done / waited on — shown to the traveler in the ticket chat
    note: Optional[str] = Field(None, max_length=500)


# ── ESCALATE ────────────────────────────────────────────
class EscalateTicketRequest(BaseModel):
    ticket_id: str      # e.g. "IC..."
    reason: str         # Why escalating


# ── RESOLVE ─────────────────────────────────────────────
class ResolveTicketRequest(BaseModel):
    ticket_id: str          # e.g. "IC..."
    resolution_notes: str   # "Payment has been verified successfully..."
    resolution_type: str    # "Payment Issue resolved" / "Booking confirmed" / etc.
    notify_email: bool = True   # Notify user via email (an admin resolve always emails)
    notify_app: bool = False    # Notify user via app notification (partner resolve only)


# ── RESPONSES ───────────────────────────────────────────
class TicketSummaryResponse(BaseModel):
    ticket_id: str
    user_name: str
    category: str
    issue: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class TicketDetailResponse(BaseModel):
    ticket_id: str
    user_name: str
    category: str
    issue: str
    status: str
    resolution_notes: Optional[str]
    resolution_type: Optional[str]
    resolved_by_name: Optional[str]
    resolved_at: Optional[datetime]
    notify_email: bool
    notify_app: bool
    created_at: datetime

    class Config:
        from_attributes = True


class SupportDashboardResponse(BaseModel):
    open_tickets: int
    resolved_tickets: int
    pending_tickets: int
    escalated_tickets: int
    recent_tickets: list[TicketSummaryResponse]


class ResolveTicketResponse(BaseModel):
    ticket_id: str
    status: str             # "resolved"
    resolved_by: str        # "Partner User"
    resolved_at: str        # "15-Jul-2026 11:45 AM"
    notification_sent: str  # "Sent to user" / "Not sent"
    email_sent: Optional[bool] = None    # admin resolve: the resolution email went out
    traveler_name: Optional[str] = None  # …to this traveler
