from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import require_admin, get_current_user
from app.core.security import SecurityService
from app.core.notification_ws import manager
from app.services.alert_notification_service import AlertNotificationService
from app.services.notification_service import NotificationService
from app.repositories.notification_repository import NotificationRepository
from app.schemas.notification import NotificationOut

router = APIRouter()


@router.get("")
def get_notifications(
    time_filter: str = Query("All Time"),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return AlertNotificationService(db).get_all(time_filter)


def _partner_id_for(user) -> int | None:
    role = getattr(getattr(user, "role", None), "value", getattr(user, "role", None))
    return user.id if str(role).lower() == "partner" else None


@router.get("/events", response_model=list[NotificationOut])
def list_events(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    return NotificationService(db).list_recent(partner_id=_partner_id_for(current_user))


@router.get("/events/unread-count")
def unread_count(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    return {"count": NotificationService(db).unread_count(partner_id=_partner_id_for(current_user))}


@router.post("/events/read-all")
def mark_all_events_read(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    """The "Mark all as read" button in the alerts popup (opening the popup
    itself marks nothing — a notification is read once it's clicked).
    Same scoping as single reads: admins clear admin-scoped notifications,
    partners only their own."""
    marked = NotificationRepository(db).mark_all_read(partner_id=_partner_id_for(current_user))
    return {"marked_read": marked}


@router.post("/events/{notification_id}/read", response_model=NotificationOut)
def mark_event_read(notification_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    partner_id = _partner_id_for(current_user)
    repo = NotificationRepository(db)
    notif = repo.get(notification_id)
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    # Admin may only mark admin-scoped (partner_id IS NULL) notifications as read.
    # Partners may only mark their own (partner_id == their user id) notifications.
    if partner_id is None and notif.partner_id is not None:
        raise HTTPException(status_code=403, detail="Not authorized to mark this notification")
    if partner_id is not None and notif.partner_id != partner_id:
        raise HTTPException(status_code=403, detail="Not authorized to mark this notification")
    notification = repo.mark_read(notification_id)
    return notification


@router.delete("/events/{notification_id}")
def delete_event(notification_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    """Dismiss a notification for good — used for informational alerts (e.g. a
    traveler's unanswered FAQ question) that the admin clears by clicking."""
    partner_id = _partner_id_for(current_user)
    repo = NotificationRepository(db)
    notif = repo.get(notification_id)
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    # Same scoping rules as marking read: admins own the unscoped notifications,
    # partners only their own.
    if partner_id is None and notif.partner_id is not None:
        raise HTTPException(status_code=403, detail="Not authorized to delete this notification")
    if partner_id is not None and notif.partner_id != partner_id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this notification")
    repo.delete_by_id(notification_id)
    return {"message": "Notification dismissed"}


@router.websocket("/events/ws")
async def notification_ws(websocket: WebSocket):
    """Pushes new notifications to connected admin/partner browsers the instant they're created."""
    token = websocket.cookies.get("access_token")
    if not token:
        await websocket.close(code=4401)
        return
    try:
        payload = SecurityService.decode_token(token)
        role = payload.get("role", "")
        if role not in ("admin", "partner"):
            await websocket.close(code=4403)
            return
    except Exception:
        await websocket.close(code=4401)
        return

    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
