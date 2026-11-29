"""
Sprint 4 – Recommendation Engine API
  GET  /recommendations/popular  → 3 sections (recommended / similar / trending)
  PATCH /recommendations/cruises/{id}/tag → admin sets recommendation_tag
"""
import re
from app.services.child_fares import child_fare_highlight
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.db.session import get_db
from app.core.dependencies import get_optional_traveler
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.budget_category import BudgetCategory
from app.models.cruise_master import CruiseMaster
from app.models.cruise_mapping import CruiseMapping

from app.services.cruise_schedule import has_bookable_sailing, traveler_dates, upcoming_clause  # noqa: E402
from app.services.cruise_ratings import cruise_rating  # noqa: E402

router = APIRouter(prefix="/recommendations", tags=["Recommendations"])

RECOMMENDATION_TAGS = ["Featured", "Promotional", "High Priority"]


@router.on_event("startup")
def _ai_recommendations_warm_up():
    # Load the AI recommendation model in the background (only when enabled)
    try:
        from app.ai import recommender
        if recommender.enabled():
            recommender.warm_up()
    except Exception as error:   # e.g. the AI libraries aren't installed
        print(f"AI recommendations warm-up skipped: {type(error).__name__}")


# ── Helpers ───────────────────────────────────────────────────────────────────

def _parse_nights(duration_str: Optional[str]) -> Optional[int]:
    if not duration_str:
        return None
    m = re.search(r"(\d+)", str(duration_str))
    return int(m.group(1)) if m else None


def _resolve_budget(cruise: Cruise, db: Session) -> dict:
    """Return dict with price (formatted string) and label (category name)."""
    result = {"price": "", "label": ""}
    if not cruise.budget_category_id:
        if cruise.base_price:
            result["price"] = f"${int(cruise.base_price):,}"
            result["label"] = f"${int(cruise.base_price):,}"
        return result
    try:
        bc = db.query(BudgetCategory).filter(
            BudgetCategory.id == cruise.budget_category_id
        ).first()
        if not bc:
            return result
        result["label"] = bc.category_name or ""
        # 1. Stored range string
        if bc.range_price and bc.range_price.strip():
            result["price"] = bc.range_price.strip()
            return result
        # 2. Build from min/max_price (stored as Decimal)
        mn = float(bc.min_price) if bc.min_price is not None else None
        mx = float(bc.max_price) if bc.max_price is not None else None
        if mn is not None and mx is not None and mx > 0:
            result["price"] = f"${int(mn):,} – ${int(mx):,}"
        elif mx is not None and mx > 0:
            result["price"] = f"Up to ${int(mx):,}"
        elif mn is not None and mn > 0:
            result["price"] = f"From ${int(mn):,}"
        # 3. Fallback: base_price from cruise row
        if not result["price"] and cruise.base_price:
            result["price"] = f"${int(cruise.base_price):,}"
    except Exception:
        pass
    return result


def _resolve_price(cruise: Cruise, db: Session) -> str:
    b = _resolve_budget(cruise, db)
    return b["price"] or b["label"] or "—"




def _style_tag(cruise: Cruise, db: Session = None) -> tuple:
    """Returns (tag, tag_ar)."""
    # Priority 1: direct travel_styles relationship on the cruise
    try:
        if cruise.travel_styles:
            ts = cruise.travel_styles[0]
            return ts.name, (ts.name_ar or "")
    except Exception:
        pass

    name = ""
    if db:
        # Priority 2: lookup via cruise_master_id FK
        if cruise.cruise_master_id:
            try:
                mapping = db.query(CruiseMapping).filter(
                    CruiseMapping.cruise_id == cruise.cruise_master_id,
                    CruiseMapping.is_active == True,
                ).first()
                if mapping and getattr(mapping, "travel_style_name", None):
                    name = mapping.travel_style_name
            except Exception:
                pass

        # Priority 3: lookup by cruise name in cruise_mappings (handles missing cruise_master_id)
        if not name and cruise.cruiseName:
            try:
                mapping = db.query(CruiseMapping).filter(
                    func.lower(func.trim(CruiseMapping.cruise_name)) == cruise.cruiseName.strip().lower(),
                    CruiseMapping.is_active == True,
                ).first()
                if mapping and getattr(mapping, "travel_style_name", None):
                    name = mapping.travel_style_name
            except Exception:
                pass

        # Mapping rows only store the plain English travel_style_name — look up
        # its Arabic counterpart by name so priority 2/3 also translate.
        if name:
            try:
                from app.models.travel_style import TravelStyle
                ts = db.query(TravelStyle).filter(
                    func.lower(TravelStyle.name) == name.strip().lower()
                ).first()
                if ts:
                    return name, (ts.name_ar or "")
            except Exception:
                pass

    return name, ""


def _booking_count(cruise: Cruise, db: Session = None, budget_range: str = None) -> int:
    """
    Count CONFIRMED bookings for a cruise.
    If budget_range is given, prefer bookings that match that budget_range;
    fall back to total confirmed count when no budget-tagged bookings exist yet.
    """
    try:
        from app.models.booking import Booking
        from sqlalchemy import func as _func

        base = db.query(_func.count(Booking.id)).filter(
            Booking.cruise_id == cruise.id,
            Booking.booking_status == "confirmed",
        )

        if budget_range and db:
            budget_count = base.filter(
                Booking.budget_range == budget_range
            ).scalar() or 0
            # Return budget-specific count when data exists, else fall back to total
            if budget_count > 0:
                return budget_count

        return base.scalar() or 0
    except Exception:
        try:
            return len(cruise.bookings) if cruise.bookings else 0
        except Exception:
            return 0


def _resolve_cruise_name(cruise: Cruise, db: Session) -> str:
    """Use the cruise's own name from the listing — never the cruise_master/port name."""
    return cruise.cruiseName or ""


def _cruise_card(
    cruise: Cruise,
    db: Session,
    badge: Optional[str] = None,
    show_rating: bool = False,
    fallback_budget_id: Optional[int] = None,
) -> Dict[str, Any]:
    nights = _parse_nights(cruise.Duration)

    # Cruise name: prefer cruise_master (canonical) linked via cruise mapping
    display_name = _resolve_cruise_name(cruise, db)

    # Resolve price: cruise's own budget → session budget → base_price
    budget = _resolve_budget(cruise, db)
    if not budget["price"] and not budget["label"] and fallback_budget_id:
        try:
            bc = db.query(BudgetCategory).filter(BudgetCategory.id == fallback_budget_id).first()
            if bc:
                if bc.range_price:
                    budget["price"] = bc.range_price
                    budget["label"] = bc.category_name or ""
                elif bc.min_price and bc.max_price:
                    budget["price"] = f"${int(float(bc.min_price)):,} – ${int(float(bc.max_price)):,}"
                    budget["label"] = bc.category_name or ""
                elif bc.max_price:
                    budget["price"] = f"Up to ${int(float(bc.max_price)):,}"
                    budget["label"] = bc.category_name or ""
                elif bc.category_name:
                    budget["label"] = bc.category_name
        except Exception:
            pass

    image = None
    try:
        if cruise.images:
            image = cruise.images[0].image_url
    except Exception:
        pass

    tag, tag_ar = _style_tag(cruise, db)

    card: Dict[str, Any] = {
        "id":               cruise.id,
        "name":             display_name,
        "name_ar":          cruise.cruiseName_ar or "",
        "destination":      cruise.Destination,
        "destination_ar":   cruise.Destination_ar or "",
        "nights":           nights,
        "price":            budget["price"],
        "base_price":       float(cruise.base_price) if cruise.base_price else None,
        "budget_label":     budget["label"],
        "tag":              tag,
        "tag_ar":           tag_ar,
        "description":      cruise.Description or "",
        "description_ar":   cruise.Description_ar or "",
        "recommendation_tag": cruise.recommendation_tag,
        "image":            image,
        "badge":            badge,
        "ship_name":        cruise.shipName or "",
        "ship_name_ar":     cruise.shipName_ar or "",
        "port":             cruise.cruisePort or "",
        "port_ar":          cruise.cruisePortNames_ar or "",
        # Where the cruise departs from — set in the listing form
        "starting_point":   cruise.starting_point or "",
        **traveler_dates(cruise),   # the sailing on sale: start / return
        # Child fares offer, for Onboard Highlights (None = none)
        "child_fare_note":    child_fare_highlight(cruise),
        "child_fare_note_ar": child_fare_highlight(cruise, "ar"),
    }
    if show_rating:
        # Travelers' reviews (ratings table): None until someone rates it
        card["rating"], card["reviews"] = cruise_rating(db, cruise.id)
    return card


def _names_from_mappings(db: Session, **criteria) -> set:
    """Get lowercase cruise names from active cruise_mappings matching all given criteria."""
    q = db.query(CruiseMapping).filter(
        CruiseMapping.is_active == True,
        CruiseMapping.cruise_name != None,
    )
    for field, val in criteria.items():
        if val is not None:
            q = q.filter(getattr(CruiseMapping, field) == val)
    return {row[0].strip().lower() for row in q.with_entities(CruiseMapping.cruise_name).all() if row[0]}


def _cruises_for_names(db: Session, names: set, section: Optional[str], exclude_ids: List[int], ignore_flags: bool = False) -> List[Cruise]:
    """Return active Cruise records matching the given names.
    ignore_flags=True skips show_recommended/show_similar/show_trending filter
    (used when admin hasn't configured any recommendation flags yet)."""
    if not names:
        return []
    q = db.query(Cruise).filter(
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
        upcoming_clause(),   # upcoming sailings only
        func.lower(func.trim(Cruise.cruiseName)).in_(names),
    )
    if exclude_ids:
        q = q.filter(~Cruise.id.in_(exclude_ids))
    if not ignore_flags:
        if section == "recommended":
            q = q.filter(Cruise.show_recommended == True)
        elif section == "similar":
            q = q.filter(Cruise.show_similar == True)
        elif section == "trending":
            q = q.filter(Cruise.show_trending == True)
    # Only cruises with a sailing still to come
    return [c for c in q.all() if has_bookable_sailing(c)]


def _active_base(db: Session, section: Optional[str] = None):
    """Legacy helper — returns active cruises in any active cruise_mapping."""
    mapped_names = _names_from_mappings(db)
    q = db.query(Cruise).filter(
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
        upcoming_clause(),
    )
    if mapped_names:
        q = q.filter(func.lower(func.trim(Cruise.cruiseName)).in_(mapped_names))
    else:
        q = q.filter(False)
    if section == "recommended":
        q = q.filter(Cruise.show_recommended == True)
    elif section == "similar":
        q = q.filter(Cruise.show_similar == True)
    elif section == "trending":
        q = q.filter(Cruise.show_trending == True)
    return q


# ── Section builders ──────────────────────────────────────────────────────────

def _get_recommended(
    db: Session,
    destination_id: Optional[int],
    duration_id: Optional[int],
    budget_category_id: Optional[int],
    travel_style_id: Optional[int],
    limit: int = 5,
    ignore_flags: bool = False,
) -> List[Dict]:
    """
    Card priority based on cruise_mapping match:
    1st: travel_style + budget + duration all match
    2nd: travel_style + destination + budget match
    3rd: travel_style + budget match
    Only admin recommendation-eligible cruises (show_recommended=True).
    """
    seen: List[int] = []
    result: List[Dict] = []

    tiers = [
        dict(travel_style_id=travel_style_id, budget_id=budget_category_id, duration_id=duration_id),
        dict(travel_style_id=travel_style_id, destination_id=destination_id, budget_id=budget_category_id),
        dict(travel_style_id=travel_style_id, budget_id=budget_category_id),
    ]
    for criteria in tiers:
        if len(result) >= limit:
            break
        names = _names_from_mappings(db, **{k: v for k, v in criteria.items() if v})
        for c in _cruises_for_names(db, names, "recommended", seen, ignore_flags=ignore_flags):
            if len(result) >= limit:
                break
            result.append(_cruise_card(c, db, fallback_budget_id=budget_category_id))
            seen.append(c.id)

    return result


def _get_similar(
    db: Session,
    destination_id: Optional[int],
    duration_id: Optional[int],
    travel_style_id: Optional[int],
    exclude_ids: List[int],
    limit: int = 5,
    ignore_flags: bool = False,
) -> List[Dict]:
    """
    Card priority based on cruise_mapping match (up to 5 cards total):
    Tier 1: travel_style AND destination both match
    Tier 2: travel_style only matches
    Tier 3: destination only matches
    Only admin recommendation-eligible cruises (show_similar=True).
    """
    seen = list(exclude_ids)
    result: List[Dict] = []

    tiers = [
        (dict(travel_style_id=travel_style_id, destination_id=destination_id), "Same Destination & Style"),
        (dict(travel_style_id=travel_style_id),                                "Same Travel Style"),
        (dict(destination_id=destination_id),                                  "Same Destination"),
    ]
    for criteria, badge in tiers:
        if len(result) >= limit:
            break
        names = _names_from_mappings(db, **{k: v for k, v in criteria.items() if v})
        for c in _cruises_for_names(db, names, "similar", seen, ignore_flags=ignore_flags):
            if len(result) >= limit:
                break
            result.append(_cruise_card(c, db, badge=badge))
            seen.append(c.id)

    return result


def _get_trending(
    db: Session,
    budget_category_id: Optional[int],
    exclude_ids: List[int],
    limit: int = 5,
    ignore_flags: bool = False,
) -> List[Dict]:
    """
    Trending in Your Budget — ordered by REAL confirmed booking count.
    Badges are assigned dynamically based on actual count thresholds:
      ≥5  → "High Bookings"
      ≥3  → "Popular Cruises"
      ≥1  → "Frequently Booked"
       0  → no badge (cruise shown but not labelled)
    """
    names = _names_from_mappings(db, budget_id=budget_category_id) if budget_category_id else set()
    cruises = _cruises_for_names(db, names, "trending", exclude_ids, ignore_flags=ignore_flags)

    # Resolve the budget_range string (e.g. "200-500") for budget-specific count
    budget_range_str = None
    if budget_category_id:
        bc = db.query(BudgetCategory).filter(BudgetCategory.id == budget_category_id).first()
        if bc:
            budget_range_str = getattr(bc, "range_price", None) or None

    # Attach real booking counts
    def sort_key(c: Cruise):
        count = _booking_count(c, db=db, budget_range=budget_range_str)
        has_duration_match = db.query(CruiseMapping).filter(
            CruiseMapping.cruise_name != None,
            func.lower(func.trim(CruiseMapping.cruise_name)) == (c.cruiseName or "").strip().lower(),
            CruiseMapping.budget_id == budget_category_id,
            CruiseMapping.duration_id != None,
            CruiseMapping.is_active == True,
        ).first() is not None
        return (-count, 0 if has_duration_match else 1)

    cruises = sorted(cruises, key=sort_key)[:limit]

    # Position-based badges:
    #   1 card  → High Bookings
    #   2 cards → High Bookings, Popular Cruises
    #   3 cards → High Bookings, Popular Cruises, Frequently Booked
    #   4+      → first 3 get badges, rest get none
    BADGES = ["High Bookings", "Popular Cruises", "Frequently Booked"]

    result = []
    for i, c in enumerate(cruises):
        badge = BADGES[i] if i < len(BADGES) else None
        result.append(_cruise_card(c, db, badge=badge, show_rating=True))

    return result


# ── AI sections (app/ai/recommender.py) ──────────────────────────────────────

def _ai_badge(fit: Dict[str, float]) -> Optional[str]:
    """The existing badge wording (the popup translates these) for an AI pick."""
    if fit.get("destination") == 1.0 and fit.get("style") == 1.0:
        return "Same Destination & Style"
    if fit.get("style") == 1.0:
        return "Same Travel Style"
    if fit.get("destination") == 1.0:
        return "Same Destination"
    if fit.get("duration") == 1.0:
        return "Similar Duration"
    if fit.get("budget") == 1.0:
        return "Same Budget Range"
    return None


def _ai_popular(db: Session, destination_id, duration_id, budget_category_id, travel_style_id, user_id):
    """Recommended = the AI's best picks for this traveler; Similar = cruises
    most like the top pick; Trending stays booking-count based. Admin
    recommendation flags still decide which cruises may appear. None (use the
    rule-based sections) when AI is off or unavailable."""
    from app.ai import recommender

    if not recommender.enabled():
        return None
    prefs = recommender.preferences_from_ids(db, destination_id, duration_id, budget_category_id, travel_style_id)
    pool = [c for c in db.query(Cruise).filter(
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
        upcoming_clause(),
    ).all() if has_bookable_sailing(c)]
    ranked = recommender.rank(db, pool, prefs, user_id)
    if not ranked:
        return None
    # Same rule as the sections below: flags apply once the admin has set any
    ignore_flags = not any(c.show_recommended or c.show_similar or c.show_trending for c in pool)
    allowed = lambda c, flag: ignore_flags or bool(getattr(c, flag))   # noqa: E731

    top = [s for s in ranked if s.score >= recommender.MIN_SCORE and allowed(s.cruise, "show_recommended")][:5]
    recommended = [_cruise_card(s.cruise, db, fallback_budget_id=budget_category_id) for s in top]
    taken = {s.cruise.id for s in top}

    by_id = {s.cruise.id: s for s in ranked}
    others = [s.cruise for s in ranked if s.cruise.id not in taken and allowed(s.cruise, "show_similar")]
    if top and others:
        ordered = recommender.similar_to(top[0].cruise, others) or others
    else:
        ordered = others
    similar_cruises = ordered[:5]
    similar = [_cruise_card(c, db, badge=_ai_badge(by_id[c.id].fit)) for c in similar_cruises]
    taken |= {c.id for c in similar_cruises}

    trending = _get_trending(db, budget_category_id, list(taken), ignore_flags=ignore_flags)
    return {
        "recommended":   recommended,
        "similar":       similar,
        "trending":      trending,
        "mapping_empty": False,
        "reco_empty":    not recommended and not similar and not trending,
    }


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/popular")
def get_popular_recommendations(
    destination_id:     Optional[int] = Query(None),
    duration_id:        Optional[int] = Query(None),
    budget_category_id: Optional[int] = Query(None),
    travel_style_id:    Optional[int] = Query(None),
    db: Session = Depends(get_db),
    traveler=Depends(get_optional_traveler),
):
    """
    Returns 3 sections — only cruises explicitly configured by admin.
    No fallbacks: if admin removes recommendations, popup shows empty state.
    With AI recommendations on (AI_RECOMMENDATIONS_ENABLED), Recommended and
    Similar are ranked by the AI for this traveler (see _ai_popular).
    """
    try:
        ai = _ai_popular(db, destination_id, duration_id, budget_category_id, travel_style_id,
                         traveler.id if traveler else None)
    except Exception:
        ai = None
    if ai and not ai["reco_empty"]:
        return ai
    # ── 1. Check cruise_mappings exist ────────────────────────────────────
    mapping_count = db.query(CruiseMapping).filter(
        CruiseMapping.cruise_name != None,
        CruiseMapping.is_active == True,
    ).count()
    if mapping_count == 0:
        return {
            "recommended":    [],
            "similar":        [],
            "trending":       [],
            "mapping_empty":  True,
            "reco_empty":     False,
        }

    # ── 2. Check if admin has configured recommendation flags ──────────────
    reco_configured = db.query(Cruise).filter(
        (Cruise.is_deleted == False) | (Cruise.is_deleted == None),
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        (
            (Cruise.show_recommended == True) |
            (Cruise.show_similar     == True) |
            (Cruise.show_trending    == True)
        ),
    ).count()

    # ignore_flags=True when admin hasn't set up any flags yet — show all mapped cruises
    ignore_flags = (reco_configured == 0)

    # ── 3. Build sections ─────────────────────────────────────────────────
    recommended = _get_recommended(
        db, destination_id, duration_id, budget_category_id, travel_style_id,
        ignore_flags=ignore_flags,
    )
    rec_ids = [c["id"] for c in recommended]

    similar = _get_similar(
        db, destination_id, duration_id, travel_style_id, rec_ids,
        ignore_flags=ignore_flags,
    )
    sim_ids = rec_ids + [c["id"] for c in similar]

    trending = _get_trending(db, budget_category_id, sim_ids, ignore_flags=ignore_flags)

    # If all sections are empty → no matching cruise_mapping for these criteria
    all_empty = not recommended and not similar and not trending
    return {
        "recommended":   recommended,
        "similar":       similar,
        "trending":      trending,
        "mapping_empty": False,
        "reco_empty":    all_empty,
    }


@router.patch("/cruises/{cruise_id}/tag")
def set_recommendation_tag(
    cruise_id: int,
    tag: Optional[str] = Query(None, description="Featured | Promotional | High Priority | null to clear"),
    db: Session = Depends(get_db),
):
    """Admin (Listing.jsx): set or clear a single recommendation tag on a cruise."""
    cruise = db.query(Cruise).filter(Cruise.id == cruise_id).first()
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")

    if tag and tag not in RECOMMENDATION_TAGS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid tag. Must be one of: {', '.join(RECOMMENDATION_TAGS)}",
        )

    cruise.recommendation_tag = tag or None
    db.commit()
    db.refresh(cruise)
    return {
        "id":               cruise.id,
        "cruise_name":      cruise.cruiseName,
        "recommendation_tag": cruise.recommendation_tag,
    }


# ── Admin: Recommendation Management (Story 4) ────────────────────────────────

from pydantic import BaseModel as _BM

class CruiseRecommendationSettings(_BM):
    tag_featured:     bool = False
    tag_promotional:  bool = False
    tag_high_priority: bool = False
    show_recommended: bool = True
    show_similar:     bool = True
    show_trending:    bool = True
    status:           Optional[str] = None  # "active" | "inactive"


def _rec_tags_list(c: Cruise) -> list:
    tags = []
    if getattr(c, "tag_featured",      False): tags.append("Featured")
    if getattr(c, "tag_promotional",   False): tags.append("Promotional")
    if getattr(c, "tag_high_priority", False): tags.append("High Priority")
    return tags


@router.get("/cruises/all")
def list_recommendation_management(db: Session = Depends(get_db)):
    """Admin: list all non-deleted cruises (active + inactive) with recommendation tags and display sections."""
    import logging as _log
    try:
        cruises = db.query(Cruise).filter(
            (Cruise.is_deleted == False) | (Cruise.is_deleted == None)
        ).all()
        result = []
        for c in cruises:
            try:
                row = {
                    "id":              c.id,
                    "cruise_name":     _resolve_cruise_name(c, db),
                    "price":           _resolve_price(c, db),
                    "rating":          getattr(c, "rating", None),
                    "status":          c.Status.value if c.Status else "active",
                    "tags":            _rec_tags_list(c),
                    "tag_featured":    getattr(c, "tag_featured",      False),
                    "tag_promotional": getattr(c, "tag_promotional",   False),
                    "tag_high_priority": getattr(c, "tag_high_priority", False),
                    "show_recommended": getattr(c, "show_recommended",  True),
                    "show_similar":     getattr(c, "show_similar",      True),
                    "show_trending":    getattr(c, "show_trending",     True),
                }
                result.append(row)
            except Exception as row_err:
                _log.warning(f"[RecoMgmt] skipping cruise {getattr(c, 'id', '?')}: {row_err}")
                continue
        return result
    except Exception as e:
        _log.error(f"[RecoMgmt] list_recommendation_management failed: {e}")
        raise HTTPException(status_code=500, detail=f"Recommendation management error: {str(e)}")


@router.patch("/cruises/{cruise_id}/rating")
def set_cruise_rating(
    cruise_id: int,
    rating: Optional[float] = Query(None, ge=0, le=5, description="Star rating 0–5, null to clear"),
    db: Session = Depends(get_db),
):
    """Admin: set star rating on a cruise (shown in Trending section)."""
    cruise = db.query(Cruise).filter(Cruise.id == cruise_id).first()
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")
    cruise.rating = rating
    db.commit()
    db.refresh(cruise)
    return {"id": cruise.id, "cruise_name": cruise.cruiseName, "rating": cruise.rating}


@router.put("/cruises/{cruise_id}/settings")
def save_recommendation_settings(
    cruise_id: int,
    settings: CruiseRecommendationSettings,
    db: Session = Depends(get_db),
):
    """Admin (Recommendation Management page): save multi-tag + display sections."""
    cruise = db.query(Cruise).filter(Cruise.id == cruise_id).first()
    if not cruise:
        raise HTTPException(status_code=404, detail="Cruise not found")

    cruise.tag_featured      = settings.tag_featured
    cruise.tag_promotional   = settings.tag_promotional
    cruise.tag_high_priority = settings.tag_high_priority
    cruise.show_recommended  = settings.show_recommended
    cruise.show_similar      = settings.show_similar
    cruise.show_trending     = settings.show_trending

    # Sync legacy single-tag field
    if settings.tag_featured:
        cruise.recommendation_tag = "Featured"
    elif settings.tag_high_priority:
        cruise.recommendation_tag = "High Priority"
    elif settings.tag_promotional:
        cruise.recommendation_tag = "Promotional"
    else:
        cruise.recommendation_tag = None

    # Update cruise Active/Inactive status
    if settings.status:
        if settings.status.lower() == "active":
            cruise.Status = CruiseStatusEnum.ACTIVE
        else:
            cruise.Status = CruiseStatusEnum.INACTIVE

    db.commit()
    db.refresh(cruise)
    return {
        "id": cruise.id,
        "cruise_name": cruise.cruiseName,
        "tags": _rec_tags_list(cruise),
        "status": cruise.Status.value if cruise.Status else "active",
    }
