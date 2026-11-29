# app/services/partner_support_service.py
import re

from sqlalchemy.orm import Session
from app.repositories import partner_support_repository as repo
from app.schemas.partner_support import (
    EscalateTicketRequest,
    PendingTicketRequest,
    ResolveTicketRequest,
    SupportDashboardResponse,
    TicketSummaryResponse,
    TicketDetailResponse,
    ResolveTicketResponse,
)
from app.models.support_ticket import SupportTicket
from fastapi import HTTPException


def get_support_dashboard(db: Session, partner_id: int) -> SupportDashboardResponse:
    """Dashboard: counts + recent 10 tickets for this partner."""
    counts  = repo.get_dashboard_counts(db, partner_id)
    tickets = repo.get_partner_tickets(db, partner_id)[:10]

    recent = [
        TicketSummaryResponse(
            ticket_id  = t.ticket_id,
            user_name  = get_traveler_name(t),
            category   = t.category,
            issue      = t.issue,
            status     = t.status,
            created_at = t.created_at,
        ) for t in tickets
    ]

    return SupportDashboardResponse(
        open_tickets      = counts["open_tickets"],
        resolved_tickets  = counts["resolved_tickets"],
        pending_tickets   = counts["pending_tickets"],
        escalated_tickets = counts["escalated_tickets"],
        recent_tickets    = recent,
    )


def get_ticket_detail(db: Session, ticket_id: str, partner_id: int) -> TicketDetailResponse:
    """View single ticket detail — only if it belongs to this partner."""
    ticket = repo.get_partner_ticket_by_id(db, ticket_id, partner_id)
    if not ticket:
        raise HTTPException(status_code=404, detail=f"Ticket {ticket_id} not found or not associated with your account")

    return TicketDetailResponse(
        ticket_id        = ticket.ticket_id,
        user_name        = get_traveler_name(ticket),
        category         = ticket.category,
        issue            = ticket.issue,
        status           = ticket.status,
        resolution_notes = ticket.resolution_notes,
        resolution_type  = ticket.resolution_type,
        resolved_by_name = ticket.resolver.full_name if ticket.resolver else None,
        resolved_at      = ticket.resolved_at,
        notify_email     = ticket.notify_email,
        notify_app       = ticket.notify_app,
        created_at       = ticket.created_at,
    )


def escalate_ticket(db: Session, request: EscalateTicketRequest, escalated_by: int):
    """Escalate a ticket — verify it belongs to this partner first."""
    ticket = repo.get_partner_ticket_by_id(db, request.ticket_id, escalated_by)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found or not associated with your account")
    if ticket.status == "resolved":
        raise HTTPException(status_code=400, detail="Cannot escalate a resolved ticket")

    updated = repo.escalate_ticket(db, request.ticket_id, escalated_by)
    return {
        "message":      f"Ticket {updated.ticket_id} escalated successfully",
        "ticket_id":    updated.ticket_id,
        "status":       updated.status,
        "escalated_at": updated.escalated_at.strftime("%d-%b-%Y %I:%M %p"),
    }


def resolve_ticket(db: Session, request: ResolveTicketRequest, resolved_by: int):
    """Resolve ticket — verify it belongs to this partner first."""
    ticket = repo.get_partner_ticket_by_id(db, request.ticket_id, resolved_by)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found or not associated with your account")
    if ticket.status == "resolved":
        raise HTTPException(status_code=400, detail="Ticket already resolved")

    updated = repo.resolve_ticket(
        db               = db,
        ticket_id        = request.ticket_id,
        resolved_by      = resolved_by,
        resolution_notes = request.resolution_notes,
        resolution_type  = request.resolution_type,
        notify_email     = request.notify_email,
        notify_app       = request.notify_app,
    )

    notification_status = "Not sent"
    if request.notify_email or request.notify_app:
        notification_status = "Sent to user"

    # Push notification rule 5 — only when the partner explicitly asked for an
    # app notification (notify_app), matching this field's existing meaning.
    if request.notify_app:
        try:
            from app.services.push_service import notify_support_ticket_resolved
            notify_support_ticket_resolved(db, updated)
        except Exception:
            import logging
            logging.getLogger(__name__).exception("Push notification failed (support_ticket_resolved)")

    return ResolveTicketResponse(
        ticket_id         = updated.ticket_id,
        status            = updated.status,
        resolved_by       = updated.resolver.full_name if updated.resolver else "Partner User",
        resolved_at       = updated.resolved_at.strftime("%d-%b-%Y %I:%M %p"),
        notification_sent = notification_status,
    )


def search_support_tickets(db: Session, partner_id: int, keyword: str):
    """Search tickets for this partner."""
    tickets = repo.search_partner_tickets(db, partner_id, keyword)
    return [
        TicketSummaryResponse(
            ticket_id  = t.ticket_id,
            user_name  = get_traveler_name(t),
            category   = t.category,
            issue      = t.issue,
            status     = t.status,
            created_at = t.created_at,
        ) for t in tickets
    ]


# ── Admin (all-tickets) service functions ───────────────────────────────────
def get_admin_support_dashboard(db: Session) -> SupportDashboardResponse:
    """Admin dashboard: counts + recent 10 tickets across ALL partners."""
    counts  = repo.get_dashboard_counts_all(db)
    tickets = repo.get_all_tickets(db)[:10]
    recent = [
        TicketSummaryResponse(
            ticket_id  = t.ticket_id,
            user_name  = get_traveler_name(t),
            category   = t.category,
            issue      = t.issue,
            status     = t.status,
            created_at = t.created_at,
        ) for t in tickets
    ]
    return SupportDashboardResponse(
        open_tickets      = counts["open_tickets"],
        resolved_tickets  = counts["resolved_tickets"],
        pending_tickets   = counts["pending_tickets"],
        escalated_tickets = counts["escalated_tickets"],
        recent_tickets    = recent,
    )


def get_admin_ticket_detail(db: Session, ticket_id: str) -> TicketDetailResponse:
    """Admin: view any ticket detail."""
    ticket = repo.get_ticket_by_id_any(db, ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail=f"Ticket {ticket_id} not found")
    return TicketDetailResponse(
        ticket_id        = ticket.ticket_id,
        user_name        = get_traveler_name(ticket),
        category         = ticket.category,
        issue            = ticket.issue,
        status           = ticket.status,
        resolution_notes = ticket.resolution_notes,
        resolution_type  = ticket.resolution_type,
        resolved_by_name = ticket.resolver.full_name if ticket.resolver else None,
        resolved_at      = ticket.resolved_at,
        notify_email     = ticket.notify_email,
        notify_app       = ticket.notify_app,
        created_at       = ticket.created_at,
    )


def escalate_ticket_admin(db: Session, request: EscalateTicketRequest):
    """Admin: escalate any ticket. escalated_by stays NULL (admins aren't in the
    users table that the FK points to)."""
    ticket = repo.get_ticket_by_id_any(db, request.ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.status == "resolved":
        raise HTTPException(status_code=400, detail="Cannot escalate a resolved ticket")
    updated = repo.escalate_ticket(db, request.ticket_id, None)
    return {
        "message":      f"Ticket {updated.ticket_id} escalated successfully",
        "ticket_id":    updated.ticket_id,
        "status":       updated.status,
        "escalated_at": updated.escalated_at.strftime("%d-%b-%Y %I:%M %p"),
    }


def mark_ticket_pending_admin(db: Session, request: PendingTicketRequest):
    """Admin: the ticket is being worked on / waiting on something (a partner
    reply, a payment check…). It stays open for action — Resolve and Escalate
    still work from here. An optional note goes to the traveler's ticket chat."""
    ticket = repo.get_ticket_by_id_any(db, request.ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.status == "resolved":
        raise HTTPException(status_code=400, detail="A resolved ticket can't be marked as pending")
    if ticket.status == "pending":
        raise HTTPException(status_code=400, detail="Ticket is already pending")
    updated = repo.mark_ticket_pending(db, request.ticket_id)
    note = (request.note or "").strip()
    if note:
        from app.repositories.traveler_support_repository import add_ticket_message
        add_ticket_message(db, updated.ticket_id, note, sender_type="agent")
    return {
        "message":    f"Ticket {updated.ticket_id} marked as pending",
        "ticket_id":  updated.ticket_id,
        "status":     updated.status,
        "updated_at": updated.updated_at.strftime("%d-%b-%Y %I:%M %p"),
    }


def _ticket_recipient(ticket) -> tuple:
    """(email, name) to notify for a ticket — prefer denormalized fields."""
    email = ticket.customer_email or (ticket.traveler.email if ticket.traveler else None)
    name  = ticket.customer_name or (ticket.traveler.full_name if ticket.traveler else "Traveler")
    return email, name


def _send_ticket_email(db: Session, ticket, outcome: str, notes: str, resolution_type: str = None) -> bool:
    """Email the traveler when a ticket is resolved/rejected. outcome: 'resolved'|'rejected'.
    Best-effort — a mail failure must not break the resolve action."""
    to_email, name = _ticket_recipient(ticket)
    if not to_email:
        return False
    from app.services.email_service import EmailService
    if outcome == "rejected":
        heading, intro, accent = "Update on your support ticket", "we've reviewed your request and it could not be actioned", "#DC2626"
        subject = f"Update on your iCruise support ticket {ticket.ticket_id}"
    else:
        heading, intro, accent = "Your support ticket is resolved", "good news — your support ticket has been resolved", "#059669"
        subject = f"Your iCruise support ticket {ticket.ticket_id} has been resolved"
    rtype_row = f"<tr><td style='padding:6px 0;color:#64748B;'>Resolution</td><td style='padding:6px 0;font-weight:600;color:#0B1E3F;'>{resolution_type}</td></tr>" if resolution_type else ""
    body = f"""<!DOCTYPE html><html><body style="margin:0;background:#F1F5F9;font-family:'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F1F5F9;padding:32px 0;"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.08);">
  <tr><td style="background:#0B1E3F;padding:22px 32px;"><span style="font-size:22px;font-weight:800;color:#fff;letter-spacing:.08em;">iCruise</span> <span style="color:#C9A84C;font-size:11px;letter-spacing:.15em;">SUPPORT</span></td></tr>
  <tr><td style="padding:28px 32px;">
    <p style="margin:0 0 6px;font-size:20px;font-weight:800;color:{accent};">{heading}</p>
    <p style="margin:0 0 18px;font-size:14px;color:#475569;line-height:1.6;">Hi {name}, {intro}.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:8px 16px;font-size:13px;">
      <tr><td style="padding:6px 0;color:#64748B;">Ticket</td><td style="padding:6px 0;font-weight:600;color:#0B1E3F;">{ticket.ticket_id}</td></tr>
      <tr><td style="padding:6px 0;color:#64748B;">Category</td><td style="padding:6px 0;font-weight:600;color:#0B1E3F;">{ticket.category or '-'}</td></tr>
      {rtype_row}
    </table>
    <p style="margin:18px 0 6px;font-size:13px;font-weight:700;color:#0B1E3F;">Details from our team</p>
    <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:12px 16px;font-size:13px;color:#334155;line-height:1.6;">{notes or 'Your issue has been addressed.'}</div>
    <p style="margin:20px 0 0;font-size:12px;color:#94A3B8;">If you still need help, just reply from your dashboard's Help &amp; Support chat.</p>
  </td></tr>
  <tr><td style="background:#F8FAFC;border-top:1px solid #E2E8F0;padding:14px 32px;text-align:center;"><span style="font-size:11px;color:#CBD5E1;">&copy; 2025 iCruise. All rights reserved.</span></td></tr>
</table></td></tr></table></body></html>"""
    try:
        return EmailService(db)._send_email(to_email=to_email, subject=subject, body=body)
    except Exception:
        return False


# A resolution note (it goes into the traveler's email): letters, numbers,
# spaces and , . & " ' - only, real words — the same rules as the admin form
# (AdminHelpSupport.jsx resolutionNoteProblem)
RESOLUTION_NOTES_MIN = 10
RESOLUTION_NOTES_MAX = 1000
_NOTE_ALLOWED = re.compile(r"""^[A-Za-z0-9\s,.&"'-]+$""")
_ALPHABET = "abcdefghijklmnopqrstuvwxyz"
_KEYBOARD_RUNS = ("qwer", "wertyu", "rtyuio", "uiop", "asdf", "sdfgh", "dfghj", "fghjk", "hjkl", "zxcv", "xcvbn", "cvbnm")
_REAL_RUN_WORDS = {"fed"}


def _alphabet_run(word: str) -> bool:
    return word in _ALPHABET or word in _ALPHABET[::-1]


def _typing_run(word: str) -> bool:
    if len(word) >= 3 and word not in _REAL_RUN_WORDS and _alphabet_run(word):
        return True
    if any(_alphabet_run(word[i:i + 4]) for i in range(len(word) - 3)):
        return True
    return any(run in word or run[::-1] in word for run in _KEYBOARD_RUNS)


def resolution_note_problem(raw: str):
    """Why a resolution note can't be sent to the traveler, or None."""
    notes = (raw or "").strip()
    if not notes:
        return "Please add a short note on how this was resolved — it's included in the email to the traveler."
    if not _NOTE_ALLOWED.match(notes):
        marks = " ".join(dict.fromkeys(re.sub(r"""[A-Za-z0-9\s,.&"'-]""", "", notes)))[:15]
        return f"Please leave out {marks} — the note can use letters, numbers, spaces and , . & \" ' -"
    if not re.search(r"[A-Za-z]", notes):
        return "Please describe what was done in words — numbers and marks alone aren't enough."
    if re.search(r"([A-Za-z])\1\1", notes, re.I):
        return "Please avoid repeating the same letter three times in a row (like \"aaa\")."
    if re.search(r"""([,&"'-])\1\1""", notes) or re.search(r"\.{4,}", notes):
        return "Please avoid repeating the same mark over and over."
    if re.search(r"\b([A-Za-z]+)(\s+\1\b){2,}", notes, re.I):
        return "Please avoid repeating the same word again and again."
    for word in re.findall(r"[a-z]+", notes.lower()):
        if re.search(r"([a-z]{2,})\1\1", word):
            return f"\"{word}\" repeats the same letters — please write the note in real words."
        if _typing_run(word):
            return f"\"{word}\" looks like a typing sequence — please write the note in real words."
        if len(word) >= 5 and not re.search(r"[aeiouy]", word):
            return f"\"{word}\" doesn't look like a real word — please check the spelling."
    if len(notes) < RESOLUTION_NOTES_MIN:
        return (f"Could you add a little more detail? At least {RESOLUTION_NOTES_MIN} characters helps "
                "the traveler understand what was done.")
    if len(notes) > RESOLUTION_NOTES_MAX:
        return f"That's a little long — please keep the note within {RESOLUTION_NOTES_MAX:,} characters."
    return None


def resolve_ticket_admin(db: Session, request: ResolveTicketRequest):
    """Admin: resolve any ticket. resolved_by stays NULL (see above). The
    traveler is always emailed the resolution (no notify options, no app
    push); the reply says whether the mail went out and to whom."""
    ticket = repo.get_ticket_by_id_any(db, request.ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.status == "resolved":
        raise HTTPException(status_code=400, detail="Ticket already resolved")
    problem = resolution_note_problem(request.resolution_notes)
    if problem:
        raise HTTPException(status_code=400, detail=problem)
    if not (request.resolution_type or "").strip():
        raise HTTPException(status_code=400, detail="Please choose the type of resolution.")
    updated = repo.resolve_ticket(
        db               = db,
        ticket_id        = request.ticket_id,
        resolved_by      = None,
        resolution_notes = request.resolution_notes,
        resolution_type  = request.resolution_type,
        notify_email     = True,
        notify_app       = False,
    )
    # A "rejected" outcome is expressed via the resolution type; otherwise it's resolved.
    outcome = "rejected" if (request.resolution_type or "").strip().lower().startswith("reject") else "resolved"
    email_sent = _send_ticket_email(db, updated, outcome, request.resolution_notes, request.resolution_type)
    _, traveler_name = _ticket_recipient(updated)

    return ResolveTicketResponse(
        ticket_id         = updated.ticket_id,
        status            = updated.status,
        resolved_by       = "Admin",
        resolved_at       = updated.resolved_at.strftime("%d-%b-%Y %I:%M %p"),
        notification_sent = f"Email sent to {traveler_name}" if email_sent else f"Email to {traveler_name} couldn't be sent",
        email_sent        = email_sent,
        traveler_name     = traveler_name,
    )


def search_admin_tickets(db: Session, keyword: str):
    """Admin: search across all tickets."""
    tickets = repo.search_all_tickets(db, keyword)
    return [
        TicketSummaryResponse(
            ticket_id  = t.ticket_id,
            user_name  = get_traveler_name(t),
            category   = t.category,
            issue      = t.issue,
            status     = t.status,
            created_at = t.created_at,
        ) for t in tickets
    ]


def get_traveler_name(ticket: SupportTicket) -> str:
    """Get traveler's name from ticket."""
    if ticket.customer_name:
        return ticket.customer_name
    if ticket.traveler_id and ticket.traveler:
        return ticket.traveler.full_name
    return "Unknown"
