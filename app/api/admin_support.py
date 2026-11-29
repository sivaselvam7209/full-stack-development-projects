# app/api/admin_support.py
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.dependencies import require_admin
from app.schemas.partner_support import (
    EscalateTicketRequest,
    PendingTicketRequest,
    ResolveTicketRequest,
)
from app.schemas.Faq_schema import CreateFAQRequest, UpdateFAQRequest
from app.schemas.announcement_schema import (
    CreateAnnouncementRequest,
    UpdateAnnouncementRequest,
)
from app.services import partner_support_service as service
from app.services import faq_service
from app.services import announcement_service

# Registered in main.py with prefix="/admin/support" (no prefix here).
# The admin sees ALL support tickets across every partner.
router = APIRouter(tags=["Admin - Help & Support"])


@router.get("/dashboard")
def get_admin_support_dashboard(
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Admin support dashboard: counts + recent tickets across all partners."""
    return service.get_admin_support_dashboard(db)


# NOTE: /tickets/search MUST come before /tickets/{ticket_id}.
@router.get("/tickets/search")
def search_admin_tickets(
    keyword: str = Query(..., description="Search by Ticket ID or Customer Name"),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Search all tickets."""
    return service.search_admin_tickets(db, keyword)


@router.put("/tickets/escalate")
def escalate_ticket(
    request: EscalateTicketRequest,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Escalate any ticket."""
    return service.escalate_ticket_admin(db, request)


@router.put("/tickets/pending")
def mark_ticket_pending(
    request: PendingTicketRequest,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Mark a ticket as pending — work in progress / waiting on something."""
    return service.mark_ticket_pending_admin(db, request)


@router.put("/tickets/resolve")
def resolve_ticket(
    request: ResolveTicketRequest,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Resolve any ticket."""
    return service.resolve_ticket_admin(db, request)


@router.get("/tickets")
def list_admin_tickets(
    status: str = Query(None, description="Filter: open / pending / resolved / escalated"),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """List recent tickets across all partners (optionally filtered by status)."""
    dashboard = service.get_admin_support_dashboard(db)
    if status:
        return [t for t in dashboard.recent_tickets if t.status == status]
    return dashboard.recent_tickets


@router.get("/tickets/{ticket_id}")
def get_admin_ticket_detail(
    ticket_id: str,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Any ticket's detail."""
    return service.get_admin_ticket_detail(db, ticket_id)


# -- FAQ Management (Admin - Help & Support) --------------------------------
# FAQs are managed exclusively by admins and surfaced to travelers/partners
# elsewhere as read-only help content.

@router.get("/faqs")
def list_faqs(
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """FAQ Management list: FAQ ID / Category / Question / Status."""
    return faq_service.list_faqs(db)


# NOTE: /faqs/search MUST come before /faqs/{faq_id}.
@router.get("/faqs/search")
def search_faqs(
    keyword: str = Query(..., description="Search By Question (or FAQ ID)"),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """'Search By Question' box on the FAQ Management page."""
    return faq_service.search_faqs(db, keyword)


@router.post("/faqs")
def create_faq(
    request: CreateFAQRequest,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """'Add New FAQ' -> Question / Answer / Publish."""
    return faq_service.create_faq(db, request, created_by=None)


@router.get("/faqs/{faq_id}")
def get_faq(
    faq_id: str,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """View a single FAQ's Question/Answer detail."""
    return faq_service.get_faq(db, faq_id)


@router.put("/faqs/{faq_id}")
def update_faq(
    faq_id: str,
    request: UpdateFAQRequest,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Edit an existing FAQ."""
    return faq_service.update_faq(db, faq_id, request)


@router.delete("/faqs/{faq_id}")
def delete_faq(
    faq_id: str,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Delete an FAQ."""
    return faq_service.delete_faq(db, faq_id)


# -- Announcements (Admin - Help & Support) ---------------------------------
# Admin publishes announcements (e.g. scheduled maintenance); Active ones are
# surfaced to travelers.

@router.get("/announcements")
def list_announcements(
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """List all announcements."""
    return announcement_service.list_announcements(db)


@router.post("/announcements")
def create_announcement(
    request: CreateAnnouncementRequest,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """'Publish' a new announcement -> Title / Message / Status."""
    return announcement_service.create_announcement(db, request, created_by=None)


@router.put("/announcements/{announcement_id}")
def update_announcement(
    announcement_id: str,
    request: UpdateAnnouncementRequest,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Edit an announcement (title / message / status)."""
    return announcement_service.update_announcement(db, announcement_id, request)


@router.delete("/announcements/{announcement_id}")
def delete_announcement(
    announcement_id: str,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Delete an announcement."""
    return announcement_service.delete_announcement(db, announcement_id)
