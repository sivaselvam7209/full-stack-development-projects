# app/api/traveler_support.py
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.dependencies import get_current_user
from app.schemas.traveler_support import (
    CreateTravelerTicketRequest,
    TravelerTicketDetailResponse,
)
from app.services import traveler_support_service as service
from app.services import faq_service
from app.services import announcement_service
from app.models.user import User
from pydantic import BaseModel as _BM


class _ChatTurn(_BM):
    role: str = "user"   # "user" | "assistant"
    text: str = ""


class AgentMessageRequest(_BM):
    message: str
    booking_reference: str = ""
    history: list[_ChatTurn] = []


class AskFaqRequest(_BM):
    question: str = ""


class FAQFeedbackRequest(_BM):
    vote: str  # "yes" or "no"


# Registered in main.py with prefix="/traveler" → endpoints live under /traveler/support/...
router = APIRouter(prefix="/support", tags=["Traveler - Help & Support"])


def require_traveler(current_user: User = Depends(get_current_user)):
    if current_user.role not in ["traveler", "user"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Traveler role required.",
        )
    return current_user


@router.get("/dashboard")
def get_traveler_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Traveler's support dashboard with ticket statistics."""
    return service.get_traveler_dashboard(db, current_user.id)


# -- FAQ Issues (AI Help & Support widget) ----------------------------------
# Read-only, traveler-facing. Only FAQs the admin has published (status =
# "Active") are ever returned here -- drafts/inactive FAQs stay admin-only.

@router.get("/faqs")
def list_traveler_faqs(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Published FAQs for the 'FAQ Issues' quick-tap list shown when the
    traveler opens AI Help & Support."""
    return faq_service.list_active_faqs(db)


@router.get("/faqs/{faq_id}")
def get_traveler_faq_answer(
    faq_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Tapping a question in the widget calls this to reveal its answer."""
    return faq_service.get_active_faq(db, faq_id)


@router.post("/faqs/ask")
def ask_faq(
    body: AskFaqRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Traveler types their own question. If it matches an FAQ, we answer it.
    If not, we raise an admin alert (notification only, no redirect) so the team
    can add it as a new FAQ."""
    result = faq_service.ask_faq(db, body.question)
    if not result.get("matched"):
        try:
            from app.services.notification_service import notify_faq_question
            notify_faq_question(db, body.question, current_user.full_name)
        except Exception:
            pass
    return result


@router.post("/faqs/{faq_id}/feedback")
def submit_faq_feedback(
    faq_id: str,
    body: FAQFeedbackRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Traveler clicks Yes/No on 'Was this helpful?'."""
    from app.repositories.faq_repository import increment_faq_vote
    if body.vote not in ["yes", "no"]:
        raise HTTPException(status_code=400, detail="Vote must be 'yes' or 'no'")
    faq = increment_faq_vote(db, faq_id, body.vote)
    if not faq:
        raise HTTPException(status_code=404, detail=f"FAQ {faq_id} not found")
    return {"message": "Feedback recorded successfully"}


@router.get("/announcements")
def list_traveler_announcements(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Published (Active) announcements shown to travelers."""
    return announcement_service.list_active_announcements(db)


@router.post("/agent")
async def agent_assist(
    body: AgentMessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Agentic assistant: inspects real booking/refund/payment data and business
    rules, answers directly when possible, and only creates a ticket when a real
    problem is confirmed."""
    history = [{"role": t.role, "text": t.text} for t in (body.history or [])]
    result = await service.agent_handle_message(
        db, current_user, body.message, body.booking_reference or None, history
    )
    # The agent's replies are hardcoded English templates, not per-language —
    # translate the final text here rather than touching every branch.
    if current_user.preferred_language == "ar" and result.get("reply"):
        from app.utils.arabic_translator import translate_to_arabic
        result["reply"] = translate_to_arabic(result["reply"])
    return result


@router.post("/tickets")
def create_traveler_ticket(
    request: CreateTravelerTicketRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Create a new support ticket from the AI chat."""
    return service.create_traveler_ticket(db, current_user, request)


@router.get("/tickets")
def list_traveler_tickets(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """List all tickets for the traveler."""
    dashboard = service.get_traveler_dashboard(db, current_user.id)
    return dashboard.recent_tickets


@router.get("/tickets/{ticket_id}")
def get_traveler_ticket_detail(
    ticket_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
) -> TravelerTicketDetailResponse:
    """Detailed information about a specific ticket (with chat messages)."""
    return service.get_traveler_ticket_detail(db, ticket_id, current_user.id)


@router.post("/tickets/{ticket_id}/chat")
async def add_chat_message(
    ticket_id: str,
    message: str = Query(..., description="The traveler's message"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_traveler),
):
    """Add a chat message to the ticket and get AI review + agent responses."""
    result = await service.add_chat_message_to_ticket(db, current_user, ticket_id, message)
    if current_user.preferred_language == "ar":
        from app.utils.arabic_translator import translate_to_arabic
        for field in ("ai_response", "agent_response"):
            if result.get(field):
                result[field] = translate_to_arabic(result[field])
    return result
