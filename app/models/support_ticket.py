# app/models/support_ticket.py
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.db.base import Base
from datetime import datetime
import enum


class TicketStatus(str, enum.Enum):
    open       = "open"
    pending    = "pending"
    resolved   = "resolved"
    escalated  = "escalated"


class TicketCategory(str, enum.Enum):
    payment_issue  = "Payment Issue"
    booking_issue  = "Booking Issue"
    refund_query   = "Refund Query"
    account_issue  = "Account Issue"
    other          = "Other"


class ResolutionType(str, enum.Enum):
    payment_issue_resolved = "Payment Issue resolved"
    booking_confirmed      = "Booking confirmed"
    refund_processed       = "Refund Processed"
    other                  = "Other"


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id                  = Column(Integer, primary_key=True, index=True)
    ticket_id           = Column(String(20), unique=True, nullable=False)

    # The partner handling this ticket
    partner_id          = Column(Integer, ForeignKey("users.id"), nullable=False)
    # The traveler who raised the ticket
    traveler_id         = Column(Integer, ForeignKey("users.id"), nullable=True)

    # Customer information (denormalized for quick access)
    customer_name       = Column(String(100), nullable=True)
    customer_email      = Column(String(100), nullable=True)
    customer_booking_id = Column(String(50), nullable=True)

    # Ticket details
    category            = Column(String(100), nullable=False)
    issue               = Column(Text, nullable=False)
    status              = Column(String(20), default="open")

    # Resolution details
    resolution_notes    = Column(Text, nullable=True)
    resolution_type     = Column(String(100), nullable=True)
    notify_email        = Column(Boolean, default=False)
    notify_app          = Column(Boolean, default=False)

    # User who resolved the ticket (could be partner or admin)
    resolved_by         = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolved_at         = Column(DateTime, nullable=True)

    # User who escalated the ticket
    escalated_by        = Column(Integer, ForeignKey("users.id"), nullable=True)
    escalated_at        = Column(DateTime, nullable=True)

    # Timestamps
    created_at          = Column(DateTime, default=datetime.utcnow)
    updated_at          = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    partner   = relationship("User", foreign_keys=[partner_id])    # Partner handling the ticket
    traveler  = relationship("User", foreign_keys=[traveler_id])   # Traveler who raised it
    resolver  = relationship("User", foreign_keys=[resolved_by])   # Who resolved it
