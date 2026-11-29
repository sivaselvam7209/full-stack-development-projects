"""
AI-powered itinerary generation service for cruise recommendations.
Story 1: Traveller - AI Itinerary Generation
"""
from sqlalchemy.orm import Session
from typing import List, Dict, Any
import re

from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.destination import Destination
from app.models.duration import Duration
from app.models.budget_category import BudgetCategory
from app.models.travel_style import TravelStyle, cruise_travel_styles
from app.models.trip_planner_session import TripPlannerSession


class AIItineraryService:
    def __init__(self, db: Session):
        self.db = db

    def generate_itinerary(self, session_key: str) -> Dict[str, Any]:
        session = self._get_session(session_key)
        self._validate_session_preferences(session)

        base_query = self._build_base_query()
        filtered_query = self._apply_filters(base_query, session)

        if filtered_query.count() == 0:
            return self._get_no_results_response(session)

        all_matches = filtered_query.all()
        best_cruise = self._select_best_cruise(all_matches, session)
        alternates = [c for c in all_matches if c.id != best_cruise.id][:3]
        travel_month_display = self._format_travel_month(session.travel_month)

        return {
            "success": True,
            "session_key": session_key,
            "best_cruise": self._format_cruise_response(best_cruise, travel_month_display, session),
            "alternate_cruises": [
                self._format_cruise_response(c, travel_month_display, session) for c in alternates
            ],
            "total_matches": len(all_matches),
        }

    def regenerate_alternate(self, session_key: str) -> Dict[str, Any]:
        """Return an alternate cruise — ONLY from active cruise_mapping entries."""
        from app.services.trip_planner_service import TripPlannerService
        from sqlalchemy import or_

        session = self._get_session(session_key)
        self._validate_session_preferences(session)

        # Re-use the same cruise_mapping-filtered recommendation logic, but exclude
        # the currently selected cruise so we return a genuinely different one.
        svc = TripPlannerService(self.db)
        rec_response = svc.get_recommendations(session_key)

        # Filter out the currently selected cruise
        alts = [c for c in rec_response.cruises if c.id != session.selected_cruise_id]

        if not alts:
            return self._get_no_results_response(session)

        best = alts[0]

        # Update session so the new cruise is tracked
        if best.id:
            session.selected_cruise_id = best.id
            try:
                self.db.commit()
            except Exception:
                self.db.rollback()

        travel_month_display = self._format_travel_month(session.travel_month)

        return {
            "success": True,
            "session_key": session_key,
            "best_cruise": {
                "destination":          best.destination,
                "cruise_name":          best.cruiseName,
                "travel_date":          travel_month_display or "Flexible",
                "duration":             best.duration or "",
                "estimated_price_min":  0,
                "estimated_price_max":  0,
                "price_range":          best.budget_range or "",
                "ports":                [best.cruisePort] if best.cruisePort else [],
                "highlights":           [ts.name for ts in (best.travel_styles or [])],
                "explanation":          best.description or "",
                "cruise_id":            best.id or 0,
            },
            "alternate_cruises": [],
            "total_matches":     len(alts),
        }

    def get_edit_preferences(self, session_key: str) -> Dict[str, Any]:
        session = self._get_session(session_key)

        step1 = {"destination_id": session.destination_id, "destination_text": session.destination_text, "destination_name": None}
        if session.destination_id:
            dest = self.db.query(Destination).filter(Destination.id == session.destination_id).first()
            if dest:
                step1["destination_name"] = dest.name

        step2 = {"selected_cruise_id": session.selected_cruise_id, "selected_cruise_name": None}
        if session.selected_cruise_id:
            cruise = self.db.query(Cruise).filter(Cruise.id == session.selected_cruise_id).first()
            if cruise:
                step2["selected_cruise_name"] = cruise.cruiseName

        step3 = {"travel_month": session.travel_month, "is_flexible_date": session.is_flexible_date, "travel_month_display": self._format_travel_month(session.travel_month)}

        step4 = {"duration_id": session.duration_id, "duration_name": None, "min_nights": None, "max_nights": None}
        if session.duration_id:
            duration = self.db.query(Duration).filter(Duration.id == session.duration_id).first()
            if duration:
                step4["duration_name"] = duration.category_name
                step4["min_nights"] = duration.min_nights
                step4["max_nights"] = duration.max_nights

        step5 = {"budget_category_id": session.budget_category_id, "budget_name": None, "min_price": None, "max_price": None}
        if session.budget_category_id:
            budget = self.db.query(BudgetCategory).filter(BudgetCategory.id == session.budget_category_id).first()
            if budget:
                step5["budget_name"] = budget.category_name
                step5["min_price"] = float(budget.min_price) if budget.min_price else None
                step5["max_price"] = float(budget.max_price) if budget.max_price else None

        step6 = {"travel_style_id": session.travel_style_id, "travel_style_name": None}
        if session.travel_style_id:
            style = self.db.query(TravelStyle).filter(TravelStyle.id == session.travel_style_id).first()
            if style:
                step6["travel_style_name"] = style.name

        return {
            "success": True,
            "session_key": session_key,
            "step1_destination": step1,
            "step2_cruise_selection": step2,
            "step3_travel_date": step3,
            "step4_duration": step4,
            "step5_budget": step5,
            "step6_travel_style": step6,
        }

    def _get_session(self, session_key: str) -> TripPlannerSession:
        session = self.db.query(TripPlannerSession).filter(TripPlannerSession.session_key == session_key).first()
        if not session:
            raise ValueError(f"Session '{session_key}' not found")
        return session

    def _validate_session_preferences(self, session: TripPlannerSession):
        missing = []
        if not session.destination_id and not session.destination_text:
            missing.append("Destination (Step 1)")
        if not session.travel_month:
            missing.append("Travel Month (Step 3)")
        if not session.duration_id:
            missing.append("Duration (Step 4)")
        if not session.budget_category_id:
            missing.append("Budget (Step 5)")
        if not session.travel_style_id:
            missing.append("Travel Style (Step 6)")
        if missing:
            raise ValueError(f"Missing required planner inputs: {', '.join(missing)}.")

    def _build_base_query(self):
        return self.db.query(Cruise).filter(Cruise.Status == CruiseStatusEnum.ACTIVE, Cruise.is_deleted == False)

    def _apply_filters(self, query, session: TripPlannerSession):
        if session.destination_id:
            query = query.filter(Cruise.destination_id == session.destination_id)
        elif session.destination_text:
            query = query.filter(Cruise.Destination.ilike(f"%{session.destination_text}%"))

        if session.duration_id:
            query = query.filter(Cruise.duration_id == session.duration_id)

        if session.budget_category_id:
            budget = self.db.query(BudgetCategory).filter(BudgetCategory.id == session.budget_category_id).first()
            if budget:
                query = query.filter(Cruise.base_price.between(budget.min_price, budget.max_price))

        if session.travel_style_id:
            query = query.join(cruise_travel_styles, Cruise.id == cruise_travel_styles.c.cruise_id).filter(
                cruise_travel_styles.c.travel_style_id == session.travel_style_id
            )
        return query

    def _select_best_cruise(self, cruises: List[Cruise], session: TripPlannerSession) -> Cruise:
        if not cruises:
            return None
        if session.selected_cruise_id:
            selected = next((c for c in cruises if c.id == session.selected_cruise_id), None)
            if selected:
                return selected
        return cruises[0]

    def _format_cruise_response(self, cruise: Cruise, travel_month: str, session: TripPlannerSession) -> Dict:
        ports = self._get_ports(cruise)
        highlights = self._get_highlights(cruise)
        explanation = self._get_explanation(cruise, travel_month, session)

        base_price = float(cruise.base_price) if cruise.base_price else 1200.0
        min_price = base_price
        max_price = round(base_price * 1.2, 0)

        return {
            "destination": cruise.Destination,
            "cruise_name": cruise.cruiseName,
            "travel_date": travel_month or "your preferred dates",
            "duration": cruise.Duration,
            "estimated_price_min": round(min_price, 0),
            "estimated_price_max": max_price,
            "price_range": f"${round(min_price, 0):,.0f} – ${max_price:,.0f}",
            "ports": ports,
            "highlights": highlights,
            "explanation": explanation,
            "cruise_id": cruise.id,
        }

    def _get_ports(self, cruise: Cruise) -> List[str]:
        description = cruise.Description or ""
        if not description:
            dest_lower = (cruise.Destination or "").lower()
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

    def _get_highlights(self, cruise: Cruise) -> List[str]:
        highlights = []
        if cruise.travel_styles:
            for style in cruise.travel_styles:
                if style.name:
                    highlights.append(style.name)
                if style.description:
                    parts = [p.strip().rstrip(".") for p in re.split(r"[,.]", style.description) if p.strip() and len(p.strip()) > 3]
                    highlights.extend(parts)
        if highlights:
            seen = []
            for h in highlights:
                if h and h not in seen:
                    seen.append(h)
            return seen[:6]
        if cruise.Description:
            sentences = [s.strip().rstrip(".") for s in cruise.Description.split(".") if s.strip() and len(s.strip()) > 10]
            return sentences[:4] if sentences else [cruise.Description[:80]]
        return ["Evening entertainment", "Dining venues", "Shore excursions"]

    def _get_explanation(self, cruise: Cruise, travel_month: str, session: TripPlannerSession) -> str:
        destination_name = cruise.Destination or "your selected destination"
        style_name = ""
        if session.travel_style_id:
            style = self.db.query(TravelStyle).filter(TravelStyle.id == session.travel_style_id).first()
            style_name = style.name if style else ""
        budget_name = ""
        if session.budget_category_id:
            budget = self.db.query(BudgetCategory).filter(BudgetCategory.id == session.budget_category_id).first()
            budget_name = budget.category_name if budget else ""
        month = travel_month.split()[0] if travel_month else ""

        parts = []
        if style_name:
            parts.append(f"{style_name} experience")
        if destination_name:
            parts.append(f"to {destination_name}")
        if month:
            parts.append(f"in {month}")
        if budget_name:
            parts.append(f"within your {budget_name} budget")
        if parts:
            return f"Best {' '.join(parts)} matching your preferences"
        return f"Best cruise to {destination_name} matching your selected preferences"

    def _format_travel_month(self, travel_month: str) -> str:
        if not travel_month:
            return ""
        try:
            if "-" in travel_month:
                y, m = travel_month.split("-")
                months = ["January","February","March","April","May","June","July","August","September","October","November","December"]
                return f"{months[int(m)-1]} {y}"
            return travel_month
        except Exception:
            return travel_month

    def _get_no_results_response(self, session: TripPlannerSession) -> Dict:
        return {
            "success": False,
            "session_key": getattr(session, "session_key", ""),
            "message": "No cruises match your current preferences. Try adjusting your filters.",
            "suggestions": ["Increase your budget", "Select a broader duration", "Choose a different destination", "Try a different travel style"],
            "best_cruise": None,
            "alternate_cruises": [],
            "total_matches": 0,
        }
