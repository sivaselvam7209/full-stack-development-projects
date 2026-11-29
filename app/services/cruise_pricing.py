"""
Cruise prices on the traveler side — the one place they come from: cruise
cards, the details page, the booking page and its charge, SeShat AI, and
price-change push notifications.

    base price  = the admin's base price (the price in the admin cruise
                  listing), adjusted by a price override active today
                  (increase / decrease)
    card price  = that base price, struck through when a discount is active,
                  then less the discount: a percentage of it, or a fixed
                  amount — never more than it ("Save $X" on the card image)
    booking     = base price + the chosen cabin per passenger; the discount is
                  taken off the subtotal (see traveler_booking.create_direct_booking
                  and utils/bookingPrice.js on the frontend)

Before this, the cruise card showed only the cheapest cabin and the booking
charge ignored price overrides, so a base-price or override change by the
admin never showed up for travelers.
"""
from datetime import date
from decimal import Decimal
from typing import Optional

from app.models.cruise import Cruise


def effective_base_price(cruise: Cruise, skip_override_id: Optional[int] = None) -> float:
    """Base price with today's active price override applied (`skip_override_id`:
    as if that override weren't there — the price before it took effect)."""
    from app.services.price_override import _calculate_effective_price, _is_window_active
    base = Decimal(str(cruise.base_price or 0))
    active = [o for o in (cruise.price_overrides or [])
              if _is_window_active(o) and o.id != skip_override_id]
    if not active:
        return float(base)
    latest = max(active, key=lambda o: (o.updated_at or o.created_at or 0, o.id or 0))
    return float(_calculate_effective_price(base, latest))


def cheapest_cabin_price(cruise: Cruise) -> float:
    prices = [cab.price for cab in (cruise.cabins or [])
              if cab.price and (cab.status or "Active").lower() != "inactive"]
    return float(min(prices)) if prices else 0.0


def active_discount(cruise: Cruise, today: Optional[date] = None, skip_discount_id: Optional[int] = None) -> tuple:
    """(discount_type, discount_value) — only an active discount within its
    dates counts; a fixed amount wins over a percentage."""
    today = today or date.today()
    for d in (cruise.discounts or []):
        if getattr(d, "status", None) != "active" or d.id == skip_discount_id:
            continue
        if d.start_date and today < d.start_date:
            continue
        if d.end_date and today > d.end_date:
            continue
        if d.discount_amount:
            return "amount", float(d.discount_amount)
        if d.discount:
            return "percent", float(d.discount)
    return None, 0.0


def apply_discount(amount: float, discount_type: Optional[str], discount_value: float) -> float:
    """The discount realized against `amount` (a subtotal or one person's price)."""
    if discount_type == "percent":
        return round(amount * discount_value / 100, 2)
    if discount_type == "amount":
        return min(discount_value, amount)
    return 0.0


def traveler_price(cruise: Cruise, *, skip_override_id: Optional[int] = None,
                   skip_discount_id: Optional[int] = None) -> dict:
    """Everything a cruise card / details page / SeShat shows about price, per
    person. The skip_* ids price it as if that override / discount weren't in
    effect (what it cost the day before one started)."""
    base = effective_base_price(cruise, skip_override_id)
    cabin = cheapest_cabin_price(cruise)
    # A cruise without a base price starts at its cheapest cabin — what booking it costs
    before_discount = base if base > 0 else cabin
    discount_type, discount_value = active_discount(cruise, skip_discount_id=skip_discount_id)
    savings = round(apply_discount(before_discount, discount_type, discount_value))
    return {
        "base_price": base,                                   # with the override
        "list_base_price": float(cruise.base_price or 0),     # as the admin entered it
        "cabin_from": cabin,
        "before_discount": before_discount,                   # struck through on the card
        "savings": savings,                                   # "Save $X" on the card image
        "price": before_discount - savings,                   # the card's price
        "discount_type": discount_type,
        "discount_value": discount_value,
    }
