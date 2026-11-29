from sqlalchemy.orm import Session
from app.models.support_ticket import SupportTicket
from app.models.support_ticket_message import SupportTicketMessage
import uuid
from datetime import datetime


def _generate_ticket_id() -> str:
    """Generate a unique ticket ID like IC226561AR26"""
    raw = uuid.uuid4().hex[:10].upper()
    return f"IC{raw}"


def create_traveler_ticket(
    db: Session,
    traveler_id: int,
    partner_id: int,
    category: str,
    issue: str,
    customer_name: str,
    customer_email: str,
    booking_reference: str = None,
) -> SupportTicket:
    """Create a new support ticket raised by a traveler"""
    ticket = SupportTicket(
        ticket_id=_generate_ticket_id(),
        traveler_id=traveler_id,
        partner_id=partner_id,
        category=category,
        issue=issue,
        customer_name=customer_name,
        customer_email=customer_email,
        customer_booking_id=booking_reference,
        status="open",
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return ticket


def get_traveler_tickets(db: Session, traveler_id: int) -> list[SupportTicket]:
    """Get all tickets raised by a specific traveler, newest first"""
    return (
        db.query(SupportTicket)
        .filter(SupportTicket.traveler_id == traveler_id)
        .order_by(SupportTicket.created_at.desc())
        .all()
    )


def get_traveler_ticket_by_id(db: Session, ticket_id: str, traveler_id: int) -> SupportTicket | None:
    """Get a specific ticket by ticket_id, ensuring it belongs to this traveler"""
    return (
        db.query(SupportTicket)
        .filter(
            SupportTicket.ticket_id == ticket_id,
            SupportTicket.traveler_id == traveler_id,
        )
        .first()
    )


def get_traveler_dashboard_counts(db: Session, traveler_id: int) -> dict:
    """Get ticket counts by status for the traveler's dashboard"""
    tickets = (
        db.query(SupportTicket)
        .filter(SupportTicket.traveler_id == traveler_id)
        .all()
    )

    open_count = sum(1 for t in tickets if t.status == "open")
    resolved_count = sum(1 for t in tickets if t.status == "resolved")
    pending_count = sum(1 for t in tickets if t.status == "pending")

    return {
        "open_tickets": open_count,
        "resolved_tickets": resolved_count,
        "pending_tickets": pending_count,
    }


def add_ticket_message(db: Session, ticket_id: str, text: str, sender_type: str) -> SupportTicketMessage:
    msg = SupportTicketMessage(
        ticket_id=ticket_id,
        text=text,
        sender_type=sender_type,
        created_at=datetime.utcnow(),
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg


def get_ticket_messages(db: Session, ticket_id: str) -> list[SupportTicketMessage]:
    return (
        db.query(SupportTicketMessage)
        .filter(SupportTicketMessage.ticket_id == ticket_id)
        .order_by(SupportTicketMessage.created_at.asc())
        .all()
    )
