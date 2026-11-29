from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models.password_history import UserPasswordHistory
from app.models.traveler_login_event import TravelerLoginEvent
from app.models.user import User, UserRole
from app.repositories.base_repository import BaseRepository

class UserRepository(BaseRepository[User]):
    def __init__(self, db: Session):
        super().__init__(User, db)
    
    def get_by_email(self, email: str) -> Optional[User]:
        # Case-insensitive: emails in DB may have been stored in mixed case
        # (e.g. from partner creation), so always compare lowercase.
        return (
            self.db.query(User)
            .filter(User.email.ilike(email.strip()))
            .first()
        )
    def get_by_phone(self,phone:str):
        return self.get_by(mobile_number=phone)
    def update_language(self, user_id: int, language: str) -> Optional[User]:
        return self.update(user_id, preferred_language=language)
    
    def update_profile_image(self, user_id: int, image_path: str) -> Optional[User]:
        return self.update(user_id, profile_image=image_path)

    def count_travelers_by_password_status(self, as_of: datetime, expires_after: timedelta) -> tuple[int, int]:
        """(travelers, active) as of a moment (naive UTC). Inactive: the password
        had expired then and wasn't reset — the last sign-in / password change
        was `expires_after` or more before it (the rule login enforces). Active:
        a current password, or none to expire (Google sign-in, never signed in)."""
        def utc(moment):
            if moment is None:
                return None
            return moment.astimezone(timezone.utc).replace(tzinfo=None) if moment.tzinfo else moment

        as_of_aware = as_of.replace(tzinfo=timezone.utc)
        travelers = (
            self.db.query(User.id, User.password_hash, User.last_login_at)
            .filter(User.role == UserRole.TRAVELER, User.created_at < as_of_aware)
            .all()
        )
        if not travelers:
            return 0, 0
        ids = [t.id for t in travelers]
        # The password clock restarts at each sign-in and each password change / reset
        last_login = dict(
            self.db.query(TravelerLoginEvent.user_id, func.max(TravelerLoginEvent.created_at))
            .filter(TravelerLoginEvent.user_id.in_(ids), TravelerLoginEvent.created_at <= as_of_aware)
            .group_by(TravelerLoginEvent.user_id)
        )
        last_change = dict(
            self.db.query(UserPasswordHistory.user_id, func.max(UserPasswordHistory.created_at))
            .filter(UserPasswordHistory.user_id.in_(ids), UserPasswordHistory.created_at <= as_of_aware)
            .group_by(UserPasswordHistory.user_id)
        )
        expired = 0
        for t in travelers:
            if t.password_hash == "oauth_user":   # Google sign-in: no password to expire
                continue
            clock = [utc(m) for m in (last_login.get(t.id), last_change.get(t.id), t.last_login_at) if m is not None]
            clock = [m for m in clock if m <= as_of]
            if clock and as_of - max(clock) >= expires_after:
                expired += 1
        return len(travelers), len(travelers) - expired
