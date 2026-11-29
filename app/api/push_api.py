from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import require_login
from app.core.config import settings
from app.models.push_subscription import PushSubscription
from app.models.push_notification import PushNotification
from app.schemas.push import (
    PushSubscribeRequest,
    PushUnsubscribeRequest,
    VapidPublicKeyResponse,
    PushNotificationOut,
)
import app.services.push_service as push_service

router = APIRouter(prefix="/push", tags=["Push Notifications"])


@router.get("/vapid-public-key", response_model=VapidPublicKeyResponse)
def get_vapid_public_key():
    """Public, no auth — the frontend calls this before offering the
    "Enable notifications" prompt, and skips the whole flow entirely when
    enabled=False (server has no VAPID keys configured yet)."""
    return VapidPublicKeyResponse(
        public_key=settings.VAPID_PUBLIC_KEY,
        enabled=push_service.is_configured(),
    )


@router.post("/subscribe")
def subscribe(
    payload: PushSubscribeRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    """
    Registers (or re-activates) one browser subscription for the logged-in
    traveler. Called by the frontend right after PushManager.subscribe()
    succeeds — endpoint/keys are exactly subscription.toJSON().

    Upsert by endpoint: a browser that already granted permission and is
    subscribing again (e.g. after clearing site data then re-granting) gets
    its existing row refreshed rather than a duplicate — endpoint is globally
    unique per browser install, enforced at the DB level too.
    """
    existing = db.query(PushSubscription).filter(PushSubscription.endpoint == payload.endpoint).first()
    if existing:
        existing.user_id = current_user.id
        existing.p256dh = payload.keys.p256dh
        existing.auth = payload.keys.auth
        existing.user_agent = payload.user_agent
        existing.is_active = True
        db.commit()
        return {"message": "Subscription updated", "id": existing.id}

    sub = PushSubscription(
        user_id=current_user.id,
        endpoint=payload.endpoint,
        p256dh=payload.keys.p256dh,
        auth=payload.keys.auth,
        user_agent=payload.user_agent,
        is_active=True,
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return {"message": "Subscribed", "id": sub.id}


@router.post("/unsubscribe")
def unsubscribe(
    payload: PushUnsubscribeRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    """Called by the frontend when the traveler turns notifications off, or
    when PushManager reports the subscription is no longer valid. Deactivates
    rather than deletes — keeps the row's delivery history intact."""
    sub = (
        db.query(PushSubscription)
        .filter(PushSubscription.endpoint == payload.endpoint, PushSubscription.user_id == current_user.id)
        .first()
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    sub.is_active = False
    db.commit()
    return {"message": "Unsubscribed"}


@router.get("/history", response_model=List[PushNotificationOut])
def get_history(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    """The traveler's own push notification history — every event recorded
    for them regardless of whether a device was actually subscribed at the
    time, newest first. Available for an in-app notification bell/list."""
    limit = max(1, min(limit, 200))
    return (
        db.query(PushNotification)
        .filter(PushNotification.user_id == current_user.id)
        .order_by(PushNotification.created_at.desc())
        .limit(limit)
        .all()
    )


@router.post("/history/{notification_id}/read")
def mark_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    notif = (
        db.query(PushNotification)
        .filter(PushNotification.id == notification_id, PushNotification.user_id == current_user.id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    db.commit()
    return {"message": "Marked as read"}
