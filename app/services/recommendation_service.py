"""
app/services/recommendation_service.py
Explainable Recommendation Service – returns up to 3 cruises satisfying ALL filters.
"""
from typing import List
from sqlalchemy.orm import Session, joinedload
from fastapi import HTTPException
import re

from sqlalchemy import func as sqlfunc
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.cruise_mapping import CruiseMapping
from app.models.trip_planner_session import TripPlannerSession
from app.models.travel_style import cruise_travel_styles
from app.schemas.recommendation import ExplainableCruiseResult


def _extract_ports_from_description(description: str, destination: str) -> List[str]:
    if not description:
        dest_lower = destination.lower()
        if "nile" in dest_lower:
            return ["Luxor", "Aswan", "Edfu", "Kom Ombo"]
        if "mediterranean" in dest_lower:
            return ["Barcelona", "Marseille", "Rome", "Dubrovnik"]
        if "caribbean" in dest_lower:
            return ["Nassau", "St. Thomas", "Cozumel"]
        return ["Luxor", "Aswan", "Edfu", "Kom Ombo"]
    candidates = re.findall(r'\b([A-Z][a-z]+(?:[\s\-][A-Z][a-z]+)*)\b', description)
    EXCLUDE = {"Sail", "Discover", "Explore", "Visit", "Family", "Private",
               "Ultra", "Northern", "Lights", "History", "Snorkeling", "Diving",
               "World", "Temple", "Valley", "Kings", "Butler", "Gourmet", "Chef"}
    ports = []
    for name in candidates:
        if name not in EXCLUDE and name not in ports:
            ports.append(name)
    seen = []
    for p in ports:
        if p not in seen:
            seen.append(p)
    return seen[:6] if seen else ["Luxor", "Aswan", "Edfu", "Kom Ombo"]


def _extract_highlights_from_description(description: str, travel_styles) -> List[str]:
    highlights = []
    if travel_styles:
        for style in travel_styles:
            if style.name:
                highlights.append(style.name)
            if style.description:
                parts = [p.strip().rstrip(".") for p in re.split(r"[,.]", style.description)
                         if p.strip() and len(p.strip()) > 3]
                highlights.extend(parts)
    if highlights:
        seen = []
        for h in highlights:
            if h and h not in seen:
                seen.append(h)
        return seen[:6]
    if description:
        sentences = [s.strip().rstrip(".") for s in description.split(".")
                     if s.strip() and len(s.strip()) > 10]
        return sentences[:4] if sentences else [description[:80]]
    return ["Evening entertainment", "Dining venues", "Shore excursions"]


def _build_explanation(matched_styles: List[str], price: float, budget_max: float, duration_match: bool) -> str:
    reasons = []
    savings = budget_max - price
    if savings >= 300:
        reasons.append(f"well within your budget (saves ~${int(savings):,} per person)")
    else:
        reasons.append("fits your budget")
    if duration_match:
        reasons.append("matches your requested duration")
    if matched_styles:
        style_label = " & ".join(matched_styles[:2])
        reasons.append(f"aligns with your {style_label} travel style")
    if len(reasons) == 1:
        sentence = reasons[0].capitalize()
    elif len(reasons) == 2:
        sentence = f"{reasons[0].capitalize()} and {reasons[1]}"
    else:
        sentence = f"{reasons[0].capitalize()}, {reasons[1]}, and {reasons[2]}"
    return sentence + "."


def _format_travel_month(travel_month: str) -> str:
    if not travel_month:
        return ""
    try:
        if "-" in travel_month:
            y, m = travel_month.split("-")
            months = ["January","February","March","April","May","June",
                      "July","August","September","October","November","December"]
            return f"{months[int(m)-1]} {y}"
        return travel_month
    except Exception:
        return travel_month


def get_recommendations_by_session_key(session_key: str, db: Session) -> List[ExplainableCruiseResult]:
    session = (
        db.query(TripPlannerSession)
        .options(
            joinedload(TripPlannerSession.destination),
            joinedload(TripPlannerSession.duration),
            joinedload(TripPlannerSession.budget_category),
            joinedload(TripPlannerSession.travel_style),
        )
        .filter(TripPlannerSession.session_key == session_key)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if not session.destination_id and not session.destination_text:
        raise HTTPException(status_code=400, detail="Destination missing")
    if not session.duration_id:
        raise HTTPException(status_code=400, detail="Duration missing")
    if not session.budget_category_id:
        raise HTTPException(status_code=400, detail="Budget missing")
    if not session.travel_style_id:
        raise HTTPException(status_code=400, detail="Travel style missing")

    budget = session.budget_category
    budget_min = float(budget.min_price) if budget else 0
    budget_max = float(budget.max_price) if budget else 999999

    # ── Only recommend cruises that exist in active cruise_mappings ──────────
    # cruise_mapping.cruise_name stores the listing cruise name (e.g. "Nile Cruises")
    mapped_cruise_names = {
        row[0].strip().lower()
        for row in db.query(CruiseMapping.cruise_name)
        .filter(CruiseMapping.cruise_name != None, CruiseMapping.is_active == True)
        .distinct()
        .all()
        if row[0]
    }

    query = db.query(Cruise).filter(Cruise.Status == CruiseStatusEnum.ACTIVE, Cruise.is_deleted == False)

    # Apply cruise_mapping filter — if mapped_cruise_names is empty no results are shown
    if mapped_cruise_names:
        query = query.filter(
            sqlfunc.lower(sqlfunc.trim(Cruise.cruiseName)).in_(mapped_cruise_names)
        )
    else:
        # No active mappings set up yet — return nothing rather than everything
        return []

    if session.destination_id:
        query = query.filter(Cruise.destination_id == session.destination_id)
    elif session.destination_text:
        query = query.filter(Cruise.Destination.ilike(f"%{session.destination_text}%"))

    if session.duration_id:
        query = query.filter(Cruise.duration_id == session.duration_id)

    query = query.filter(Cruise.base_price.between(budget_min, budget_max))

    query = query.join(
        cruise_travel_styles, Cruise.id == cruise_travel_styles.c.cruise_id
    ).filter(cruise_travel_styles.c.travel_style_id == session.travel_style_id)

    query = query.options(joinedload(Cruise.travel_styles))
    cruises = query.all()

    if not cruises:
        return []

    travel_month_display = _format_travel_month(session.travel_month)
    style_name = session.travel_style.name if session.travel_style else "selected"

    results = []
    for cruise in cruises[:3]:
        price = float(cruise.base_price) if cruise.base_price else 0
        explanation = _build_explanation(
            matched_styles=[style_name],
            price=price,
            budget_max=budget_max,
            duration_match=True
        )
        ports = _extract_ports_from_description(cruise.Description or "", cruise.Destination or "")
        highlights = _extract_highlights_from_description(cruise.Description or "", cruise.travel_styles)
        min_price = price
        max_price = round(price * 1.2, 0)
        results.append(ExplainableCruiseResult(
            cruise_name=cruise.cruiseName,
            duration=cruise.Duration,
            ports=ports,
            highlights=highlights,
            best_travel_dates=travel_month_display if travel_month_display else "Year-round",
            price_range=f"${min_price:,.0f} – ${max_price:,.0f}",
            explanation=explanation,
        ))

    return results
