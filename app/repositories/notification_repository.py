from datetime import datetime
from sqlalchemy.orm import Session

from app.models.notification import Notification
from app.repositories.base_repository import BaseRepository


class NotificationRepository(BaseRepository[Notification]):
    def __init__(self, db: Session):
        super().__init__(Notification, db)

    def list_recent(self, limit: int = 50, partner_id: int = None) -> list[Notification]:
        q = self.db.query(Notification)
        if partner_id is not None:
            # Partner: their own scoped notifications only
            q = q.filter(Notification.partner_id == partner_id)
        else:
            # Admin: only unscoped (global) notifications; never show partner-specific ones
            q = q.filter(Notification.partner_id.is_(None))
        # Unread first, and every unread one — they stay unread until opened
        # one by one (or "Mark all as read"), so each must be in the list
        limit = max(limit, min(self.count_unread(partner_id), 500))
        return (
            q.order_by(Notification.is_read.asc(), Notification.created_at.desc())
            .limit(limit)
            .all()
        )

    def count_unread(self, partner_id: int = None) -> int:
        q = self.db.query(Notification).filter(Notification.is_read.is_(False))
        if partner_id is not None:
            q = q.filter(Notification.partner_id == partner_id)
        else:
            q = q.filter(Notification.partner_id.is_(None))
        return q.count()

    def mark_all_read(self, partner_id: int = None) -> int:
        q = self.db.query(Notification).filter(Notification.is_read.is_(False))
        if partner_id is not None:
            q = q.filter(Notification.partner_id == partner_id)
        else:
            q = q.filter(Notification.partner_id.is_(None))
        count = q.update(
            {Notification.is_read: True, Notification.read_at: datetime.utcnow()},
            synchronize_session=False,
        )
        self.db.commit()
        return count

    def mark_read(self, notification_id: int) -> Notification | None:
        n = self.get(notification_id)
        if n and not n.is_read:
            n.is_read = True
            n.read_at = datetime.utcnow()
            self.db.commit()
            self.db.refresh(n)
        return n

    def delete_by_id(self, notification_id: int) -> bool:
        """Remove a single notification (used when the admin dismisses one)."""
        n = self.get(notification_id)
        if not n:
            return False
        self.db.delete(n)
        self.db.commit()
        return True

    def delete_read_older_than(self, cutoff: datetime) -> int:
        deleted = (
            self.db.query(Notification)
            .filter(Notification.is_read.is_(True), Notification.read_at < cutoff)
            .delete(synchronize_session=False)
        )
        self.db.commit()
        return deleted
