"""Child fares a cruise offers (Add/Edit Cruise form, optional):

    free up to age    children up to this age travel free
    offer up to age   older children up to this age get the offer:
    offer             a percentage off their fare (1–99 %) or a fixed
                      amount off it ($, never more than the fare)

The reduction comes off the subtotal before any discount and the 8% tax. Both
booking flows price it the same way in the browser (utils/childFares.js +
utils/bookingPrice.js); the booking-without-AI endpoint charges it here.
"""
import json
import re
from typing import Iterable, Optional

from fastapi import HTTPException

CHILD_AGE_MIN = 1
CHILD_AGE_MAX = 17
ADULT_AGE = 18
OFFER_TYPES = ("percent", "amount")
OFFER_AMOUNT_MAX = 99999

NO_CHILD_FARES = {"free": None, "offer_age": None, "offer_type": None, "offer_value": None}


def parse_child_age(raw, label: str) -> Optional[int]:
    """A form value → an age 1–17, or None when left blank."""
    text = str(raw if raw is not None else "").strip()
    if not text:
        return None
    if not text.isdigit():
        raise HTTPException(status_code=400, detail=f"{label} must be a whole number")
    value = int(text)
    if value < CHILD_AGE_MIN or value > CHILD_AGE_MAX:
        raise HTTPException(status_code=400, detail=f"{label} must be between {CHILD_AGE_MIN} and {CHILD_AGE_MAX}")
    return value


def _offer_value(raw, offer_type: str) -> Optional[float]:
    text = str(raw if raw is not None else "").strip()
    if not text:
        return None
    if offer_type == "percent":
        if not text.isdigit() or not 1 <= int(text) <= 99:
            raise HTTPException(status_code=400, detail="A percentage offer must be a whole number between 1 and 99")
        return float(int(text))
    if not re.fullmatch(r"\d+(\.\d{1,2})?", text) or not 0 < float(text) <= OFFER_AMOUNT_MAX:
        raise HTTPException(status_code=400,
                            detail=f"An amount offer must be more than 0 and at most {OFFER_AMOUNT_MAX:,} (up to 2 decimals)")
    return float(text)


def check_child_fares(free_raw, offer_age_raw, offer_type_raw, offer_value_raw) -> dict:
    """The form's four child-fare values → validated {"free", "offer_age",
    "offer_type", "offer_value"} (each None when not offered)."""
    free = parse_child_age(free_raw, "Free up to age")
    offer_age = parse_child_age(offer_age_raw, "Offer up to age")
    offer_type = str(offer_type_raw or "percent").strip().lower()
    if offer_type not in OFFER_TYPES:
        raise HTTPException(status_code=400, detail="The offer must be a percentage or an amount")
    offer_value = _offer_value(offer_value_raw, offer_type)
    if offer_age is not None and offer_value is None:
        raise HTTPException(status_code=400, detail="Enter the offer for the children up to the offer age")
    if offer_value is not None and offer_age is None:
        raise HTTPException(status_code=400, detail="Enter the age the offer goes up to")
    if free is not None and offer_age is not None and offer_age <= free:
        raise HTTPException(status_code=400, detail="Offer up to age must be more than the free up to age")
    if offer_age is None:
        return {"free": free, "offer_age": None, "offer_type": None, "offer_value": None}
    return {"free": free, "offer_age": offer_age, "offer_type": offer_type, "offer_value": offer_value}


def parse_child_fares(raw) -> Optional[dict]:
    """The form's child_fares field — JSON {"free", "offer_age", "offer_type",
    "offer_value"}, each may be null — → validated fares; None when the field
    wasn't sent. (One JSON field, because an empty form value reads as "not
    sent", so clearing the child fares could never be saved.)"""
    if raw is None:
        return None
    try:
        data = json.loads(raw) if str(raw).strip() else {}
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Child fares must be sent as JSON")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="Child fares must be sent as JSON")
    if "half" in data and "offer_age" not in data:   # the first version: half price
        data = {**data, "offer_age": data.get("half"), "offer_type": "percent",
                "offer_value": 50 if data.get("half") not in (None, "") else None}
    return check_child_fares(data.get("free"), data.get("offer_age"), data.get("offer_type"), data.get("offer_value"))


def fares_of(cruise) -> dict:
    if cruise is None:
        return dict(NO_CHILD_FARES)
    return {
        "free": getattr(cruise, "child_free_max_age", None),
        "offer_age": getattr(cruise, "child_offer_max_age", None),
        "offer_type": getattr(cruise, "child_offer_type", None),
        "offer_value": getattr(cruise, "child_offer_value", None),
    }


def apply_child_fares(cruise, fares: Optional[dict]) -> None:
    """Write validated fares onto the cruise (None = leave them as they are)."""
    if fares is None:
        return
    cruise.child_free_max_age = fares["free"]
    cruise.child_offer_max_age = fares["offer_age"]
    cruise.child_offer_type = fares["offer_type"]
    cruise.child_offer_value = fares["offer_value"]


def request_fields(fares: dict) -> dict:
    """Fares as stored in a partner request's cruise_data."""
    return {
        "child_free_max_age": fares["free"], "child_offer_max_age": fares["offer_age"],
        "child_offer_type": fares["offer_type"], "child_offer_value": fares["offer_value"],
    }


def fares_from_request(data: dict) -> Optional[dict]:
    """Fares a partner request carries (None = the request didn't send them)."""
    if "child_offer_max_age" in data or "child_free_max_age" in data:
        return {"free": data.get("child_free_max_age"), "offer_age": data.get("child_offer_max_age"),
                "offer_type": data.get("child_offer_type"), "offer_value": data.get("child_offer_value")}
    if "child_half_max_age" in data:   # requested before amounts could be entered
        half = data.get("child_half_max_age")
        return {"free": data.get("child_free_max_age"), "offer_age": half,
                "offer_type": "percent" if half is not None else None, "offer_value": 50.0 if half is not None else None}
    return None


def child_fare_fields(cruise) -> dict:
    fares = fares_of(cruise)
    return request_fields(fares)


def _age(value) -> Optional[int]:
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def _has(fares: dict) -> bool:
    return fares.get("free") is not None or fares.get("offer_age") is not None


def child_reduction(age, price_per_person: float, fares: dict) -> float:
    """What comes off one traveler's fare for their age (0 = full fare)."""
    n = _age(age)
    if n is None or not _has(fares):
        return 0.0
    if fares.get("free") is not None and n <= fares["free"]:
        return price_per_person
    if fares.get("offer_age") is not None and n <= fares["offer_age"] and fares.get("offer_value"):
        if fares.get("offer_type") == "amount":
            return min(float(fares["offer_value"]), price_per_person)
        return price_per_person * (float(fares["offer_value"]) / 100)
    return 0.0


def child_fare_discount(price_per_person: float, ages: Iterable, fares: dict) -> dict:
    """{"amount", "free", "offer"}: what the child fares take off the subtotal."""
    amount, free, offer = 0.0, 0, 0
    for age in ages:
        cut = child_reduction(age, price_per_person, fares)
        if not cut:
            continue
        amount += cut
        if cut == price_per_person:
            free += 1
        else:
            offer += 1
    return {"amount": amount, "free": free, "offer": offer}


def check_child_fare_adult(ages: list, fares: dict) -> None:
    """A child fare needs at least one adult (18 or older) on the booking."""
    if not _has(fares):
        return
    child_fare = any(
        (fares.get("free") is not None and (_age(a) is not None and _age(a) <= fares["free"]))
        or (fares.get("offer_age") is not None and (_age(a) is not None and _age(a) <= fares["offer_age"]))
        for a in ages
    )
    if child_fare and not any((_age(a) or 0) >= ADULT_AGE for a in ages):
        raise HTTPException(status_code=400, detail="A child fare needs at least one adult (18 or older) on the booking.")


def _money(value: float) -> str:
    return f"{value:,.2f}".rstrip("0").rstrip(".")


def offer_text(fares: dict, lang: str = "en") -> Optional[str]:
    """"50% off" / "$200 off" (Arabic: "خصم 50%" / "خصم 200$")."""
    if fares.get("offer_value") is None:
        return None
    value = float(fares["offer_value"])
    if fares.get("offer_type") == "amount":
        return f"خصم {_money(value)}$" if lang == "ar" else f"${_money(value)} off"
    return f"خصم {int(value)}%" if lang == "ar" else f"{int(value)}% off"


def child_fare_text(fares: dict, lang: str = "en") -> Optional[str]:
    """"Kids up to 3 sail free · ages 4–12 get 50% off" (Arabic: "الأطفال حتى
    سن 3 مجانًا · من سن 4 إلى 12 بخصم 50%" — "سن N" reads right for every N)."""
    if not _has(fares):
        return None
    free, offer_age = fares.get("free"), fares.get("offer_age")
    offer = offer_text(fares, lang)
    parts = []
    if lang == "ar":
        if free is not None:
            parts.append(f"الأطفال حتى سن {free} مجانًا")
        if offer_age is not None and offer:
            parts.append(f"من سن {free + 1} إلى {offer_age} ب{offer}" if free is not None
                         else f"الأطفال حتى سن {offer_age} ب{offer}")
        return " · ".join(parts)
    if free is not None:
        parts.append(f"Kids up to {free} sail free")
    if offer_age is not None and offer:
        parts.append(f"ages {free + 1}–{offer_age} get {offer}" if free is not None
                     else f"Kids up to {offer_age} get {offer}")
    return " · ".join(parts)


def child_fare_highlight(cruise, lang: str = "en") -> Optional[str]:
    return child_fare_text(fares_of(cruise), lang)
