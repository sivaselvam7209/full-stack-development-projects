"""
Traveler-facing Web Push engine.

One deliberate design choice threads through this whole file: every public
function here is BEST-EFFORT and NEVER RAISES. It is called from the middle of
booking/payment/refund/ticket-resolution flows — a push notification failing
must never turn into a failed booking or a failed refund. Every function
catches its own exceptions, logs them, and returns a falsy/zero result instead
of propagating.

The other deliberate choice: actual network delivery (the pywebpush HTTP call
to each browser's push service) never runs on the request thread. It's handed
to a short-lived background daemon thread — same fire-and-forget pattern this
codebase already uses for its `threading.Timer` background jobs in main.py —
so a scenario-3 broadcast to every traveler can't make an admin's "create
cruise" request hang while hundreds of pywebpush calls go out one by one.

See PUSH_NOTIFICATIONS.md at the repo root for the full design writeup (the 3
tables, every trigger point, and the iOS/browser support caveats).
"""
import json
import logging
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional

from urllib.parse import quote

import requests
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.push_subscription import PushSubscription
from app.models.push_notification import PushNotification
from app.models.cruise_search_event import CruiseSearchEvent
from app.models.saved_cruise import SavedCruise
from app.models.user import User, UserRole

logger = logging.getLogger(__name__)

# Scenario 6 targeting window — a traveler who looked at a cruise more than
# this many days ago is treated as no longer interested.
SEARCH_INTEREST_WINDOW_DAYS = 30

# How long a push service should keep retrying delivery to an offline device
# before giving up. 24h comfortably covers "phone was off overnight".
_PUSH_TTL_SECONDS = 24 * 60 * 60


def problem() -> Optional[str]:
    """Why pushes can't be delivered from this server, or None when they can.
    Logged at startup (app/main.py) — both used to fail silently: every event
    was still recorded as "sent" while nothing reached a device."""
    if not (settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY and settings.VAPID_CLAIM_EMAIL):
        return "VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_CLAIM_EMAIL aren't set (.env / ICRUISE_ENV)"
    import importlib.util
    if importlib.util.find_spec("pywebpush") is None:
        return "the pywebpush library isn't installed in this Python (pip install -r requirements.txt)"
    return None


def is_configured() -> bool:
    """False until a VAPID keypair + contact email are set in .env and
    pywebpush is installed — every sender below still runs (and still logs the
    event to push_notifications, as "failed"), it just can't deliver it."""
    return problem() is None


# ── Low-level delivery ──────────────────────────────────────────────────────

def _send_raw(subscription: PushSubscription, payload: dict, _retry: bool = True) -> tuple[bool, bool]:
    """Sends to exactly one device. Returns (sent_ok, should_deactivate).
    should_deactivate is True when the push service itself says this
    subscription is gone (404/410) — the browser was uninstalled, permission
    was revoked, or the endpoint simply expired; retrying it forever would be
    pointless, so the caller marks it inactive.

    A `timeout` is required here — pywebpush's underlying `requests.post()`
    has NO timeout by default, so on a slow/degraded outbound network path
    (seen in practice: fast on a local machine, multi-minute on some cloud
    hosts) a single delivery attempt can silently hang for minutes instead of
    failing fast. Elapsed time is logged so a slow path is visible in the
    logs instead of just showing up as "arrived late" with no diagnostic."""
    start = time.monotonic()
    try:
        from pywebpush import webpush, WebPushException

        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=json.dumps(payload),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": f"mailto:{settings.VAPID_CLAIM_EMAIL}"},
            ttl=_PUSH_TTL_SECONDS,
            timeout=10,
        )
        elapsed = time.monotonic() - start
        if elapsed > 3:
            logger.warning("Push delivery to subscription %s took %.1fs (slow outbound network path)", subscription.id, elapsed)
        return True, False
    except Exception as e:
        elapsed = time.monotonic() - start
        status_code = getattr(getattr(e, "response", None), "status_code", None)
        if status_code in (404, 410):
            return False, True
        is_timeout = isinstance(e, requests.exceptions.Timeout) or "timeout" in str(e).lower()
        logger.warning("Push delivery failed for subscription %s after %.1fs: %s", subscription.id, elapsed, e)
        if is_timeout and _retry:
            # One quick retry with a longer budget — a slow-but-working path
            # (the common case on a degraded/cold connection) often succeeds
            # on the second attempt rather than failing outright.
            return _send_raw(subscription, payload, _retry=False)
        return False, False


def _deliver_worker(subscription_ids: list[int], payload: dict) -> None:
    """Runs on the background thread. Opens its OWN db session — SQLAlchemy
    sessions aren't safe to share across threads with the caller's session.
    When no device took it, the notification is marked "failed" (it was
    recorded as "sent" before delivery started)."""
    if not subscription_ids:
        return
    db = SessionLocal()
    try:
        subs = db.query(PushSubscription).filter(PushSubscription.id.in_(subscription_ids)).all()
        delivered = False
        for sub in subs:
            sent_ok, should_deactivate = _send_raw(sub, payload)
            delivered = delivered or sent_ok
            if should_deactivate:
                sub.is_active = False
        if not delivered and payload.get("notification_id"):
            notif = db.get(PushNotification, payload["notification_id"])
            if notif is not None:
                notif.delivery_status = "failed"
        db.commit()
    except Exception:
        logger.exception("Push delivery worker failed")
    finally:
        db.close()


def _dispatch_background(subscription_ids: list[int], payload: dict) -> None:
    if not subscription_ids:
        return
    if not is_configured():
        logger.error("Push not delivered (notification %s): %s", payload.get("notification_id"), problem())
        return
    threading.Thread(target=_deliver_worker, args=(subscription_ids, payload), daemon=True).start()


def _build_payload(notif: PushNotification) -> dict:
    """Consumed by the frontend service worker's `push` event handler —
    self.registration.showNotification(payload.title, { body, icon, data }).
    `tag` is unique per notification: a retry of the SAME notification
    replaces itself instead of stacking, while every new event (e.g. each
    discount change) shows as its own alert. A shared per-type tag made Safari
    (iOS/macOS) and Firefox — which ignore `renotify` — silently swap the
    previous notification for the new one, so only the first ever alerted."""
    return {
        "title": notif.title,
        "body": notif.body or "",
        "icon": notif.icon_url,
        "url": notif.url,
        "tag": f"{notif.type}-{notif.id}",
        "notification_id": notif.id,
        # sw.js passes these to any open iCruise tab — a "price_update" push
        # makes the traveler pages refresh the prices on screen
        "type": notif.type,
        "cruise_id": notif.cruise_id,
    }


def cruise_page(cruise_id: int) -> str:
    """Where tapping a cruise push lands: the cruise opened on the explore page
    (the frontend has no /cruises/<id> page — that link showed "Not Found")."""
    return f"/explore?cruise={cruise_id}"


TRAVELER_DASHBOARD = "/dashboardTraveller"


def booking_page(booking_reference: str, refund: bool = False) -> str:
    """Where tapping a booking push lands: the traveler's dashboard with that
    booking opened (its refund tracker for refund pushes). /dashboard is the
    admin's page — travelers were turned away from it."""
    url = f"{TRAVELER_DASHBOARD}?booking={quote(str(booking_reference or ''))}"
    return f"{url}&view=refund" if refund else url


# ── Core entry points ────────────────────────────────────────────────────────

def send_to_user(
    db: Session,
    user_id: int,
    *,
    type: str,
    title: str,
    body: str = None,
    icon_url: str = None,
    url: str = None,
    reference: str = None,
    booking_id: int = None,
    cruise_id: int = None,
    support_ticket_id: int = None,
) -> Optional[PushNotification]:
    """
    The single-recipient entry point every scenario below funnels through.

    Always creates the PushNotification row — even for a traveler with zero
    active devices (delivery_status="no_subscription") — so the event is never
    silently lost and still shows in an in-app notification history if one is
    ever built on top of GET /push/history. Actual delivery to each active
    device is dispatched to a background thread; this call returns as soon as
    the row is committed, without waiting on any network I/O.
    """
    try:
        subs = (
            db.query(PushSubscription)
            .filter(PushSubscription.user_id == user_id, PushSubscription.is_active == True)  # noqa: E712
            .all()
        )
        notif = PushNotification(
            user_id=user_id, type=type, title=title, body=body,
            icon_url=icon_url, url=url, reference=reference,
            booking_id=booking_id, cruise_id=cruise_id, support_ticket_id=support_ticket_id,
            # "failed" straight away when this server can't deliver at all (see problem())
            delivery_status=("sent" if is_configured() else "failed") if subs else "no_subscription",
        )
        db.add(notif)
        db.commit()
        db.refresh(notif)

        if subs:
            _dispatch_background([s.id for s in subs], _build_payload(notif))
        return notif
    except Exception:
        logger.exception("push_service.send_to_user failed (user_id=%s, type=%s)", user_id, type)
        try:
            db.rollback()
        except Exception:
            pass
        return None


def broadcast_to_travelers(
    db: Session,
    *,
    type: str,
    title: str,
    body: str = None,
    icon_url: str = None,
    url: str = None,
    reference: str = None,
    cruise_id: int = None,
) -> int:
    """Scenario 3's fan-out: every active traveler account, regardless of
    whether they've ever searched anything. Partners/admins are never
    included — this table is traveler-only by design (see UserRole filter)."""
    try:
        traveler_ids = [
            row[0] for row in
            db.query(User.id).filter(User.role == UserRole.TRAVELER, User.is_active == True).all()  # noqa: E712
        ]
        sent = 0
        for uid in traveler_ids:
            if send_to_user(
                db, uid, type=type, title=title, body=body,
                icon_url=icon_url, url=url, reference=reference, cruise_id=cruise_id,
            ):
                sent += 1
        return sent
    except Exception:
        logger.exception("push_service.broadcast_to_travelers failed")
        return 0


def _first_cruise_image(cruise) -> Optional[str]:
    try:
        images = getattr(cruise, "images", None)
        return images[0].image_url if images else None
    except Exception:
        return None


# ── Search-interest tracking (feeds scenario 6's targeting) ────────────────

def log_cruise_search(db: Session, user_id: Optional[int], cruise_id: Optional[int], source: str) -> None:
    """Records "this traveler looked at this cruise" for scenario 6's targeting.
    A no-op for anonymous (not logged in) visitors — there's no user_id to push
    to. One row per (user, cruise): a repeat search just refreshes the
    timestamp rather than growing the table. Best-effort — a failure here must
    never break the search/listing request that triggered it."""
    if not user_id or not cruise_id:
        return
    try:
        existing = (
            db.query(CruiseSearchEvent)
            .filter(CruiseSearchEvent.user_id == user_id, CruiseSearchEvent.cruise_id == cruise_id)
            .first()
        )
        now = datetime.now(timezone.utc)
        if existing:
            existing.searched_at = now
            existing.source = source
        else:
            db.add(CruiseSearchEvent(user_id=user_id, cruise_id=cruise_id, source=source, searched_at=now))
        db.commit()
    except Exception:
        logger.exception("log_cruise_search failed (user_id=%s, cruise_id=%s)", user_id, cruise_id)
        try:
            db.rollback()
        except Exception:
            pass


# ── The 7 scenarios ──────────────────────────────────────────────────────────

def notify_departure_reminder(db: Session, booking) -> bool:
    """
    Rule 1 — departure countdown, fired every 8h during the last 2 days before
    departure. The eligibility check (which bookings are due, and the 8h
    spacing) lives in the recurring background job in main.py, matching how
    every other scheduled job in this codebase keeps its own query inline;
    this function only sends and stamps last_departure_reminder_at so the job
    doesn't re-fire for the same booking on its next tick.
    """
    if not booking.user_id:
        return False  # guest booking — no account, nothing to push to
    cruise_name = booking.cruise_name or "your cruise"
    notif = send_to_user(
        db, booking.user_id,
        type="departure_reminder",
        title=f"⏰ {cruise_name} departs soon!",
        body=(
            f"Your booking {booking.booking_reference} departs on "
            f"{booking.departure_date or 'your travel date'}. Have your e-ticket ready and enjoy the voyage!"
        ),
        url=booking_page(booking.booking_reference),
        reference=booking.booking_reference,
        booking_id=booking.id,
        cruise_id=booking.cruise_id,
    )
    if notif:
        booking.last_departure_reminder_at = datetime.now(timezone.utc)
        db.commit()
    return bool(notif)


def notify_booking_confirmed(db: Session, booking) -> bool:
    """Rule 4 — pending booking finishes confirming (payment/wallet clears)."""
    if not booking.user_id:
        return False
    cruise_name = booking.cruise_name or "your cruise"
    notif = send_to_user(
        db, booking.user_id,
        type="booking_confirmed",
        title="✅ Booking Confirmed!",
        body=f"Great news — your booking {booking.booking_reference} for {cruise_name} is confirmed. Bon voyage!",
        url=booking_page(booking.booking_reference),
        reference=booking.booking_reference,
        booking_id=booking.id,
        cruise_id=booking.cruise_id,
    )
    return bool(notif)


def notify_booking_cancelled(db: Session, booking) -> bool:
    """The admin cancelled the traveler's booking (Bookings → status
    "Cancelled"). A traveler's own cancellation is acknowledged by
    notify_cancellation_requested instead, so it never gets two pushes."""
    if not booking.user_id:
        return False
    cruise_name = booking.cruise_name or "your cruise"
    notif = send_to_user(
        db, booking.user_id,
        type="booking_cancelled",
        title="❌ Booking Cancelled",
        body=f"Your booking {booking.booking_reference} for {cruise_name} has been cancelled. Contact support if you have any questions.",
        url=booking_page(booking.booking_reference),
        reference=booking.booking_reference,
        booking_id=booking.id,
        cruise_id=booking.cruise_id,
    )
    return bool(notif)


def notify_cancellation_requested(db: Session, booking, refund_amount: float = None) -> bool:
    """
    Rule 2 (start of the lifecycle) — the traveler's cancellation request was
    received and a Refund record opened (booking_refund_service already
    computes the tiered-policy eligible amount right at request time, before
    an admin ever touches it) — acknowledge it immediately rather than leaving
    the traveler wondering whether the request went through at all.
    """
    if not booking.user_id:
        return False
    cruise_name = booking.cruise_name or "your cruise"
    if refund_amount:
        detail = f"Estimated refund: ${refund_amount:,.2f}, based on our cancellation policy."
    else:
        detail = "Based on our cancellation policy, this booking isn't eligible for a refund."
    notif = send_to_user(
        db, booking.user_id,
        type="cancellation_requested",
        title="📝 Cancellation Request Received",
        body=f"We've received your cancellation for {cruise_name} (Booking {booking.booking_reference}). {detail} We'll notify you once it's processed.",
        url=booking_page(booking.booking_reference, refund=True),
        reference=booking.booking_reference,
        booking_id=booking.id,
        cruise_id=booking.cruise_id,
    )
    return bool(notif)


def notify_refund_completed(db: Session, booking, refund_amount: float = None) -> bool:
    """
    Rule 2 (end of the lifecycle) — an admin has finished processing the
    refund. Two genuinely different outcomes share this one event, so the
    wording branches on the actual amount rather than always claiming money
    moved: a booking cancelled close to departure can legitimately be
    approved with a $0 refund under the tiered policy (see
    _refund_percentage in booking_refund_service.py) — "$0.00 has been
    refunded" would read as a broken promise, not a policy outcome.
    """
    if not booking.user_id:
        return False
    cruise_name = booking.cruise_name or "your cruise"
    if refund_amount and refund_amount > 0:
        title = "💸 Refund Completed"
        body = f"${refund_amount:,.2f} has been refunded for {cruise_name} (Booking {booking.booking_reference})."
    else:
        title = "✅ Cancellation Completed"
        body = (
            f"Your cancellation for {cruise_name} (Booking {booking.booking_reference}) has been processed. "
            "Based on our refund policy, this booking wasn't eligible for a refund."
        )
    notif = send_to_user(
        db, booking.user_id,
        type="refund_completed",
        title=title,
        body=body,
        url=booking_page(booking.booking_reference, refund=True),
        reference=booking.booking_reference,
        booking_id=booking.id,
        cruise_id=booking.cruise_id,
    )
    return bool(notif)


def notify_refund_rejected(db: Session, booking) -> bool:
    """Rule 2 (alternate ending) — an admin rejected the refund request
    outright (distinct from approving it at $0 under policy — see
    notify_refund_completed above). The traveler still deserves closure
    rather than silence."""
    if not booking.user_id:
        return False
    cruise_name = booking.cruise_name or "your cruise"
    notif = send_to_user(
        db, booking.user_id,
        type="refund_rejected",
        title="❌ Refund Request Rejected",
        body=f"Your refund request for {cruise_name} (Booking {booking.booking_reference}) was not approved. Contact support for details.",
        url=booking_page(booking.booking_reference, refund=True),
        reference=booking.booking_reference,
        booking_id=booking.id,
        cruise_id=booking.cruise_id,
    )
    return bool(notif)


def notify_new_cruise(db: Session, cruise) -> int:
    """Rule 3 — a cruise goes live; every existing traveler is told, not just
    the ones who might be interested (there's no search history to target
    against yet — it didn't exist before this listing did).
    Live means: the admin adds it as Active, approves a partner's new Active
    cruise, or switches it from Inactive to Active. Announced once per cruise —
    pausing it and making it Active again doesn't tell everyone a second time."""
    try:
        if db.query(PushNotification.id).filter(
            PushNotification.type == "new_cruise", PushNotification.cruise_id == cruise.id,
        ).first():
            return 0
    except Exception:
        logger.exception("push_service.notify_new_cruise: couldn't check earlier announcements")
        return 0
    return broadcast_to_travelers(
        db,
        type="new_cruise",
        title="🚢 New Cruise Added!",
        body=f"{cruise.cruiseName} is now available on iCruise Egypt — explore it and book your spot.",
        icon_url=_first_cruise_image(cruise),
        url=cruise_page(cruise.id),
        reference=str(cruise.id),
        cruise_id=cruise.id,
    )


def notify_support_ticket_resolved(db: Session, ticket) -> bool:
    """Rule 5 — the traveler's own support ticket is closed by admin/partner."""
    if not ticket.traveler_id:
        return False
    note = (ticket.resolution_notes or "").strip()
    rejected = (getattr(ticket, "resolution_type", None) or "").strip().lower().startswith("reject")
    if rejected:
        title, body = "🎫 Support Ticket Closed", f"Your ticket {ticket.ticket_id} has been closed."
    else:
        title, body = "🎫 Support Ticket Resolved", f"Your ticket {ticket.ticket_id} has been resolved."
    if note:
        body += f" {note[:150]}"
    notif = send_to_user(
        db, ticket.traveler_id,
        type="support_ticket_resolved",
        title=title,
        body=body,
        # travelers have no ticket page — their dashboard (with its support chat)
        url=TRAVELER_DASHBOARD,
        reference=ticket.ticket_id,
        support_ticket_id=ticket.id,
    )
    return bool(notif)


@contextmanager
def _one_at_a_time(db: Session, key: str):
    """Only one process at a time runs the block for this key — a Postgres
    advisory lock held on its own connection (the session commits once per
    traveler inside the block, which would end a transaction-scoped lock).
    Other databases (the SQLite test setups) run it without a lock."""
    bind = db.get_bind()
    if bind.dialect.name != "postgresql":
        yield
        return
    conn = bind.connect()
    try:
        conn.execute(text("SELECT pg_advisory_lock(hashtext(:k))"), {"k": key})
        try:
            yield
        finally:
            conn.execute(text("SELECT pg_advisory_unlock(hashtext(:k))"), {"k": key})
    finally:
        conn.close()


def notify_price_change(db: Session, cruise, *, kind: str, detail: str, period_key: str) -> int:
    """
    Rule 6 — a price override or discount is ACTIVE for a cruise right now.
    Targets ONLY travelers who've shown real interest in THIS cruise —
    deliberately never a broadcast — from either of two signals:
      - Searched/viewed it (CruiseSearchEvent) within the last
        SEARCH_INTEREST_WINDOW_DAYS days — see log_cruise_search.
      - Saved it as a favorite (SavedCruise) — no time window, since a saved
        cruise is a standing signal of interest for as long as it stays
        saved, not a one-off click that should decay.
    A traveler matching either counts once (the two sets are unioned).

    Deliberately callable repeatedly for the SAME active period (the hourly
    safety-net job in main.py does exactly this) rather than gated by a single
    one-shot flag on the override/discount row. That one-shot gate was the
    actual bug: it marked a period "handled" the moment it was FIRST checked,
    even if zero travelers had shown interest yet — so anyone who searched or
    saved the cruise afterward, while the period was still active, could
    never be notified at all. Calling this every time instead, with
    per-traveler dedup below, means someone who searches or saves it later
    still gets caught on the next check, while someone already notified never
    gets a duplicate.

    kind: "override" | "discount" — wording only.
    detail: pre-formatted human sentence fragment, e.g. "Now $1,200 (was $1,500)."
    period_key: identifies this SPECIFIC promotional period (e.g.
        "override:{id}" / "discount:{id}") — the per-traveler dedup key, so a
        later, genuinely different override/discount on the same cruise still
        notifies everyone fresh instead of being silently skipped forever.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=SEARCH_INTEREST_WINDOW_DAYS)
    searched_user_ids = {
        row[0] for row in
        db.query(CruiseSearchEvent.user_id)
        .filter(CruiseSearchEvent.cruise_id == cruise.id, CruiseSearchEvent.searched_at >= cutoff)
        .distinct()
        .all()
    }
    saved_user_ids = {
        row[0] for row in
        db.query(SavedCruise.user_id)
        .filter(SavedCruise.cruise_id == cruise.id)
        .distinct()
        .all()
    }
    interested_user_ids = list(searched_user_ids | saved_user_ids)
    if not interested_user_ids:
        return 0

    reference = f"cruise:{cruise.id}:{period_key}"
    # Who's already been told, and the sends, happen under one lock per event:
    # otherwise two servers on the same database (a local one next to Docker,
    # or several workers) checking at the same moment could both see "not yet
    # notified" and both send — every traveler got it twice.
    with _one_at_a_time(db, reference):
        return _send_price_change(db, cruise, kind, detail, reference, interested_user_ids)


def _send_price_change(db: Session, cruise, kind: str, detail: str, reference: str, interested_user_ids: list) -> int:
    already_notified_ids = {
        row[0] for row in
        db.query(PushNotification.user_id)
        .filter(
            PushNotification.type == "price_update",
            PushNotification.reference == reference,
            PushNotification.user_id.in_(interested_user_ids),
        )
        .distinct()
        .all()
    }

    title = "🎉 Discount Available!" if kind == "discount" else "💰 Price Update"
    body = f"{cruise.cruiseName} — {detail} Check it out before it's gone!"
    sent = 0
    for uid in interested_user_ids:
        if uid in already_notified_ids:
            continue
        if send_to_user(
            db, uid,
            type="price_update", title=title, body=body,
            icon_url=_first_cruise_image(cruise),
            url=cruise_page(cruise.id),
            reference=reference,
            cruise_id=cruise.id,
        ):
            sent += 1
    return sent


def notify_saved_cruise_price_change(db: Session, cruise, *, old_price: float, new_price: float) -> int:
    """
    The admin changed a cruise's base price (directly, or by approving a
    partner's edit): tell the travelers who SAVED that cruise — saved only, a
    standing interest, never a broadcast — the cruise card's new price
    (cruise_pricing.traveler_price).
    One push per traveler per change.
    """
    if round(old_price or 0) == round(new_price or 0):
        return 0
    saved_user_ids = [
        row[0] for row in
        db.query(SavedCruise.user_id).filter(SavedCruise.cruise_id == cruise.id).distinct().all()
    ]
    if not saved_user_ids:
        return 0
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    reference = f"cruise:{cruise.id}:base:{round(new_price)}:{stamp}"
    title = "💰 Price Drop!" if new_price < old_price else "💰 Price Update"
    body = f"{cruise.cruiseName} — now ${new_price:,.0f}/person (was ${old_price:,.0f})."
    with _one_at_a_time(db, reference):
        already_notified_ids = {
            row[0] for row in
            db.query(PushNotification.user_id)
            .filter(PushNotification.type == "price_update", PushNotification.reference == reference)
            .distinct()
            .all()
        }
        sent = 0
        for uid in saved_user_ids:
            if uid in already_notified_ids:
                continue
            if send_to_user(
                db, uid,
                type="price_update", title=title, body=body,
                icon_url=_first_cruise_image(cruise),
                url=cruise_page(cruise.id),
                reference=reference,
                cruise_id=cruise.id,
            ):
                sent += 1
        return sent


def notify_password_expiry(db: Session, user, *, stage: str) -> bool:
    """Rule 7 — fired at the exact same moment as the corresponding email
    (see password_expiry_service.deliver).
    stage: "reminder" (warning, TEST 16 h) | "expired" (TEST 24 h, must reset)."""
    if stage == "expired":
        title, body, url = (
            "🔒 Password Expired",
            "Your iCruise Egypt password expired due to inactivity. Reset it to keep using your account.",
            "/forgot-password",
        )
    else:
        title, body, url = (
            "⚠️ Password Expiring Soon",
            "Your iCruise Egypt password will expire soon. Log in now to keep your account active.",
            "/login",
        )
    notif = send_to_user(db, user.id, type="password_expiry", title=title, body=body, url=url, reference=stage)
    return bool(notif)
