# app/services/traveler_support_service.py
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from app.repositories import traveler_support_repository as repo
from app.schemas.traveler_support import (
    CreateTravelerTicketRequest,
    TravelerTicketResponse,
    TravelerTicketDetailResponse,
    TravelerDashboardResponse,
)
from app.models.user import User
from app.models.booking import Booking
from app.models.cruise import Cruise
from app.models.refund import Refund
from fastapi import HTTPException
from app.api.seshat_api import _call_groq
import re
from datetime import datetime, timezone

# Business rule: a pending refund only becomes a ticket once it's older than this.
REFUND_SLA_DAYS = 4

# ── iCruise support knowledge base (used to ANSWER informational questions) ──
ICRUISE_KB = """
REFUND POLICY: Once a refund is requested and approved, it is processed within 4 business days and
reflects back to your original payment method (your bank/card may add a little extra time). Refund
eligibility and any cancellation fee depend on how far before departure you cancel, per the fare rules.

CANCELLATION: You can cancel from your booking in the dashboard. Cancelling closer to departure may
incur a cancellation fee; earlier cancellations are usually fully refundable.

BOOKING: Browse cruises, pick a cabin, enter traveler details and pay. A confirmed booking shows status
"Confirmed" with a booking reference like BK-2026-123456. Pending means payment/confirmation is still in
progress.

PAYMENTS: We accept card (Stripe) and wallet. If money was deducted but the booking didn't confirm, the
amount is auto-reconciled or refunded; if it doesn't resolve, we raise a ticket with the transaction id.

OTP/SECURITY: Changing your email or other sensitive account changes always require a one-time password
(OTP) for security — this is mandatory and cannot be skipped.
"""


def create_traveler_ticket(db: Session, traveler: User, request: CreateTravelerTicketRequest):
    """Traveler raises a new support ticket via AI chat."""
    partner_id = get_partner_for_traveler_and_booking(db, traveler, request.booking_reference)

    partner = db.query(User).filter(User.id == partner_id, User.role == "partner").first()
    if not partner:
        raise HTTPException(
            status_code=400,
            detail="The cruise owner partner not found or inactive. Please contact support.",
        )

    # Admin/partner ticket views must only ever show English — the traveler
    # may have raised this in Arabic or English, but it's normalized to
    # English at storage time (same policy as booking special_requests).
    from app.utils.arabic_translator import translate_to_english
    issue_en = translate_to_english(request.issue) if request.issue else request.issue

    ticket = repo.create_traveler_ticket(
        db                = db,
        traveler_id       = traveler.id,
        partner_id        = partner_id,
        category          = request.category,
        issue             = issue_en,
        customer_name     = traveler.full_name,
        customer_email    = traveler.email,
        booking_reference = request.booking_reference,
    )

    # Save the initial issue as the first message
    repo.add_ticket_message(db, ticket.ticket_id, issue_en, sender_type="user")

    try:
        from app.services.notification_service import notify_support_ticket
        notify_support_ticket(db, ticket.ticket_id, traveler.full_name, request.category, partner_id)
    except Exception:
        pass

    return {
        "message": "Support ticket created successfully",
        "ticket_id": ticket.ticket_id,
        "category": ticket.category,
        "status": ticket.status,
        "created_at": ticket.created_at,
        "assigned_to": partner.full_name,
    }


def get_traveler_dashboard(db: Session, traveler_id: int) -> TravelerDashboardResponse:
    """Get traveler's support dashboard."""
    counts = repo.get_traveler_dashboard_counts(db, traveler_id)
    tickets = repo.get_traveler_tickets(db, traveler_id)[:10]

    recent = [
        TravelerTicketResponse(
            ticket_id=t.ticket_id,
            category=t.category,
            issue=t.issue[:100] + "..." if len(t.issue) > 100 else t.issue,
            status=t.status,
            created_at=t.created_at,
        ) for t in tickets
    ]

    return TravelerDashboardResponse(
        open_tickets=counts["open_tickets"],
        resolved_tickets=counts["resolved_tickets"],
        pending_tickets=counts["pending_tickets"],
        recent_tickets=recent,
    )


def get_traveler_ticket_detail(db: Session, ticket_id: str, traveler_id: int) -> TravelerTicketDetailResponse:
    """Get detailed ticket information for traveler."""
    ticket = repo.get_traveler_ticket_by_id(db, ticket_id, traveler_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    messages = repo.get_ticket_messages(db, ticket_id)
    msg_responses = [
        {
            "id": m.id,
            "text": m.text,
            "sender_type": m.sender_type,
            "created_at": m.created_at,
        }
        for m in messages
    ]

    return TravelerTicketDetailResponse(
        ticket_id=ticket.ticket_id,
        category=ticket.category,
        issue=ticket.issue,
        status=ticket.status,
        resolution_notes=ticket.resolution_notes,
        resolution_type=ticket.resolution_type,
        resolved_at=ticket.resolved_at,
        created_at=ticket.created_at,
        messages=msg_responses,
    )


def get_partner_for_traveler_and_booking(db: Session, traveler, booking_reference: str = None) -> int:
    """
    Find the partner responsible for this traveler's specific booking/cruise.
    Priority: specific booking → most recent booking → any active partner → any partner.
    Bookings are matched by user_id OR traveler_email (direct/guest bookings link by email).
    """
    if booking_reference:
        booking = db.query(Booking).filter(
            Booking.booking_reference == booking_reference.upper().strip(),
            _booking_owner_filter(traveler),
        ).first()
        if booking and booking.cruise_id:
            cruise = db.query(Cruise).filter(Cruise.id == booking.cruise_id).first()
            if cruise and cruise.partner_id:
                partner = db.query(User).filter(
                    User.id == cruise.partner_id,
                    User.role == "partner",
                    User.is_active == True,  # noqa: E712
                ).first()
                if partner:
                    return partner.id

    booking = db.query(Booking).filter(
        _booking_owner_filter(traveler),
    ).order_by(Booking.created_at.desc()).first()
    if booking and booking.cruise_id:
        cruise = db.query(Cruise).filter(Cruise.id == booking.cruise_id).first()
        if cruise and cruise.partner_id:
            partner = db.query(User).filter(
                User.id == cruise.partner_id,
                User.role == "partner",
                User.is_active == True,  # noqa: E712
            ).first()
            if partner:
                return partner.id

    partner = db.query(User).filter(
        User.role == "partner",
        User.is_active == True,  # noqa: E712
    ).first()
    if partner:
        return partner.id

    any_partner = db.query(User).filter(User.role == "partner").first()
    if any_partner:
        return any_partner.id

    raise HTTPException(
        status_code=400,
        detail="No partner available to handle your request. Please contact support.",
    )


async def add_chat_message_to_ticket(db: Session, traveler: User, ticket_id: str, message: str):
    ticket = repo.get_traveler_ticket_by_id(db, ticket_id, traveler.id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    # Save the user's message
    repo.add_ticket_message(db, ticket_id, message, sender_type="user")

    # Generate AI Review
    review_prompt = f"""You are an AI Support Assistant reviewing a ticket.
The user just sent this message: "{message}"

Give a short 1-sentence status update to the user acknowledging the issue and stating it is under review. For example: 'I'm Checking your payment Status....'"""

    ai_response = await _call_groq([{"role": "user", "content": review_prompt}], max_tokens=100)
    if not ai_response:
        ai_response = "We have received your message and an agent will review it shortly."
    repo.add_ticket_message(db, ticket_id, ai_response, sender_type="ai_review")

    # E-ticket tickets: actually resend the e-ticket to the traveler's registered
    # email so the "we've sent it" reply is truthful (mirrors the on-screen ticket).
    is_eticket = (ticket.category or "").strip().lower() in ("e-ticket", "eticket", "e ticket") \
        or bool(re.search(r"\be[\s\-]?ticket\b", (message or "").lower()))
    if is_eticket and ticket.customer_booking_id:
        emailed = False
        try:
            from app.services.email_service import EmailService
            emailed = EmailService(db).send_eticket_email(
                ticket.customer_email, ticket.customer_booking_id
            )
        except Exception:
            emailed = False
        agent_response = (
            f"I've located your booking {ticket.customer_booking_id} and resent your e-ticket to your "
            f"registered email address — please check your inbox (and spam) for the new email with your "
            f"ticket details."
            if emailed else
            "I've logged your e-ticket request. Our team will email your e-ticket to your registered "
            "address shortly."
        )
        repo.add_ticket_message(db, ticket_id, agent_response, sender_type="agent")
        return {
            "message": "Message sent and AI review added",
            "ticket_id": ticket_id,
            "ai_response": ai_response,
            "agent_response": agent_response,
        }

    # Simulated Support Agent response
    agent_prompt = f"""You are a human Support Agent resolving a ticket.
The user's issue is: "{message}"

Provide a friendly, helpful, and definitive resolution to their problem. Keep it to 1-2 short sentences. For example: 'We've verified your payment. Your booking will be confirmed within 15 minutes. Thank you!!!'"""

    agent_response = await _call_groq([{"role": "user", "content": agent_prompt}], max_tokens=150)
    if not agent_response:
        agent_response = "Your issue has been resolved. Please check your email for more details."
    repo.add_ticket_message(db, ticket_id, agent_response, sender_type="agent")

    return {
        "message": "Message sent and AI review added",
        "ticket_id": ticket_id,
        "ai_response": ai_response,
        "agent_response": agent_response,
    }


# ════════════════════════════════════════════════════════════════════════════
# AGENTIC SUPPORT ASSISTANT
# The assistant inspects real data (booking / refund / payment) and applies the
# business rules BEFORE deciding whether a ticket is warranted. It only creates a
# ticket when a genuine problem is confirmed; otherwise it just answers.
# ════════════════════════════════════════════════════════════════════════════

def _aware(dt):
    """Normalize a possibly-naive datetime to timezone-aware UTC for safe math."""
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _parse_date_maybe(value):
    """Best-effort parse of a booking's departure date (stored as a free string)."""
    if value is None:
        return None
    if hasattr(value, "year") and not isinstance(value, str):  # already a date/datetime
        return value.date() if hasattr(value, "date") else value
    s = str(value).strip()
    from datetime import datetime as _dt
    formats = ("%Y-%m-%d", "%d %B %Y", "%d %b %Y", "%B %d, %Y", "%b %d, %Y",
               "%m/%d/%Y", "%d/%m/%Y", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S")
    for cand in (s, s[:10], s[:19]):  # full, ISO date part, ISO datetime part
        for fmt in formats:
            try:
                return _dt.strptime(cand, fmt).date()
            except Exception:
                continue
    return None


def _refund_eligibility(booking, now):
    """Given a booking, describe whether the traveler can still request a refund
    based on the departure date (before departure = eligible to cancel)."""
    dep = _parse_date_maybe(booking.departure_date) or _parse_date_maybe(booking.return_date)
    today = now.date()
    if not dep:
        return ("Departure date is flexible / not set — do NOT assume it has passed; eligibility follows the "
                "cancellation policy and the traveler can request a refund."), None
    days = (dep - today).days
    if days > 0:
        return (f"Departure is on {dep.isoformat()} ({days} day(s) away) — the traveler CAN still request a "
                f"refund by cancelling before departure; a cancellation fee may apply depending on how close "
                f"to departure they cancel."), days
    return (f"Departure was on {dep.isoformat()} (already passed) — a refund is generally NOT available now.",
            days)


def _extract_booking_ref(message: str, booking_reference: str = None):
    """Pull a booking code from the message (canonical BK-YYYY-NNNNNN, else any
    token that has BOTH letters and digits so plain words aren't mistaken for a
    reference). Falls back to an explicitly supplied reference."""
    if message:
        m = re.search(r"\bBK-\d{4}-[A-Za-z0-9]{4,}\b", message, re.IGNORECASE)
        if m:
            return m.group(0).upper()
        for tok in re.findall(r"\b[A-Za-z0-9\-]{6,}\b", message):
            if re.search(r"[A-Za-z]", tok) and re.search(r"\d", tok):
                return tok.upper()
    if booking_reference and booking_reference.strip():
        return booking_reference.strip().upper()
    return None


def _booking_owner_filter(traveler):
    """A booking belongs to the traveler if linked by user_id OR by traveler_email
    (direct/guest bookings link by email, not user_id) — same rule the dashboard uses."""
    email = (getattr(traveler, "email", "") or "").lower().strip()
    return or_(
        Booking.user_id == traveler.id,
        func.lower(Booking.traveler_email) == email,
    )


def _get_booking(db: Session, traveler, ref: str):
    if not ref:
        return None
    return (
        db.query(Booking)
        .filter(Booking.booking_reference == ref.upper().strip(), _booking_owner_filter(traveler))
        .first()
    )


def _payment_lookup(db: Session, booking):
    """Inspect the real payment records for a booking and describe what they show.

    Returns (facts, movement) where movement is one of:
      'success' | 'pending' | 'failed' | 'none'.
    Wallet payments are read from the wallet_transactions table; Stripe/card
    payments are read from the booking's payment reference."""
    method = (booking.payment_method or "").lower()

    # Wallet → check the wallet_transactions table (debit recorded with
    # payment_reference == booking_reference by WalletService.pay_booking).
    if method == "wallet":
        try:
            from app.models.wallet import WalletTransaction
            txn = (
                db.query(WalletTransaction)
                .filter(WalletTransaction.payment_reference == booking.booking_reference)
                .order_by(WalletTransaction.created_at.desc())
                .first()
            )
        except Exception:
            txn = None
        if not txn:
            return ("Wallet: no wallet transaction is recorded for this booking.", "none")
        status = str(getattr(txn.status, "value", txn.status) or "").lower()
        ttype = str(getattr(txn.transaction_type, "value", txn.transaction_type) or "")
        movement = "success" if status == "success" else ("pending" if status == "pending" else "failed")
        return (
            f"Wallet: a {ttype} of ${float(txn.amount or 0):.0f} is recorded "
            f"(ref {txn.transaction_reference}, status {status.upper() or 'UNKNOWN'}).",
            movement,
        )

    # Stripe / card → the booking's payment_reference is the Stripe session/txn id.
    if method in ("stripe", "card"):
        if booking.payment_reference:
            return (f"Stripe/card: a payment reference is on file (ref {booking.payment_reference}).", "success")
        return ("Stripe/card: no captured payment reference is on file for this booking.", "none")

    # Unknown method — fall back to the booking's payment reference.
    if booking.payment_reference:
        return (f"Payment reference on file: {booking.payment_reference}.", "success")
    return ("No payment reference is on file for this booking.", "none")


async def _classify_intent(message: str) -> str:
    """Classify into one of a fixed set of labels (Groq first, keyword fallback)."""
    labels = ("info", "my_bookings", "my_tickets", "refund_status", "otp_norm", "payment_failed", "other")
    prompt = (
        "Classify the traveler's cruise support message into EXACTLY ONE label. "
        "Reply with ONLY the label word.\n"
        "- my_tickets: wants to see/track their SUPPORT TICKETS or ticket status "
        "('what tickets are pending', 'my tickets', 'show my support tickets', 'ticket status')\n"
        "- info: a general/informational question about policies or how things work "
        "(e.g. 'what is your refund policy', 'how do I cancel', 'how long do refunds take'). NOT a personal problem.\n"
        "- my_bookings: wants to see their own bookings / trip list / booking details\n"
        "- refund_status: wants to check the status of a refund for THEIR booking "
        "('is my refund done', 'my refund is not processed', 'where is my refund')\n"
        "- otp_norm: upset that changing email/password requires an OTP or verification code\n"
        "- payment_failed: money was deducted but the booking failed or is not confirmed\n"
        "- other: anything else\n\n"
        f'Message: "{message}"\nLabel:'
    )
    label = await _call_groq([{"role": "user", "content": prompt}], max_tokens=8)
    if label:
        label = label.strip().lower().split()[0].strip(".:,").strip()
    if label not in labels:
        m = (message or "").lower()
        is_policyish = ("policy" in m or "how long" in m or "how do" in m or "how to" in m
                        or "what is" in m or "what are" in m or "guideline" in m)
        if "otp" in m or "verification" in m or ("email" in m and ("change" in m or "chnage" in m)):
            label = "otp_norm"
        elif "ticket" in m:  # viewing tickets (creation is handled earlier by _wants_ticket)
            label = "my_tickets"
        elif is_policyish:
            label = "info"
        elif ("my booking" in m or "my bookings" in m or "list" in m or "trips" in m
              or "booking detail" in m):
            label = "my_bookings"
        elif "refund" in m:
            label = "refund_status"
        elif (("deduct" in m or "debited" in m or "charged" in m or "amount" in m)
              and ("fail" in m or "not confirm" in m or "not book" in m or "failed" in m)):
            label = "payment_failed"
        else:
            label = "other"
    return label


def _wants_ticket(message: str) -> bool:
    """True when the traveler explicitly asks to open a support ticket."""
    m = (message or "").lower()
    if re.search(r"\b(create|make|raise|open|register|file|log|generate)\b[^.]*\bticket\b", m):
        return True
    if re.search(r"\bticket\b[^.]*\b(please|now|for this|for me|it)\b", m):
        return True
    return any(p in m for p in ("raise a ticket", "create ticket", "make ticket", "open a ticket", "just make the ticket"))


def _wants_eticket(message: str) -> bool:
    """True when the traveler is asking about their e-ticket / boarding pass
    (missing, not received, resend, download). Requires the explicit 'e-ticket'
    phrasing so it isn't confused with 'support ticket'."""
    m = (message or "").lower()
    if re.search(r"\be[\s\-]?ticket\b", m):   # e-ticket / e ticket / eticket
        return True
    return "boarding pass" in m


def _category_from_text(text: str) -> str:
    m = (text or "").lower()
    if "refund" in m:
        return "Refund Query"
    if any(w in m for w in ("payment", "deduct", "debited", "charged", "amount", "paid", "money")):
        return "Payment Issue"
    if "book" in m:
        return "Booking Issue"
    if any(w in m for w in ("account", "otp", "email", "password", "login")):
        return "Account Issue"
    return "Other"


def _issue_from_history(history, current: str) -> str:
    """Reconstruct the issue description from the traveler's recent messages so a
    'create the ticket' command carries the context they already explained."""
    user_msgs = [
        (h.get("text") or "").strip()
        for h in (history or [])
        if (h.get("role") == "user") and (h.get("text") or "").strip()
    ]
    # Drop the short ticket-command turns; keep the actual descriptions.
    desc = [t for t in user_msgs if not _wants_ticket(t) and len(t) > 3]
    issue = " • ".join(desc[-3:]).strip()
    if not issue:
        issue = current.strip()
    return issue


# ── SeShat AI in the dashboard's "Start AI chat" (app/ai) ────────────────────
# Informational questions are answered from iCruise's own knowledge (RAG, with
# sources) and cruise suggestions come from the AI recommender. Each returns
# None when off / unavailable / not covered, and the agent carries on exactly
# as before.

_ARABIC = re.compile(r"[؀-ۿ]")
_RECOMMEND = re.compile(
    r"\b(recommend\w*|suggest\w*|which cruise|what cruise|best cruise|good cruise|"
    r"cruise for (me|us|my|our|a|an)|plan (a|my|our) (trip|cruise|holiday)|where should (i|we) (go|cruise|sail))\b"
    r"|اقترح|اقتراح|انصح|أنصح|نصيحة|رشح|ترشيح|أفضل رحلة|افضل رحلة|رحلة مناسبة",
    re.IGNORECASE,
)


# Greetings / thanks / "ok" — answered kindly, never turned into a ticket
_SMALL_TALK_WORDS = {
    "hi", "hii", "hiii", "hello", "helo", "hey", "heyy", "hiya", "yo", "sup", "good", "morning", "afternoon",
    "evening", "night", "day", "thanks", "thank", "you", "thx", "ty", "ok", "okay", "k", "cool", "great", "nice",
    "bye", "goodbye", "there", "team", "seshat", "support", "dear", "sir", "madam", "how", "are", "doing", "test",
    "testing", "مرحبا", "مرحبًا", "اهلا", "أهلا", "هلا", "السلام", "عليكم", "سلام", "شكرا", "شكرًا", "تمام", "حسنا",
    "صباح", "مساء", "الخير", "النور", "كيف", "حالك",
}
_THANKS = ("thank", "thx", "شكر")


def _is_small_talk(message: str) -> bool:
    words = re.findall(r"[a-z؀-ۿ']+", (message or "").lower())
    return 0 < len(words) <= 5 and all(word in _SMALL_TALK_WORDS for word in words)


def _small_talk_reply(message: str) -> str:
    thanks = any(t in (message or "").lower() for t in _THANKS)
    if re.search(r"[؀-ۿ]", message or ""):
        if thanks:
            return "على الرحب والسعة! 😊 هل هناك شيء آخر يمكنني مساعدتك به؟"
        return ("مرحبًا! 👋 أنا مساعد دعم آي كروز. يمكنني الإجابة عن أسئلتك حول الحجوزات والدفع والاسترداد "
                "والتذاكر الإلكترونية، ومراجعة حجوزاتك وحالة الاسترداد، واقتراح رحلة مناسبة لك، أو فتح تذكرة "
                "دعم إذا احتجت إلى فريقنا. كيف يمكنني مساعدتك؟")
    if thanks:
        return "You're welcome! 😊 Is there anything else I can help you with?"
    return ("Hi! 👋 I'm your iCruise support assistant. I can answer questions about bookings, payments, "
            "refunds and e-tickets, check your own bookings and refund status, suggest a cruise for you, "
            "or raise a ticket if you need our team. What can I help you with?")


def _chat_language(traveler, message: str) -> str:
    return "ar" if (getattr(traveler, "preferred_language", "") == "ar" or _ARABIC.search(message or "")) else "en"


async def _rag_answer(message: str, history, language: str):
    """A grounded answer from iCruise's knowledge (RAG), or None."""
    try:
        from app.ai.config import rag_enabled
        if not rag_enabled():
            return None
        from app.ai.rag import answer_question
        return await answer_question(message, history or [], language)
    except Exception:
        return None


def _ai_recommend_reply(db: Session, traveler, message: str, language: str):
    """Top cruise picks for the traveler's request (their history counts), or None."""
    try:
        from app.ai import recommender
        if not recommender.enabled():
            return None
        from app.models.cruise import Cruise, CruiseStatusEnum
        from app.services.cruise_schedule import has_bookable_sailing, traveler_dates, upcoming_clause

        pool = [c for c in db.query(Cruise).filter(
            Cruise.Status == CruiseStatusEnum.ACTIVE, Cruise.is_deleted == False, upcoming_clause(),   # noqa: E712
        ).all() if has_bookable_sailing(c)]
        if not pool:
            return None
        prefs = recommender.preferences_from_text(message, pool)
        ranked = recommender.rank(db, pool, prefs, traveler.id)
        if not ranked:
            return None
        ar = language == "ar"
        lines = []
        for scored in ranked[:3]:
            c = scored.cruise
            name = c.cruiseName_ar if ar and c.cruiseName_ar else c.cruiseName
            destination = c.Destination_ar if ar and c.Destination_ar else c.Destination
            route = " → ".join(p for p in (c.starting_point, destination) if p)
            sailing = traveler_dates(c).get("sailing_start_date")
            facts = [route] if route else []
            if scored.nights:
                facts.append(f"{scored.nights} ليالٍ" if ar else f"{scored.nights} night{'s' if scored.nights != 1 else ''}")
            if scored.price:
                facts.append(f"من ${scored.price:,.0f}" if ar else f"from ${scored.price:,.0f}")
            if sailing:
                facts.append(f"الإبحار القادم {sailing}" if ar else f"next sailing {sailing}")
            if scored.fit.get("taste", 0) >= 0.8:
                why = "تشبه رحلات حجزتها أو حفظتها" if ar else "like cruises you've booked or saved"
            elif ar:
                why = None
            else:
                why = recommender.describe(scored, prefs).rstrip(".")
            line = f"🚢 **{name}** — " + " · ".join(facts)
            if why:
                line += "\n   " + ("لماذا" if ar else "Why") + f": {why}"
            lines.append(line)
        if ar:
            return ("إليك أفضل الرحلات المقترحة لك:\n\n" + "\n\n".join(lines)
                    + "\n\nيمكنك حجز أي منها من قائمة الرحلات، أو أخبرني بالمزيد (الميزانية، المواعيد، الأسلوب) لأحسّن الاقتراحات.")
        return ("Here are my top picks for you:\n\n" + "\n\n".join(lines)
                + "\n\nYou can book any of them from the cruise listings — or tell me more (budget, dates, travel style) "
                "and I'll refine the list.")
    except Exception:
        return None


def _result(reply, created=False, ticket_id=None, assigned_to=None, category=None, need_booking=False):
    return {
        "reply": reply,
        "ticket_created": bool(created),
        "ticket_id": ticket_id,
        "assigned_to": assigned_to,
        "category": category,
        "need_booking": need_booking,
    }


def _agent_create_ticket(db, traveler, category, issue, booking_reference, agent_reply):
    """Create a ticket for a confirmed problem and log the conversation."""
    partner_id = get_partner_for_traveler_and_booking(db, traveler, booking_reference)
    partner = db.query(User).filter(User.id == partner_id, User.role == "partner").first()

    # Same English-only policy as create_traveler_ticket() above — the AI
    # chat can capture the issue text in whatever language the traveler used.
    from app.utils.arabic_translator import translate_to_english
    issue_en = translate_to_english(issue) if issue else issue

    ticket = repo.create_traveler_ticket(
        db                = db,
        traveler_id       = traveler.id,
        partner_id        = partner_id,
        category          = category,
        issue             = issue_en,
        customer_name     = traveler.full_name,
        customer_email    = traveler.email,
        booking_reference = booking_reference,
    )
    repo.add_ticket_message(db, ticket.ticket_id, issue_en, sender_type="user")
    repo.add_ticket_message(db, ticket.ticket_id, agent_reply, sender_type="ai_review")
    try:
        from app.services.notification_service import notify_support_ticket
        notify_support_ticket(db, ticket.ticket_id, traveler.full_name, category, partner_id)
    except Exception:
        pass
    return ticket, (partner.full_name if partner else "our support team")


async def agent_handle_message(db: Session, traveler: User, message: str, booking_reference: str = None, history=None):
    """Main entry point for the agentic assistant."""
    # "hi", "thanks", "ok"… — a friendly reply, never a support ticket
    if _is_small_talk(message):
        return _result(_small_talk_reply(message), created=False, category="Other")

    intent = await _classify_intent(message)
    ref = _extract_booking_ref(message, booking_reference)
    booking = _get_booking(db, traveler, ref)
    now = datetime.now(timezone.utc)
    mlow = (message or "").lower()

    # ── E-ticket help → actually resend the e-ticket to the registered email ──
    # Checked before the generic "create a ticket" branch, since these requests
    # usually also say "create the ticket for this".
    if _wants_eticket(message):
        if not booking:
            # Maybe the ref was mentioned earlier in the conversation.
            for h in reversed(history or []):
                cand = _extract_booking_ref(h.get("text") or "")
                booking = _get_booking(db, traveler, cand)
                if booking:
                    break
        if not booking:
            return _result(
                "I can resend your e-ticket by email. Please share your Booking ID "
                "(e.g. TRV-XXXXXXXX or BK-2026-XXXXXX) so I can locate it.",
                need_booking=True,
            )
        emailed = False
        try:
            from app.services.email_service import EmailService
            emailed = EmailService(db).send_eticket_email(traveler.email, booking.booking_reference)
        except Exception:
            emailed = False
        issue = _issue_from_history(history, message) or f"E-ticket assistance for {booking.booking_reference}"
        ticket, assigned = _agent_create_ticket(
            db, traveler, "E-ticket", issue, booking.booking_reference,
            "E-ticket resent to the traveler's registered email." if emailed
            else "Traveler reported a missing e-ticket; email resend attempted.",
        )
        if emailed:
            reply = (
                f"✅ I've located your booking **{booking.booking_reference}** and resent your e-ticket to your "
                f"registered email address — please check your inbox (and spam) for the new email with your ticket "
                f"details. I've also logged ticket **{ticket.ticket_id}** so our team can follow up if needed."
            )
        else:
            reply = (
                f"I've logged ticket **{ticket.ticket_id}** for your e-ticket on booking "
                f"**{booking.booking_reference}**. We couldn't email it automatically just now, but our team will "
                f"send it to your registered email shortly."
            )
        return _result(reply, created=True, ticket_id=ticket.ticket_id, assigned_to=assigned, category="E-ticket")

    # ── Explicit request to open a ticket → create it from the conversation ──
    # Honours the traveler's request even without a booking id (e.g. money
    # deducted but the booking failed and they have no reference).
    if _wants_ticket(message):
        issue = _issue_from_history(history, message)
        category = _category_from_text(issue)
        issue_ref = _extract_booking_ref(issue, booking_reference)
        ticket, assigned = _agent_create_ticket(
            db, traveler, category, issue, issue_ref,
            "Ticket created at the traveler's request — our team will follow up.",
        )
        summary = (issue[:140] + "…") if len(issue) > 140 else issue
        return _result(
            f"✅ Done — I've created ticket **{ticket.ticket_id}** about: \"{summary}\". "
            f"Our support team will review it and follow up shortly. Anything else I can help with?",
            created=True, ticket_id=ticket.ticket_id, assigned_to=assigned, category=category,
        )

    # ── Cruise suggestions → the AI recommender (their history counts) ───────
    language = _chat_language(traveler, message)
    if not booking and _RECOMMEND.search(message or ""):
        picks = _ai_recommend_reply(db, traveler, message, language)
        if picks:
            return _result(picks, created=False, category="Other")

    # When the traveler names a specific booking, keep the answer scoped to THAT
    # booking instead of falling back to a generic policy/list answer.
    if booking:
        if "refund" in mlow:
            intent = "refund_status"
        elif any(w in mlow for w in ("payment", "deduct", "debited", "charged", "paid")):
            intent = "payment_failed"
        elif intent in ("info", "my_bookings", "other"):
            intent = "booking_detail"

    # ── OTP is a platform norm → never a ticket ──────────────────────────────
    if intent == "otp_norm":
        reply = (
            "That's actually working as intended 🙂. For your account security, changing your email "
            "(or any sensitive verification) always requires a one-time password — the OTP is mandatory "
            "and can't be skipped. Please enter the OTP we send to your email to complete the change. "
            "No support ticket is needed for this."
        )
        return _result(reply, created=False, category="Account Issue")

    # ── Details of ONE specific booking the traveler named ───────────────────
    if intent == "booking_detail":
        if not booking:
            if ref:
                return _result(
                    f"I couldn't find a booking **{ref}** on your account. Please double-check the code "
                    f"and send it again.",
                    created=False, category="Other", need_booking=True,
                )
            return _result(
                "Sure — share your **booking reference** and I'll pull up its details.",
                created=False, category="Other", need_booking=True,
            )
        refund = db.query(Refund).filter(Refund.booking_id == booking.id).first()
        departure = booking.departure_date or booking.return_date or (
            str(booking.booking_date) if booking.booking_date else "—"
        )
        lines = [
            f"**Booking {booking.booking_reference}**",
            f"• Cruise: {booking.cruise_name or '—'}",
            f"• Status: **{booking.booking_status}**",
            f"• Departs: {departure}",
            f"• Guests: {booking.number_of_guests or '—'}",
            f"• Cabin: {booking.cabin_type or '—'}",
            f"• Amount: ${booking.total_amount:.0f}" if booking.total_amount else "• Amount: —",
        ]
        if refund:
            lines.append(f"• Refund: **{refund.refund_status}** (${(refund.refund_amount or 0):.0f})")
        else:
            lines.append("• Refund: none requested")
        body = "\n".join(lines) + "\n\nAsk me about its **refund**, **payment**, or anything else on this booking."
        return _result(body, created=False, category="Other")

    # ── Informational / guideline questions → ANSWER, never a ticket ─────────
    if intent == "info":
        # iCruise's own knowledge first (RAG, with sources) — then the usual answer
        grounded = await _rag_answer(message, history, language)
        if grounded:
            return _result(grounded, created=False, category="Other")
        prompt = (
            "You are iCruise's friendly support assistant. Answer the traveler's question using ONLY the "
            "knowledge below. Be concise (2-4 sentences), warm and helpful. Do NOT ask for a booking id and "
            "do NOT create a ticket.\n\n"
            f"KNOWLEDGE:\n{ICRUISE_KB}\n\nTraveler question: \"{message}\"\nAnswer:"
        )
        answer = await _call_groq([{"role": "user", "content": prompt}], max_tokens=220)
        if not answer:
            answer = (
                "Refunds are processed within 4 business days of approval and go back to your original "
                "payment method. Eligibility and any cancellation fee depend on how far before departure you "
                "cancel. Anything specific I can check for you?"
            )
        return _result(answer, created=False, category="Other")

    # ── Show the traveler their own bookings ─────────────────────────────────
    if intent == "my_bookings":
        bookings = (
            db.query(Booking)
            .filter(_booking_owner_filter(traveler))
            .order_by(Booking.created_at.desc())
            .all()
        )
        if not bookings:
            return _result(
                "You don't have any bookings yet. Browse cruises from your dashboard and once you book, your "
                "trips will show up here. 🚢",
                created=False, category="Other",
            )
        lines = []
        for b in bookings[:8]:
            name = f" · {b.cruise_name}" if b.cruise_name else ""
            if b.departure_date:
                date = f" · departs {b.departure_date}"
            elif b.booking_date:
                date = f" · {b.booking_date}"
            else:
                date = ""
            amt = f" · ${b.total_amount:.0f}" if b.total_amount else ""
            lines.append(f"• **{b.booking_reference}**{name} — {b.booking_status}{date}{amt}")
        body = ("Here are your bookings:\n\n" + "\n".join(lines) +
                "\n\nShare a booking reference and tell me what to check (refund, payment, details).")
        return _result(body, created=False, category="Other")

    # ── Show the traveler their own SUPPORT TICKETS ──────────────────────────
    if intent == "my_tickets":
        tickets = repo.get_traveler_tickets(db, traveler.id)
        # Optional status filter from the message. "pending" is treated as any
        # unresolved ticket (open/pending/escalated), matching everyday wording.
        label = None
        if "resolved" in mlow or "closed" in mlow:
            tickets = [t for t in tickets if (t.status or "").lower() == "resolved"]
            label = "resolved"
        elif "escalated" in mlow:
            tickets = [t for t in tickets if (t.status or "").lower() == "escalated"]
            label = "escalated"
        elif "pending" in mlow or "open" in mlow or "unresolved" in mlow:
            tickets = [t for t in tickets if (t.status or "").lower() != "resolved"]
            label = "open / pending"

        if not tickets:
            what = f"{label} " if label else ""
            return _result(
                f"You have no {what}support tickets right now. If something needs help, tell me the issue and "
                f"I'll look into it or raise one for you.",
                created=False, category="Other",
            )
        lines = []
        for t in tickets[:10]:
            d = _aware(t.created_at).strftime("%d %b %Y") if t.created_at else ""
            issue = (t.issue[:55] + "…") if t.issue and len(t.issue) > 55 else (t.issue or "")
            lines.append(f"• **{t.ticket_id}** — {t.category or 'Support'} — **{t.status}** ({d}) — {issue}")
        header = f"Your {label} tickets:" if label else "Your support tickets:"
        return _result(header + "\n\n" + "\n".join(lines), created=False, category="Other")

    # ── Refund status for a specific booking ─────────────────────────────────
    if intent == "refund_status":
        category = "Refund Query"
        if not booking:
            if ref:
                return _result(
                    f"I couldn't find a booking with reference **{ref}** on your account. Please double-check "
                    f"the code (it looks like **BK-2026-123456**) and send it again.",
                    created=False, category=category, need_booking=True,
                )
            return _result(
                "Sure — please share your **booking reference** (e.g. BK-2026-123456) and I'll check your "
                "refund status right away.",
                created=False, category=category, need_booking=True,
            )
        refund = db.query(Refund).filter(Refund.booking_id == booking.id).first()

        # ── Gather the TRUE facts about this booking + refund ────────────────
        # NOTE: booking_date is the CREATION date, never the departure — do not use it here.
        departure_display = booking.departure_date or booking.return_date or "flexible / not set"
        facts = [
            f"Booking reference: {booking.booking_reference}",
            f"Booking status: {booking.booking_status}",
            f"Departure date: {departure_display}",
            f"Amount paid: ${booking.total_amount:.0f}" if booking.total_amount else "Amount paid: unknown",
        ]
        create_ticket = False
        canned = ""

        if not refund:
            # Eligibility (based on the REAL departure date) only matters when no refund exists yet.
            eligibility_note, days_to_dep = _refund_eligibility(booking, now)
            facts.append("Refund record: NONE — the traveler has not requested a refund for this booking.")
            facts.append(f"Refund eligibility: {eligibility_note}")
            decision = "no_refund"
            bstat = (booking.booking_status or "").lower()
            if days_to_dep is None:
                canned = (
                    f"You haven't requested a refund for booking **{booking.booking_reference}** yet. Your travel "
                    f"dates are flexible/not set, so eligibility follows the cancellation policy — you can request a "
                    f"refund from this booking and, once approved, it's refunded to your original payment method "
                    f"within {REFUND_SLA_DAYS} days."
                )
            elif days_to_dep > 0 and bstat not in ("cancelled", "completed"):
                canned = (
                    f"Yes — you can still request a refund for booking **{booking.booking_reference}**. Your "
                    f"departure is {days_to_dep} day(s) away, so you're eligible to cancel and request a refund "
                    f"(a cancellation fee may apply depending on how close to departure you cancel). Once approved, "
                    f"the amount is refunded to your original payment method within {REFUND_SLA_DAYS} days."
                )
            else:
                canned = (
                    f"You haven't requested a refund for booking **{booking.booking_reference}**, and its departure "
                    f"date has already passed, so a refund isn't available now per the cancellation policy. If you "
                    f"think there's an exception, reply here and I'll escalate it."
                )
        else:
            status = (refund.refund_status or "").lower()
            req_date = _aware(refund.created_at)
            req_str = req_date.strftime("%d %b %Y") if req_date else "recently"
            age_days = (now - req_date).days if req_date else 0
            facts.append(
                f"Refund record: status={refund.refund_status}, amount=${(refund.refund_amount or 0):.0f}, "
                f"requested on {req_str} ({age_days} day(s) ago), reason={refund.reason or 'n/a'}, "
                f"transaction={refund.transaction_id or 'n/a'}"
            )
            if status == "completed":
                decision = "completed"
                canned = (f"Your refund of **${(refund.refund_amount or 0):.0f}** for **{booking.booking_reference}** "
                          f"was **processed** (requested {req_str}). It should already be back in your account.")
            elif status == "rejected":
                decision = "rejected"
                canned = (f"Your refund request for **{booking.booking_reference}** (requested {req_str}) was "
                          f"**not approved** — {refund.reason or 'per the cancellation policy'}.")
            elif age_days < REFUND_SLA_DAYS:
                decision = "processing_within_sla"
                canned = (f"Your refund for **{booking.booking_reference}** was **requested on {req_str}** and will "
                          f"be **reflected in your account within {REFUND_SLA_DAYS} days** — no action needed. 🙏")
            else:
                decision = "processing_overdue"
                create_ticket = True
                canned = (f"Your refund for **{booking.booking_reference}** (requested {req_str}) is still "
                          f"**processing after {age_days} days**, beyond our {REFUND_SLA_DAYS}-day window. "
                          f"I'm raising a ticket so the team prioritizes it.")

        # ── Let the LLM phrase a proper answer, grounded in these facts ──────
        prompt = (
            "You are iCruise's support assistant. Using ONLY the FACTS and POLICY below, write a short "
            "(2-4 sentence), warm, accurate answer to the traveler. Mention the booking reference and the "
            "relevant date. NEVER invent data or amounts.\n\n"
            f"FACTS:\n- " + "\n- ".join(facts) + "\n\n"
            f"DECISION (already determined — phrase your answer to MATCH it, never contradict it): {decision}\n"
            f"- no_refund: they have NOT requested a refund yet. Answer whether they CAN request one using the "
            f"'Refund eligibility' fact: future departure → YES they can cancel/request (note possible fee), "
            f"refunded within {REFUND_SLA_DAYS} days once approved; flexible/not-set date → do NOT say it passed, "
            f"say they can request per the cancellation policy; only if the fact says departure PASSED say it's not "
            f"available.\n"
            f"- processing_within_sla: a refund WAS already requested and is in progress — reassure it will reflect "
            f"within {REFUND_SLA_DAYS} days of the request, no action needed. Do NOT mention departure/eligibility "
            f"or say a refund is unavailable.\n"
            f"- processing_overdue: it's overdue and being escalated (a ticket is created).\n"
            f"- completed: already refunded. rejected: explain kindly.\n\n"
            f"POLICY:\n{ICRUISE_KB}\n\n"
            f'Traveler asked: "{message}"\nAnswer:'
        )
        answer = await _call_groq([{"role": "user", "content": prompt}], max_tokens=220)
        if not answer:
            answer = canned

        if create_ticket:
            ticket, assigned = _agent_create_ticket(db, traveler, category, message, booking.booking_reference, answer)
            return _result(f"{answer}\n\n✅ Ticket **{ticket.ticket_id}** created — our support team will follow up.",
                           created=True, ticket_id=ticket.ticket_id, assigned_to=assigned, category=category)
        return _result(answer, created=False, category=category)

    # ── Payment deducted but booking failed ──────────────────────────────────
    if intent == "payment_failed":
        category = "Payment Issue"
        if not booking:
            if ref:
                return _result(
                    f"I couldn't find a booking with reference **{ref}** on your account. Please re-check the "
                    f"code (like **BK-2026-123456**) and send it again so I can verify the payment.",
                    created=False, category=category, need_booking=True,
                )
            return _result(
                "I'm sorry to hear that. If you have a **booking reference** or **transaction ID**, share it and "
                "I'll verify the payment. If you don't have one (money deducted but the booking failed), just say "
                "**\"create a ticket\"** and I'll raise it with our team so they can trace and refund it.",
                created=False, category=category, need_booking=True,
            )
        bstatus = (booking.booking_status or "").lower()
        # Check the real payment records (wallet_transactions for wallet, the
        # payment reference for Stripe/card) before answering.
        pay_facts, movement = _payment_lookup(db, booking)
        pay_label = (booking.payment_method or "your payment method").title()

        # Booking already confirmed → reassure, no ticket.
        if bstatus == "confirmed":
            return _result(
                f"I checked booking **{booking.booking_reference}** (paid via {pay_label}) — it's **confirmed** and "
                f"the payment went through. {pay_facts} You're all set! If you didn't get the confirmation email, "
                f"please check your spam folder. No ticket needed.",
                created=False, category=category,
            )

        # Not confirmed — decide based on what the payment table shows.
        if movement == "success":
            reply = (
                f"That shouldn't happen — for booking **{booking.booking_reference}** (via {pay_label}), {pay_facts} "
                f"but the booking is **{bstatus or 'not confirmed'}**. I'm raising a ticket so our team reconciles it "
                f"and confirms or refunds you quickly."
            )
            ticket, assigned = _agent_create_ticket(db, traveler, category, message, booking.booking_reference, reply)
            return _result(f"{reply}\n\n✅ Ticket **{ticket.ticket_id}** created — our support team will follow up.",
                           created=True, ticket_id=ticket.ticket_id, assigned_to=assigned, category=category)

        if movement == "pending":
            return _result(
                f"For booking **{booking.booking_reference}** (via {pay_label}), {pay_facts} It's still **pending**, "
                f"which usually settles shortly and the booking confirms automatically. If your account was debited "
                f"and it doesn't confirm soon, reply here and I'll raise a ticket to trace it.",
                created=False, category=category,
            )

        if movement == "failed":
            return _result(
                f"For booking **{booking.booking_reference}** (via {pay_label}), {pay_facts} The payment didn't go "
                f"through, so the booking isn't confirmed and no amount should have been captured. Please try paying "
                f"again from the booking. If your bank still shows a debit, reply here and I'll raise a ticket to trace it.",
                created=False, category=category,
            )

        # movement == "none" — no payment record found, but user reports a debit.
        reply = (
            f"I checked booking **{booking.booking_reference}** (via {pay_label}) and {pay_facts} If your bank/wallet "
            f"shows a debit, I'm raising a ticket with our team to investigate and refund if needed."
        )
        ticket, assigned = _agent_create_ticket(db, traveler, category, message, booking.booking_reference, reply)
        return _result(f"{reply}\n\n✅ Ticket **{ticket.ticket_id}** created — our support team will follow up.",
                       created=True, ticket_id=ticket.ticket_id, assigned_to=assigned, category=category)

    # ── Booking / other → let Groq answer, ticket only if it's a real problem ─
    context = ""
    if booking:
        context = (
            f"\nKnown booking on file: reference {booking.booking_reference}, status "
            f"{booking.booking_status}, amount {booking.total_amount}, cruise {booking.cruise_name}."
        )
    decide_prompt = (
        "You are iCruise's support assistant. A traveler wrote the message below. "
        "First line: reply EXACTLY 'TICKET: yes' if this is a genuine unresolved problem needing a human "
        "agent, or 'TICKET: no' if you can resolve it or it's just a question. "
        "From the second line, write a short, friendly, helpful reply (2-3 sentences) to the traveler."
        f"{context}\n\nTraveler message: \"{message}\""
    )
    raw = await _call_groq([{"role": "user", "content": decide_prompt}], max_tokens=200)
    if not raw:
        # The AI couldn't be reached: ask for detail rather than open a ticket
        # for whatever was typed (a ticket still needs a real problem, or the
        # traveler asking for one — "create a ticket" is handled above)
        return _result(
            "I couldn't quite work that out just now. Could you tell me a little more about what you need — and "
            "your booking reference if it's about a booking? If you'd like our team to look into it, just say "
            "\"create a ticket\".",
            created=False, category="Other",
        )
    lines = raw.strip().split("\n", 1)
    first = lines[0].lower()
    body = lines[1].strip() if len(lines) > 1 else raw.strip()
    needs_ticket = "ticket: yes" in first or ("yes" in first and "ticket" in first)

    if needs_ticket:
        category = "Booking Issue" if intent == "booking" else "Other"
        ticket, assigned = _agent_create_ticket(db, traveler, category, message, ref, body)
        return _result(f"{body}\n\n✅ Ticket **{ticket.ticket_id}** created — our support team will follow up.",
                       created=True, ticket_id=ticket.ticket_id, assigned_to=assigned, category=category)
    return _result(body, created=False, category="Other")
