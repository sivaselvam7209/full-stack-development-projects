from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, func
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class PushSubscription(BaseModel):
    """
    One row per browser/device a traveler has granted Notification permission
    on — desktop Chrome/Edge/Firefox, Android Chrome, or an iOS Safari PWA
    (iOS only supports Web Push once the site is added to the Home Screen;
    a plain Safari tab cannot receive push at all — an Apple platform limit,
    not something this backend can work around).

    `endpoint` is globally unique per browser install: the browser's own push
    service issues it (fcm.googleapis.com for Chrome, updates.push.services.
    mozilla.com for Firefox, web.push.apple.com for an installed iOS PWA), and
    it's what pywebpush sends the encrypted payload to. `p256dh` + `auth` are
    the subscription's public key and auth secret, used to encrypt that payload
    so only this specific browser install can decrypt it — standard Web Push
    (RFC 8291) mechanics, same shape browser's `PushSubscription.toJSON()`
    returns.
    """
    __tablename__ = "push_subscriptions"

    user_id  = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    endpoint = Column(Text, nullable=False, unique=True)
    p256dh   = Column(String(255), nullable=False)
    auth     = Column(String(255), nullable=False)

    # Informational only — lets an admin/traveler tell their devices apart
    # ("Chrome on Windows", "Safari on iPhone"); never used for delivery logic.
    user_agent = Column(String(255), nullable=True)

    is_active    = Column(Boolean, default=True, nullable=False)
    last_seen_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", backref="push_subscriptions")
