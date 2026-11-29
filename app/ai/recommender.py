"""AI cruise recommendations: rank the bookable cruises for a traveler by
meaning, not only by exact planner-category matches.

Each cruise's profile (route, ports, itinerary programmes, description, cabin
types, travel styles) and the traveler's request (destination, duration,
budget, travel style) are embedded with the same multilingual E5 model as
SeShat's RAG. A logged-in traveler's history — cruises they booked, rated 4+,
saved or looked at — adds a "taste" vector. The final score blends those
similarities with plain fit checks (destination, budget, duration, travel
style, reviews, popularity), so every pick can be explained.

Hard rules stay with the callers: only active cruises with a bookable sailing
are ever passed in. Off unless AI_RECOMMENDATIONS_ENABLED=true. While the model
is still loading, or if anything fails, rank() returns None and the callers
keep today's rule-based results.
"""
import logging
import os
import re
import threading
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)

# How much each signal counts (sums to 1; without history its share goes to
# the request similarity)
WEIGHTS = {
    "semantic": 0.30, "taste": 0.10, "destination": 0.20, "budget": 0.12,
    "duration": 0.10, "style": 0.08, "rating": 0.05, "popularity": 0.05,
}
MIN_SCORE = 0.35          # a "closest match" must score at least this
_HISTORY = {"booked": 3.0, "rated_high": 3.0, "saved": 2.0, "viewed": 1.0}

_vectors: Dict[int, tuple] = {}     # cruise id → (profile digest, vector)
_vectors_lock = threading.Lock()
_warming = threading.Event()


def enabled() -> bool:
    return os.getenv("AI_RECOMMENDATIONS_ENABLED", "false").lower() in {"true", "1", "yes"}


@dataclass
class Preferences:
    """What the traveler asked for (planner choices, as names and ranges)."""
    destination: str = ""
    duration_label: str = ""
    min_nights: Optional[int] = None
    max_nights: Optional[int] = None
    budget_label: str = ""
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    travel_style: str = ""
    travel_style_id: Optional[int] = None
    request: str = ""     # a traveler's own words (AI chat) — the query as typed

    def empty(self) -> bool:
        return not (self.destination or self.duration_label or self.budget_label or self.travel_style or self.request)

    def text(self) -> str:
        if self.request:
            return self.request
        parts = ["A cruise holiday"]
        if self.destination:
            parts.append(f"to {self.destination}")
        if self.duration_label:
            parts.append(f"for {self.duration_label}")
        if self.budget_label:
            parts.append(f"with a {self.budget_label} budget")
        if self.travel_style:
            parts.append(f"for a {self.travel_style} trip")
        return " ".join(parts) + "."


@dataclass
class Scored:
    cruise: object
    score: float
    price: float
    nights: Optional[int]
    fit: Dict[str, float] = field(default_factory=dict)


def _money(value) -> Optional[float]:
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def preferences_from_ids(db, destination_id=None, duration_id=None, budget_id=None, travel_style_id=None) -> Preferences:
    from app.models.budget_category import BudgetCategory
    from app.models.destination import Destination
    from app.models.duration import Duration
    from app.models.travel_style import TravelStyle

    prefs = Preferences(travel_style_id=travel_style_id)
    if destination_id:
        row = db.get(Destination, destination_id)
        prefs.destination = (row.name or "").strip() if row else ""
    if duration_id:
        row = db.get(Duration, duration_id)
        if row:
            prefs.duration_label = row.category_name or ""
            prefs.min_nights, prefs.max_nights = row.min_nights, row.max_nights
            if row.min_nights and row.max_nights:
                prefs.duration_label = (f"{row.min_nights} nights" if row.min_nights == row.max_nights
                                        else f"{row.min_nights}-{row.max_nights} nights")
    if budget_id:
        row = db.get(BudgetCategory, budget_id)
        if row:
            prefs.budget_label = row.category_name or ""
            prefs.min_price, prefs.max_price = _money(row.min_price), _money(row.max_price)
            if prefs.max_price is None and row.range_price:
                numbers = [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*", row.range_price)]
                if len(numbers) >= 2:
                    prefs.min_price, prefs.max_price = numbers[0], numbers[1]
    if travel_style_id:
        row = db.get(TravelStyle, travel_style_id)
        prefs.travel_style = (row.name or "").strip() if row else ""
    return prefs


def preferences_from_text(message: str, cruises) -> Preferences:
    """A chat request ("a family cruise to Aswan under $1500 for 4 nights"): the
    words drive the AI match; a destination we sail to, a price ceiling and a
    number of nights are also picked out for the fit checks."""
    text = (message or "").strip()
    prefs = Preferences(request=text[:500])
    low = text.lower()
    places = set()
    for cruise in cruises:
        for place in (cruise.Destination, getattr(cruise, "starting_point", None), *_ports(cruise)):
            if place and len(place.strip()) > 2:
                places.add(place.strip())
    for place in sorted(places, key=len, reverse=True):
        if re.search(rf"\b{re.escape(place.lower())}\b", low):
            prefs.destination = place
            break
    ceiling = re.search(r"(?:under|below|less than|max(?:imum)?|up to|within|budget(?: of)?)\s*\$?\s*([\d,]{3,})", low) \
        or re.search(r"\$\s*([\d,]{3,})", low)
    if ceiling:
        prefs.max_price = float(ceiling.group(1).replace(",", ""))
        prefs.budget_label = f"up to ${prefs.max_price:,.0f}"
    nights = re.search(r"(\d{1,2})\s*(nights?|days?)", low)
    if nights:
        count = int(nights.group(1)) - (1 if nights.group(2).startswith("day") else 0)
        prefs.min_nights = prefs.max_nights = max(count, 1)
        prefs.duration_label = f"{prefs.min_nights} nights"
    return prefs


def _days(cruise) -> Optional[int]:
    match = re.search(r"\d+", str(getattr(cruise, "Duration", "") or ""))
    return int(match.group()) if match else None


def _ports(cruise) -> List[str]:
    from app.ai.knowledge import _names
    return _names(getattr(cruise, "cruisePort", None))


def _profile(cruise) -> str:
    """What the cruise is about, for the model (no prices or dates — those change)."""
    from app.ai.knowledge import _itinerary

    days = _days(cruise)
    styles = [s.name for s in (getattr(cruise, "travel_styles", None) or []) if getattr(s, "name", None)]
    cabins = sorted({c.cabin_type for c in (getattr(cruise, "cabins", None) or [])
                     if getattr(c, "cabin_type", None) and (c.status or "Active").lower() != "inactive"})
    lines = [f"Cruise: {cruise.cruiseName}"]
    route = " → ".join(p for p in (getattr(cruise, "starting_point", None), cruise.Destination) if p)
    if route:
        lines.append(f"Route: {route}")
    if days:
        lines.append(f"Duration: {days} days")
    ports = _ports(cruise)
    if ports:
        lines.append("Ports: " + ", ".join(ports))
    stops = _itinerary(getattr(cruise, "itinerary", None))
    if stops:
        lines.append("Itinerary: " + "; ".join(stops))
    if styles:
        lines.append("Travel styles: " + ", ".join(styles))
    if cabins:
        lines.append("Cabins: " + ", ".join(cabins))
    lines.append(f"Description: {cruise.Description or ''}")
    return "\n".join(lines)


def _vectors_for(embedder, cruises) -> dict:
    """Profile vectors, re-embedded only when a cruise's profile changed."""
    import hashlib
    import numpy as np

    wanted, missing = {}, []
    with _vectors_lock:
        for cruise in cruises:
            text = _profile(cruise)
            digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
            cached = _vectors.get(cruise.id)
            if cached and cached[0] == digest:
                wanted[cruise.id] = cached[1]
            else:
                missing.append((cruise.id, digest, text))
    if missing:
        fresh = embedder.passages([text for _, _, text in missing])
        with _vectors_lock:
            for (cruise_id, digest, _), vector in zip(missing, fresh):
                array = np.asarray(vector, dtype="float32")
                _vectors[cruise_id] = (digest, array)
                wanted[cruise_id] = array
    return wanted


def _history(db, user_id) -> Dict[int, float]:
    """{cruise id: weight} from what the traveler booked, rated well, saved or viewed."""
    if not user_id:
        return {}
    from app.models.booking import Booking
    from app.models.cruise_search_event import CruiseSearchEvent
    from app.models.rating import Rating
    from app.models.saved_cruise import SavedCruise

    weights = defaultdict(float)
    for (cruise_id,) in db.query(Booking.cruise_id).filter(
            Booking.user_id == user_id, Booking.booking_status == "confirmed", Booking.cruise_id.isnot(None)):
        weights[cruise_id] += _HISTORY["booked"]
    for cruise_id, stars in db.query(Rating.cruise_id, Rating.overall_rating).filter(Rating.user_id == user_id):
        if stars is not None and stars >= 4:
            weights[cruise_id] += _HISTORY["rated_high"]
        elif stars is not None and stars <= 2:
            weights[cruise_id] -= _HISTORY["rated_high"]   # not their taste
    for (cruise_id,) in db.query(SavedCruise.cruise_id).filter(SavedCruise.user_id == user_id):
        weights[cruise_id] += _HISTORY["saved"]
    for (cruise_id,) in db.query(CruiseSearchEvent.cruise_id).filter(CruiseSearchEvent.user_id == user_id):
        weights[cruise_id] += _HISTORY["viewed"]
    return {cruise_id: w for cruise_id, w in weights.items() if w > 0}


def _style_ids(db, cruises) -> Dict[int, set]:
    """Travel styles per cruise: its own tags plus the planner mappings it appears in."""
    from sqlalchemy import func
    from app.models.cruise_mapping import CruiseMapping

    result = {c.id: {s.id for s in (getattr(c, "travel_styles", None) or [])} for c in cruises}
    rows = db.query(CruiseMapping.cruise_id, CruiseMapping.cruise_name, CruiseMapping.travel_style_id).filter(
        CruiseMapping.is_active == True).all()   # noqa: E712
    by_master, by_name = defaultdict(set), defaultdict(set)
    for master_id, name, style_id in rows:
        by_master[master_id].add(style_id)
        if name:
            by_name[name.strip().lower()].add(style_id)
    for c in cruises:
        result[c.id] |= by_master.get(getattr(c, "cruise_master_id", None), set())
        result[c.id] |= by_name.get((c.cruiseName or "").strip().lower(), set())
    return result


def _budget_fit(price, prefs) -> float:
    if not price or (prefs.min_price is None and prefs.max_price is None):
        return 0.5
    if prefs.max_price and price > prefs.max_price:
        return max(0.0, 1.0 - (price - prefs.max_price) / prefs.max_price)
    if prefs.min_price and price < prefs.min_price:
        return 0.8          # cheaper than asked: still a fair suggestion
    return 1.0


def _duration_fit(nights, prefs) -> float:
    if nights is None or prefs.min_nights is None or prefs.max_nights is None:
        return 0.5
    if prefs.min_nights <= nights <= prefs.max_nights:
        return 1.0
    gap = prefs.min_nights - nights if nights < prefs.min_nights else nights - prefs.max_nights
    return max(0.0, 1.0 - gap / max(prefs.max_nights, 1))


def _destination_fit(cruise, prefs) -> float:
    wanted = prefs.destination.strip().lower()
    if not wanted:
        return 0.5
    places = [cruise.Destination, getattr(cruise, "starting_point", None), *_ports(cruise)]
    return 1.0 if any(p and (wanted in p.lower() or p.lower() in wanted) for p in places) else 0.0


def _spread(values: Dict[int, float]) -> Dict[int, float]:
    """Min-max scale to 0..1 (E5 similarities sit in a narrow band)."""
    if not values:
        return {}
    low, high = min(values.values()), max(values.values())
    if high - low < 1e-6:
        return {k: 1.0 for k in values}
    return {k: (v - low) / (high - low) for k, v in values.items()}


def model_ready() -> bool:
    from app.ai import embeddings
    return embeddings.loaded()


def warm_up():
    """Load the model in the background so recommendations never wait for it."""
    if _warming.is_set() or model_ready():
        return
    _warming.set()

    def run():
        try:
            from app.ai.config import RagSettings
            from app.ai.embeddings import get_embedder
            get_embedder(RagSettings.from_env())
        except Exception as error:
            logger.warning("ai_recommend_warm_up_failed error_type=%s", type(error).__name__)
        finally:
            _warming.clear()

    threading.Thread(target=run, name="ai-recommend-warm-up", daemon=True).start()


def rank(db, cruises, prefs: Preferences, user_id=None) -> Optional[List[Scored]]:
    """The cruises, best first, or None (off, model still loading, or an error)."""
    cruises = list(cruises)
    if not enabled() or not cruises:
        return None
    if not model_ready():
        warm_up()
        logger.info("ai_recommend_skip reason=model_loading")
        return None
    try:
        import numpy as np
        from app.ai.config import RagSettings
        from app.ai.embeddings import get_embedder
        from app.models.booking import Booking
        from app.models.cruise import Cruise
        from app.services.cruise_pricing import traveler_price
        from app.services.cruise_ratings import rating_stats
        from sqlalchemy import func

        embedder = get_embedder(RagSettings.from_env())
        history = _history(db, user_id)
        known = {c.id: c for c in cruises}
        extra = [c for c in db.query(Cruise).filter(Cruise.id.in_([i for i in history if i not in known]),
                                                    Cruise.is_deleted == False).all()] if history else []   # noqa: E712
        vectors = _vectors_for(embedder, cruises + extra)
        query = np.asarray(embedder.query(prefs.text()), dtype="float32")
        semantic = _spread({c.id: float(vectors[c.id] @ query) for c in cruises})
        taste = {}
        if history:
            weighted = [vectors[i] * w for i, w in history.items() if i in vectors]
            if weighted:
                profile = np.sum(weighted, axis=0)
                norm = float(np.linalg.norm(profile))
                if norm > 0:
                    profile = profile / norm
                    taste = _spread({c.id: float(vectors[c.id] @ profile) for c in cruises})
        ratings = rating_stats(db, known)
        bookings = dict(db.query(Booking.cruise_id, func.count(Booking.id)).filter(
            Booking.cruise_id.in_(list(known)), Booking.booking_status == "confirmed").group_by(Booking.cruise_id).all())
        most_booked = max(bookings.values(), default=0) or 1
        styles = _style_ids(db, cruises)
        weights = dict(WEIGHTS)
        if not taste:
            weights["semantic"] += weights.pop("taste")

        scored = []
        for c in cruises:
            price = float(traveler_price(c)["price"] or 0)
            days = _days(c)
            nights = days - 1 if days and days > 1 else days
            average, reviews = ratings.get(c.id, (None, 0))
            fit = {
                "semantic": semantic.get(c.id, 0.0),
                "taste": taste.get(c.id, 0.0),
                "destination": _destination_fit(c, prefs),
                "budget": _budget_fit(price, prefs),
                "duration": _duration_fit(nights, prefs),
                "style": (1.0 if prefs.travel_style_id in styles.get(c.id, set()) else 0.0) if prefs.travel_style_id else 0.5,
                "rating": (average / 5.0) if reviews else 0.6,
                "popularity": bookings.get(c.id, 0) / most_booked,
            }
            total = sum(weights[k] * fit[k] for k in weights)
            scored.append(Scored(c, round(total, 4), price, nights, fit))
        scored.sort(key=lambda s: s.score, reverse=True)
        logger.info("ai_recommend_ranked candidates=%s personal=%s", len(scored), bool(taste))
        return scored
    except Exception as error:
        logger.warning("ai_recommend_skip error_type=%s", type(error).__name__)
        return None


def similar_to(anchor, candidates) -> Optional[List]:
    """Candidates most like the anchor cruise (by profile), best first."""
    candidates = list(candidates)
    if not enabled() or not candidates or not model_ready():
        return None
    try:
        from app.ai.config import RagSettings
        from app.ai.embeddings import get_embedder

        vectors = _vectors_for(get_embedder(RagSettings.from_env()), [anchor, *candidates])
        return sorted(candidates, key=lambda c: float(vectors[c.id] @ vectors[anchor.id]), reverse=True)
    except Exception as error:
        logger.warning("ai_recommend_similar_skip error_type=%s", type(error).__name__)
        return None


def match_note(scored: Scored, prefs: Preferences) -> Optional[str]:
    """How a closest match differs from what was asked (None when it fits)."""
    parts = []
    if prefs.max_price and scored.price > prefs.max_price:
        parts.append(f"about ${scored.price - prefs.max_price:,.0f} above your budget")
    if scored.fit.get("duration", 1.0) < 1.0 and scored.nights is not None and prefs.min_nights is not None:
        wanted = (f"{prefs.min_nights}" if prefs.min_nights == prefs.max_nights
                  else f"{prefs.min_nights}-{prefs.max_nights}")
        parts.append(f"{scored.nights} nights instead of {wanted}")
    if scored.fit.get("destination", 1.0) == 0.0 and prefs.destination:
        parts.append(f"sails to {scored.cruise.Destination} rather than {prefs.destination}")
    if scored.fit.get("style", 1.0) == 0.0 and prefs.travel_style:
        parts.append(f"not tagged {prefs.travel_style}")
    return ("Closest match: " + "; ".join(parts) + ".") if parts else None


def describe(scored: Scored, prefs: Preferences) -> str:
    """One honest line for a pick: what fits, and how a closest match differs."""
    note = match_note(scored, prefs)
    if note:
        return note
    fits = []
    if scored.fit.get("destination") == 1.0 and prefs.destination:
        fits.append(prefs.destination)
    if scored.fit.get("style") == 1.0 and prefs.travel_style:
        fits.append(f"your {prefs.travel_style} style")
    if scored.fit.get("budget") == 1.0 and prefs.budget_label:
        fits.append("your budget")
    return ("Matches " + ", ".join(fits) + ".") if fits else "Recommended for your preferences."


__all__ = ["enabled", "Preferences", "Scored", "preferences_from_ids", "preferences_from_text", "rank", "similar_to",
           "match_note", "describe", "model_ready", "warm_up", "MIN_SCORE"]
