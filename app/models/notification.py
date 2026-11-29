from sqlalchemy import Column, Integer, String, Boolean, DateTime

from app.models.base import BaseModel


class Notification(BaseModel):
    __tablename__ = "notifications"

    type        = Column(String(40), nullable=False)   # confirmed | cancelled | refund_initiated | refund_completed
    title       = Column(String(200), nullable=False)
    message     = Column(String(500), nullable=True)
    reference   = Column(String(60), nullable=True)     # booking_reference this notification is about
    section     = Column(String(20), nullable=True)      # "bookings" | "refunds" — which table on /bookings to highlight
    is_read     = Column(Boolean, default=False, nullable=False)
    read_at     = Column(DateTime(timezone=True), nullable=True)
    # NULL = admin notification; non-NULL = scoped to this partner (users.id)
    partner_id  = Column(Integer, nullable=True)
