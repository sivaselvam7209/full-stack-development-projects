"""
Password expiry notices for travelers — one warning and one "expired" notice
(each an email + a push notification) per sign-in.

The clock starts when the traveler last signed in with their password
(users.last_login_at — the same clock the login check in auth_service uses),
and signing in again starts a new clock.

TEST timings: the warning goes out at 16 hours, the expired notice at 24
hours. Production: 40 and 45 days.

Only travelers who actually have a password get these: active travelers that
have signed in at least once, not Google (OAuth) accounts, never admins or
partners. Each notice is "claimed" in the database (an UPDATE that only flips
an unset flag) before it's sent, so it goes out exactly once even when two
server workers — or two runs of the job — look at the same traveler at once.
"""
import logging
from datetime import datetime, timedelta

from sqlalchemy import or_, update
from sqlalchemy.orm import Session

from app.models.user import User, UserRole

logger = logging.getLogger(__name__)

PASSWORD_WARNING_AFTER = timedelta(hours=16)   # TEST — production: timedelta(days=40)
PASSWORD_EXPIRES_AFTER = timedelta(hours=24)   # TEST — production: timedelta(days=45)
CHECK_EVERY_SECONDS = 60                       # how often main.py runs the job

_REMINDER = "password_expiry_reminder_sent"
_EXPIRED = "password_expiry_notified"


def describe(delta: timedelta) -> str:
    """'16 hours', '8 hours', '45 days' — for the email wording."""
    hours = round(delta.total_seconds() / 3600)
    if hours % 24 == 0 and hours >= 48:
        return f"{hours // 24} days"
    return "1 hour" if hours == 1 else f"{hours} hours"


def claim(db: Session, user_id: int, *flags: str) -> bool:
    """Mark the notice as sent; True only for the single caller that flipped the
    first flag from unset to set (everyone else sees it already claimed)."""
    first = getattr(User, flags[0])
    result = db.execute(
        update(User)
        .where(User.id == user_id, or_(first == False, first.is_(None)))  # noqa: E712
        .values({getattr(User, f): True for f in flags})
        .execution_options(synchronize_session=False)
    )
    db.commit()
    return result.rowcount == 1


def deliver(db: Session, user: User, stage: str, email_service=None, push: bool = True) -> None:
    """Send one notice — stage "reminder" (warning) or "expired" — by email and push.
    Each channel is best-effort: a mail failure never stops the push, or vice versa."""
    from app.services.email_service import EmailService
    email_service = email_service or EmailService(db)
    try:
        if stage == "expired":
            email_service.send_password_expiry_email(user.email, unused_for=describe(PASSWORD_EXPIRES_AFTER))
        else:
            email_service.send_password_expiry_reminder_email(
                user.email,
                unused_for=describe(PASSWORD_WARNING_AFTER),
                expires_in=describe(PASSWORD_EXPIRES_AFTER - PASSWORD_WARNING_AFTER),
            )
        logger.info("✅ Password expiry %s email sent to %s", stage, user.email)
    except Exception:
        logger.exception("❌ Password expiry %s email failed for %s", stage, user.email)
    if push:
        try:
            from app.services.push_service import notify_password_expiry
            notify_password_expiry(db, user, stage=stage)
        except Exception:
            logger.exception("Push notification failed (password_expiry %s) for %s", stage, user.email)


def _travelers_with_password(db: Session):
    return db.query(User).filter(
        User.role == UserRole.TRAVELER,
        User.is_active == True,  # noqa: E712
        User.last_login_at.isnot(None),
        User.password_hash != "oauth_user",
    )


def run_password_expiry_notices(db: Session, now: datetime = None) -> dict:
    """One pass of the job: warnings at 16 h, expired notices at 24 h."""
    now = now or datetime.utcnow()
    warn_before = now - PASSWORD_WARNING_AFTER
    expire_before = now - PASSWORD_EXPIRES_AFTER
    base = _travelers_with_password(db)
    expired = base.filter(
        User.last_login_at <= expire_before,
        or_(User.password_expiry_notified == False, User.password_expiry_notified.is_(None)),  # noqa: E712
    ).all()
    warned = base.filter(
        User.last_login_at <= warn_before,
        User.last_login_at > expire_before,
        or_(User.password_expiry_reminder_sent == False, User.password_expiry_reminder_sent.is_(None)),  # noqa: E712
    ).all()

    from app.services.email_service import EmailService
    email_service = EmailService(db)
    sent = {"warning": 0, "expired": 0}
    for user in expired:
        # also marks the warning done, so a late run never sends it after expiry
        if claim(db, user.id, _EXPIRED, _REMINDER):
            deliver(db, user, "expired", email_service)
            sent["expired"] += 1
    for user in warned:
        if claim(db, user.id, _REMINDER):
            deliver(db, user, "reminder", email_service)
            sent["warning"] += 1
    return sent
