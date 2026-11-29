# app/api/partner_support.py
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.dependencies import get_current_user
from app.schemas.partner_support import (
    EscalateTicketRequest,
    ResolveTicketRequest,
)
from app.services import partner_support_service as service
from app.models.user import User

# Registered in main.py with prefix="/partner/support" (no prefix here).
router = APIRouter(tags=["Partner - Help & Support"])


def require_partner(current_user: User = Depends(get_current_user)):
    if current_user.role != "partner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Partner role required.",
        )
    return current_user


@router.get("/dashboard")
def get_support_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_partner),
):
    """Support dashboard: counts + recent tickets for this partner."""
    return service.get_support_dashboard(db, current_user.id)


# NOTE: /tickets/search MUST be declared before /tickets/{ticket_id},
# otherwise "search" would be captured as a ticket_id.
@router.get("/tickets/search")
def search_tickets(
    keyword: str = Query(..., description="Search by Ticket ID or Customer Name"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_partner),
):
    """Search this partner's tickets."""
    return service.search_support_tickets(db, current_user.id, keyword)


@router.put("/tickets/escalate")
def escalate_ticket(
    request: EscalateTicketRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_partner),
):
    """Escalate a ticket."""
    return service.escalate_ticket(db, request, current_user.id)


@router.put("/tickets/resolve")
def resolve_ticket(
    request: ResolveTicketRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_partner),
):
    """Resolve a ticket."""
    return service.resolve_ticket(db, request, current_user.id)


@router.get("/tickets")
def list_tickets(
    status: str = Query(None, description="Filter: open / pending / resolved / escalated"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_partner),
):
    """List this partner's tickets."""
    tickets = service.get_support_dashboard(db, current_user.id)
    if status:
        return [t for t in tickets.recent_tickets if t.status == status]
    return tickets.recent_tickets


@router.get("/tickets/{ticket_id}")
def get_ticket_detail(
    ticket_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_partner),
):
    """Ticket detail."""
    return service.get_ticket_detail(db, ticket_id, current_user.id)
