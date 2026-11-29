"""
"Cheaper cruise to your destination" push notifications.

A traveler saved cruise X (destination D, card price P). When ANOTHER cruise
to D becomes available at P or less — a new cruise the admin creates (or a
partner's new cruise the admin approves), or an existing cruise to D that cost
more than P until an admin price change (base price, price override, discount,
or it went live / moved to D) — the traveler gets one push about it.

Prices are the card price travelers see (cruise_pricing.traveler_price):
base price ± today's override, less the active discount, compared in whole
dollars, so "same price" means the same figure on both cards.

Only a crossing notifies: a cruise that already cost the same or less than the
saved one doesn't alert again when it gets cheaper still — the traveler was
told when it first became the better deal (or could already see it was).
"""
import logging
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.push_notification import PushNotification
from app.models.saved_cruise import SavedCruise
from app.services.cruise_pricing import traveler_price

logger = logging.getLogger(__name__)

PUSH_TYPE = "similar_cruise"


def _destination_key(destination: Optional[str]) -> Optional[str]:
    key = " ".join((destination or "").split()).lower()
    return key or None


def _is_listed(cruise: Optional[Cruise]) -> bool:
    return bool(cruise) and not cruise.is_deleted and cruise.Status == CruiseStatusEnum.ACTIVE


def listing_snapshot(cruise: Optional[Cruise], **price_kwargs) -> tuple:
    """(destination, card price) as travelers see the cruise right now — or
    (destination, None) while it isn't listed. Taken before an admin change and
    passed to notify_cheaper_alternative after it. `price_kwargs` go to
    traveler_price (skip_override_id / skip_discount_id)."""
    if cruise is None:
        return (None, None)
    price = traveler_price(cruise, **price_kwargs)["price"] if _is_listed(cruise) else None
    return (_destination_key(cruise.Destination), round(price) if price else None)


def notify_cheaper_alternative(db: Session, cruise: Cruise, before: tuple = (None, None)) -> int:
    """`cruise` was just created or had its price / status / destination
    changed; `before` is its listing_snapshot from before the change
    ((None, None) for a brand-new cruise). Pushes to travelers who saved
    another cruise to the same destination that now costs the same or more.
    Best-effort: never raises. Returns how many travelers were notified."""
    try:
        return _notify(db, cruise, before)
    except Exception:
        logger.exception("Cheaper-alternative push failed for cruise %s", getattr(cruise, "id", None))
        return 0


def _notify(db: Session, cruise: Cruise, before: tuple) -> int:
    from app.services.push_service import _first_cruise_image, _one_at_a_time, cruise_page, send_to_user

    db.refresh(cruise)
    destination, new_price = listing_snapshot(cruise)
    if not destination or not new_price:
        return 0
    old_destination, old_price = before or (None, None)
    if old_destination != destination:
        old_price = None   # new to this destination: nothing to compare with

    saved = (
        db.query(SavedCruise.user_id, Cruise)
        .join(Cruise, Cruise.id == SavedCruise.cruise_id)
        .filter(
            Cruise.id != cruise.id,
            Cruise.is_deleted == False,  # noqa: E712
            Cruise.Status == CruiseStatusEnum.ACTIVE,
            func.lower(func.trim(Cruise.Destination)) == destination,
        )
        .all()
    )
    if not saved:
        return 0
    # Travelers who saved this cruise itself already follow it
    following = {uid for (uid,) in db.query(SavedCruise.user_id).filter(SavedCruise.cruise_id == cruise.id)}

    saved_prices = {}
    best_for = {}   # traveler → (their saved cruise, its price): the cheapest one still ≥ the new price
    for user_id, saved_cruise in saved:
        if user_id in following:
            continue
        if saved_cruise.id not in saved_prices:
            saved_prices[saved_cruise.id] = listing_snapshot(saved_cruise)[1]
        saved_price = saved_prices[saved_cruise.id]
        if not saved_price or new_price > saved_price:
            continue                              # still dearer than what they saved
        if old_price is not None and old_price <= saved_price:
            continue                              # it already was the same or cheaper
        if user_id not in best_for or saved_price < best_for[user_id][1]:
            best_for[user_id] = (saved_cruise, saved_price)
    if not best_for:
        return 0

    place = " ".join((cruise.Destination or "").split())
    if place == place.lower():
        place = place.title()   # "vizag" → "Vizag" in the title
    reference = f"similar:{cruise.id}:{new_price}"
    sent = 0
    with _one_at_a_time(db, reference):
        already = {
            uid for (uid,) in db.query(PushNotification.user_id)
            .filter(PushNotification.type == PUSH_TYPE, PushNotification.reference == reference)
        }
        for user_id, (saved_cruise, saved_price) in best_for.items():
            if user_id in already:
                continue
            if new_price < saved_price:
                title = f"💡 Cheaper cruise to {place}"
                body = (f"{cruise.cruiseName} — ${new_price:,.0f}/person, "
                        f"less than {saved_cruise.cruiseName} you saved (${saved_price:,.0f}).")
            else:
                title = f"💡 Another cruise to {place}"
                body = (f"{cruise.cruiseName} — ${new_price:,.0f}/person, "
                        f"the same price as {saved_cruise.cruiseName} you saved.")
            if send_to_user(
                db, user_id,
                type=PUSH_TYPE, title=title, body=body,
                icon_url=_first_cruise_image(cruise),
                url=cruise_page(cruise.id),
                reference=reference,
                cruise_id=cruise.id,
            ):
                sent += 1
    if sent:
        logger.info("Cheaper-alternative push for cruise %s sent to %d traveler(s)", cruise.id, sent)
    return sent
