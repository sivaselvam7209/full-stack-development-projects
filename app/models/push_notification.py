from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class PushNotification(BaseModel):
    """
    One row per (traveler, event) — the logical notification, not the device.
    A traveler with 3 subscribed devices still gets ONE row here; push_service
    fans it out to every active PushSubscription for that user_id at send time.

    Doubles as the traveler's in-app notification history (delivery_status lets
    the UI/admin tell "genuinely pushed to a device" apart from "no device was
    subscribed, but the event is recorded"), and as this feature's dedup ledger —
    every trigger below checks/writes here before sending, so a flaky network
    retry or an overlapping background-job tick can never double-send the same
    event to the same traveler.

    type values (kept as a plain string, not a DB enum, so a new trigger never
    needs a migration): departure_reminder | booking_confirmed | booking_cancelled
    | cancellation_requested | refund_completed | refund_rejected | new_cruise |
    support_ticket_resolved | price_update | password_expiry
    """
    __tablename__ = "push_notifications"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    type    = Column(String(40), nullable=False, index=True)
    title   = Column(String(200), nullable=False)
    body    = Column(String(500), nullable=True)

    # Shown as the notification's icon/image where the OS notification API
    # supports one (cruise photo, ticket icon, etc.) — optional.
    icon_url = Column(String(500), nullable=True)
    # Deep link opened when the traveler taps the notification.
    url      = Column(String(500), nullable=True)

    # Generic human-readable identifier for admin/debug visibility — booking
    # reference, cruise id, ticket id, override id — whatever this event is about.
    reference = Column(String(60), nullable=True)

    # Optional FKs — populated when the event is about that specific record, so
    # the dedup queries below can filter directly instead of parsing `reference`.
    booking_id        = Column(Integer, ForeignKey("bookings.id", ondelete="SET NULL"), nullable=True)
    cruise_id         = Column(Integer, ForeignKey("cruises.id", ondelete="SET NULL"), nullable=True)
    support_ticket_id = Column(Integer, ForeignKey("support_tickets.id", ondelete="SET NULL"), nullable=True)

    is_read = Column(Boolean, default=False, nullable=False)

    # "sent" (delivered to >=1 device) | "no_subscription" (event recorded, but
    # the traveler has no active device to push to) | "failed" (delivery attempted,
    # every device rejected/errored)
    delivery_status = Column(String(20), default="sent", nullable=False)

    user           = relationship("User", backref="push_notifications")
    booking        = relationship("Booking")
    cruise         = relationship("Cruise")
    support_ticket = relationship("SupportTicket")
