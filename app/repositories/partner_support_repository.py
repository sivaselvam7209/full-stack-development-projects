# app/repositories/partner_support_repository.py
from sqlalchemy.orm import Session, joinedload
from app.models.support_ticket import SupportTicket
from datetime import datetime


def get_partner_tickets(db: Session, partner_id: int) -> list[SupportTicket]:
    """Get all tickets assigned to this partner, newest first."""
    return (
        db.query(SupportTicket)
        .options(joinedload(SupportTicket.traveler))
        .options(joinedload(SupportTicket.partner))
        .filter(SupportTicket.partner_id == partner_id)
        .order_by(SupportTicket.created_at.desc())
        .all()
    )


def get_partner_ticket_by_id(db: Session, ticket_id: str, partner_id: int) -> SupportTicket:
    """Get a specific ticket if it belongs to this partner."""
    return (
        db.query(SupportTicket)
        .options(joinedload(SupportTicket.traveler))
        .options(joinedload(SupportTicket.partner))
        .options(joinedload(SupportTicket.resolver))
        .filter(
            SupportTicket.ticket_id == ticket_id,
            SupportTicket.partner_id == partner_id,
        )
        .first()
    )


def get_dashboard_counts(db: Session, partner_id: int) -> dict:
    """Get ticket statistics for the partner's dashboard."""
    base = db.query(SupportTicket).filter(SupportTicket.partner_id == partner_id)
    return {
        "open_tickets":      base.filter(SupportTicket.status == "open").count(),
        "resolved_tickets":  base.filter(SupportTicket.status == "resolved").count(),
        "pending_tickets":   base.filter(SupportTicket.status == "pending").count(),
        "escalated_tickets": base.filter(SupportTicket.status == "escalated").count(),
    }


def escalate_ticket(db: Session, ticket_id: str, escalated_by: int) -> SupportTicket:
    """Escalate a ticket."""
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == ticket_id).first()
    if not ticket:
        return None
    ticket.status       = "escalated"
    ticket.escalated_by = escalated_by
    ticket.escalated_at = datetime.utcnow()
    ticket.updated_at   = datetime.utcnow()
    db.commit()
    db.refresh(ticket)
    return ticket


def mark_ticket_pending(db: Session, ticket_id: str) -> SupportTicket:
    """Pending = someone is working on it / waiting on something; still open for action."""
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == ticket_id).first()
    if not ticket:
        return None
    ticket.status     = "pending"
    ticket.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(ticket)
    return ticket


def resolve_ticket(
    db: Session,
    ticket_id: str,
    resolved_by: int,
    resolution_notes: str,
    resolution_type: str,
    notify_email: bool,
    notify_app: bool,
) -> SupportTicket:
    """Resolve a ticket."""
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == ticket_id).first()
    if not ticket:
        return None
    ticket.status           = "resolved"
    ticket.resolution_notes = resolution_notes
    ticket.resolution_type  = resolution_type
    ticket.notify_email     = notify_email
    ticket.notify_app       = notify_app
    ticket.resolved_by      = resolved_by
    ticket.resolved_at      = datetime.utcnow()
    ticket.updated_at       = datetime.utcnow()
    db.commit()
    db.refresh(ticket)
    return ticket


# ── Admin (all-tickets, no partner filter) ──────────────────────────────────
def get_all_tickets(db: Session) -> list[SupportTicket]:
    """Admin: every support ticket across all partners, newest first."""
    return (
        db.query(SupportTicket)
        .options(joinedload(SupportTicket.traveler))
        .options(joinedload(SupportTicket.partner))
        .order_by(SupportTicket.created_at.desc())
        .all()
    )


def get_ticket_by_id_any(db: Session, ticket_id: str) -> SupportTicket:
    """Admin: fetch any ticket by id, regardless of partner."""
    return (
        db.query(SupportTicket)
        .options(joinedload(SupportTicket.traveler))
        .options(joinedload(SupportTicket.partner))
        .options(joinedload(SupportTicket.resolver))
        .filter(SupportTicket.ticket_id == ticket_id)
        .first()
    )


def get_dashboard_counts_all(db: Session) -> dict:
    """Admin: ticket statistics across all partners."""
    base = db.query(SupportTicket)
    return {
        "open_tickets":      base.filter(SupportTicket.status == "open").count(),
        "resolved_tickets":  base.filter(SupportTicket.status == "resolved").count(),
        "pending_tickets":   base.filter(SupportTicket.status == "pending").count(),
        "escalated_tickets": base.filter(SupportTicket.status == "escalated").count(),
    }


def search_all_tickets(db: Session, keyword: str) -> list[SupportTicket]:
    """Admin: search all tickets by Ticket ID or Customer Name."""
    return (
        db.query(SupportTicket)
        .options(joinedload(SupportTicket.traveler))
        .options(joinedload(SupportTicket.partner))
        .filter(
            (SupportTicket.ticket_id.ilike(f"%{keyword}%")) |
            (SupportTicket.customer_name.ilike(f"%{keyword}%"))
        )
        .order_by(SupportTicket.created_at.desc())
        .all()
    )


def search_partner_tickets(db: Session, partner_id: int, keyword: str) -> list[SupportTicket]:
    """Search tickets by Ticket ID or Customer Name for this partner."""
    return (
        db.query(SupportTicket)
        .options(joinedload(SupportTicket.traveler))
        .options(joinedload(SupportTicket.partner))
        .filter(SupportTicket.partner_id == partner_id)
        .filter(
            (SupportTicket.ticket_id.ilike(f"%{keyword}%")) |
            (SupportTicket.customer_name.ilike(f"%{keyword}%"))
        )
        .all()
    )
