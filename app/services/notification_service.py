from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from app.models.notification import Notification
from app.repositories.notification_repository import NotificationRepository
from app.core.notification_ws import manager

# TEST: 5 minutes (= 15 days in production — change READ_TTL below before shipping)
READ_TTL = timedelta(minutes=5)


def _fit(value, column):
    """Clip text to the column's length (Postgres refuses longer values, and the
    failed save broke the caller's request — e.g. a long Stripe error in a
    payout-cancelled message)."""
    limit = getattr(column.type, "length", None)
    if value is None or not limit or len(value) <= limit:
        return value
    return value[: limit - 1].rstrip() + "…"


class NotificationService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = NotificationRepository(db)

    def create(self, type: str, title: str, message: str = None, reference: str = None, section: str = None, partner_id: int = None) -> Notification:
        cols = Notification.__table__.c
        notification = self.repo.create(
            type=_fit(type, cols.type), title=_fit(title, cols.title), message=_fit(message, cols.message),
            reference=_fit(reference, cols.reference), section=_fit(section, cols.section), partner_id=partner_id,
        )
        manager.broadcast_sync({
            "id": notification.id,
            "type": notification.type,
            "title": notification.title,
            "message": notification.message,
            "reference": notification.reference,
            "section": notification.section,
            "is_read": notification.is_read,
            "partner_id": notification.partner_id,
            "created_at": notification.created_at.isoformat() if notification.created_at else None,
        })
        return notification

    def list_recent(self, limit: int = 50, partner_id: int = None) -> list[Notification]:
        return self.repo.list_recent(limit=limit, partner_id=partner_id)

    def unread_count(self, partner_id: int = None) -> int:
        return self.repo.count_unread(partner_id=partner_id)

    def mark_read(self, notification_id: int) -> Notification | None:
        return self.repo.mark_read(notification_id)

    def delete(self, notification_id: int) -> bool:
        return self.repo.delete_by_id(notification_id)

    def purge_expired_read(self) -> int:
        cutoff = datetime.utcnow() - READ_TTL
        return self.repo.delete_read_older_than(cutoff)


def _lookup_partner_id(db: Session, cruise_id) -> int | None:
    if not cruise_id:
        return None
    try:
        from app.models.cruise import Cruise
        cruise = db.query(Cruise).filter(Cruise.id == cruise_id).first()
        return cruise.partner_id if cruise else None
    except Exception:
        return None


def notify_booking_status(db: Session, booking, new_status: str) -> None:
    """Best-effort: a failure here must never break the caller's booking/payment flow."""
    if new_status not in ("confirmed", "cancelled"):
        return
    try:
        partner_id = _lookup_partner_id(db, getattr(booking, "cruise_id", None))
        svc = NotificationService(db)
        title   = "New Booking Confirmed" if new_status == "confirmed" else "Booking Cancelled"
        message = f"{booking.booking_reference} — {booking.cruise_name or 'Cruise'}"

        # Admin always sees all bookings and cancellations (partner_id=None)
        svc.create(
            type=new_status, title=title, message=message,
            reference=booking.booking_reference, section="bookings", partner_id=None,
        )

        # Partner also sees bookings/cancellations on their own cruises
        if partner_id is not None:
            svc.create(
                type=new_status, title=title, message=message,
                reference=booking.booking_reference, section="bookings", partner_id=partner_id,
            )
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Notification creation failed")

    # Push notification rule 4 — traveler is told the moment their booking
    # finishes confirming. Every status-transition call site in the codebase
    # already routes through this one function, so hooking it here covers all
    # of them (confirm-payment, Stripe webhook/verify, wallet payment) without
    # touching each site individually. "cancelled" here is the traveler's OWN
    # cancel action, not yet the refund — rule 2's push fires separately, at
    # actual refund completion (see notify_refund_event below), which is what
    # the traveler actually cares about knowing.
    if new_status == "confirmed":
        try:
            from app.services.push_service import notify_booking_confirmed
            notify_booking_confirmed(db, booking)
        except Exception:
            import logging
            logging.getLogger(__name__).exception("Push notification failed (booking_confirmed)")
        # The whole e-ticket PDF is stored in media/etickets/pdf/ now — not only
        # once the traveler opens the E-Ticket popup (best-effort, never raises)
        from app.services.eticket_pdf_service import store_eticket_pdf
        store_eticket_pdf(db, booking)


def notify_refund_event(db: Session, booking_reference: str, cruise_name: str, type: str, title: str) -> None:
    try:
        partner_id = None
        try:
            from app.models.booking import Booking
            booking = db.query(Booking).filter(Booking.booking_reference == booking_reference).first()
            if booking:
                partner_id = _lookup_partner_id(db, booking.cruise_id)
        except Exception:
            pass

        svc = NotificationService(db)
        msg = f"{booking_reference} — {cruise_name or 'Cruise'}"

        # Admin always needs to see refund events (section="refunds" → navigates to the
        # Refund & Cancellation table in /bookings and highlights the relevant row)
        svc.create(
            type=type, title=title, message=msg,
            reference=booking_reference, section="refunds", partner_id=None,
        )

        # Partner whose cruise this belongs to also gets notified (section="bookings"
        # → navigates to /partner/bookings and highlights the booking row)
        if partner_id is not None:
            svc.create(
                type=type, title=title, message=msg,
                reference=booking_reference, section="bookings", partner_id=partner_id,
            )
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Notification creation failed")

    # Push notification rule 2 — the full cancellation/refund lifecycle, not
    # just completion: acknowledge the request the moment it's submitted
    # (booking_refund_service already computes the tiered-policy amount right
    # then), then tell the traveler the actual outcome once an admin acts on
    # it — approved (with or without money, per policy) or rejected outright.
    # This function is the single funnel every one of those three events
    # already passes through for the admin/partner notification above, so
    # hooking it here covers all of them from one place.
    if type in ("refund_initiated", "refund_completed", "refund_rejected"):
        try:
            from app.models.booking import Booking
            from app.models.refund import Refund
            from app.services.push_service import (
                notify_cancellation_requested,
                notify_refund_completed,
                notify_refund_rejected,
            )

            booking = db.query(Booking).filter(Booking.booking_reference == booking_reference).first()
            if booking:
                refund = db.query(Refund).filter(Refund.booking_id == booking.id).first()
                refund_amount = refund.refund_amount if refund else None
                if type == "refund_initiated":
                    notify_cancellation_requested(db, booking, refund_amount)
                elif type == "refund_completed":
                    notify_refund_completed(db, booking, refund_amount)
                elif type == "refund_rejected":
                    notify_refund_rejected(db, booking)
        except Exception:
            import logging
            logging.getLogger(__name__).exception(f"Push notification failed ({type})")


def notify_partner_application(db: Session, request_id, agency_name: str) -> None:
    """Admin alert when a new 'want to be a partner' application is submitted."""
    try:
        NotificationService(db).create(
            type="partner_request_submitted",
            title="New Partner Request",
            message=f"New partner application from {agency_name or 'an agency'}",
            reference=str(request_id),
            section="partner_applications",
            partner_id=None,  # admin
        )
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Partner application notification failed")


def notify_faq_question(db: Session, question: str, customer_name: str = None) -> None:
    """Admin alert when a traveler types a question that has no matching FAQ.
    Informational only — no `section`, so the notification doesn't redirect
    anywhere; it just shows in the admin's notification list."""
    try:
        q = (question or "").strip()
        preview = (q[:120] + "…") if len(q) > 120 else q
        NotificationService(db).create(
            type="faq_question_unanswered",
            title="New FAQ Question from Traveler",
            message=f"{customer_name or 'A traveler'} asked: \"{preview}\"",
            reference=None,
            section=None,      # informational only — no click-through/redirect
            partner_id=None,   # admin
        )
    except Exception:
        import logging
        logging.getLogger(__name__).exception("FAQ question notification failed")


def notify_support_ticket(db: Session, ticket_id: str, customer_name: str = None,
                          category: str = None, partner_id: int = None) -> None:
    """Alert admin (and the handling partner) when a traveler raises a support ticket."""
    try:
        svc = NotificationService(db)
        title = "New Support Ticket"
        msg = f"{customer_name or 'A traveler'} raised a {category or 'support'} ticket ({ticket_id})"
        # Admin sees every ticket.
        svc.create(
            type="support_ticket_raised", title=title, message=msg,
            reference=str(ticket_id), section="support_tickets", partner_id=None,
        )
        # The partner handling this ticket also gets notified.
        if partner_id is not None:
            svc.create(
                type="support_ticket_raised", title=title, message=msg,
                reference=str(ticket_id), section="support_tickets", partner_id=partner_id,
            )
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Support ticket notification failed")
