from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from starlette import status

from app.db.session import get_db
from app.core.dependencies import get_optional_traveler
from app.services.trip_planner_service import TripPlannerService
from app.services.ai_itinerary_service import AIItineraryService
from app.schemas.ai_itinerary import ItineraryResponse
from app.schemas.trip_planner import (
    TripPlannerSessionCreate,
    TripPlannerSessionResponse,
    Step1Destination,
    Step2CruiseSelection,
    Step3TravelDate,
    Step4Duration,
    Step5Budget,
    Step6TravelStyle,
    TripPlannerRecommendationsResponse,
    PlannerOptionsResponse,
)

router = APIRouter(prefix="/trip-planner", tags=["Smart Trip Planner"])


# ── Options (public, for populating wizard dropdowns) ────────────────

@router.get("/options", response_model=PlannerOptionsResponse)
def get_planner_options(db: Session = Depends(get_db)):
    """
    Returns all available destinations, durations, budget categories, and
    travel styles in a single call – used to populate the wizard dropdowns.
    """
    return TripPlannerService(db).get_planner_options()


# ── Session management ───────────────────────────────────────────────

@router.post("/session", response_model=TripPlannerSessionResponse, status_code=status.HTTP_201_CREATED)
def create_session(data: TripPlannerSessionCreate, db: Session = Depends(get_db)):
    """
    Start a new Smart Trip Planner wizard session.
    Returns a session_key that must be passed to every subsequent step call.
    """
    return TripPlannerService(db).create_session(data)


@router.get("/session/{session_key}", response_model=TripPlannerSessionResponse)
def get_session(session_key: str, db: Session = Depends(get_db)):
    """Get the current state of a trip planner session (all steps so far)."""
    return TripPlannerService(db).get_session(session_key)


# ── Wizard step updates ──────────────────────────────────────────────

@router.put("/session/{session_key}/step/1", response_model=TripPlannerSessionResponse)
def update_step1(session_key: str, data: Step1Destination, db: Session = Depends(get_db)):
    """Step 1 – Destination selection (pick from list or type manually)."""
    return TripPlannerService(db).update_step1(session_key, data)


@router.put("/session/{session_key}/step/2", response_model=TripPlannerSessionResponse)
def update_step2(session_key: str, data: Step2CruiseSelection, db: Session = Depends(get_db)):
    """Step 2 – Select a specific cruise."""
    return TripPlannerService(db).update_step2(session_key, data)


@router.put("/session/{session_key}/step/3", response_model=TripPlannerSessionResponse)
def update_step3(session_key: str, data: Step3TravelDate, db: Session = Depends(get_db)):
    """Step 3 – Travel date (month + flexible option). Future dates only."""
    return TripPlannerService(db).update_step3(session_key, data)


@router.put("/session/{session_key}/step/4", response_model=TripPlannerSessionResponse)
def update_step4(session_key: str, data: Step4Duration, db: Session = Depends(get_db)):
    """Step 4 – Trip duration (Short / Medium / Long)."""
    return TripPlannerService(db).update_step4(session_key, data)


@router.put("/session/{session_key}/step/5", response_model=TripPlannerSessionResponse)
def update_step5(session_key: str, data: Step5Budget, db: Session = Depends(get_db)):
    """Step 5 – Budget range (Budget / Mid-range / Luxury)."""
    return TripPlannerService(db).update_step5(session_key, data)


@router.put("/session/{session_key}/step/6", response_model=TripPlannerSessionResponse)
def update_step6(session_key: str, data: Step6TravelStyle, db: Session = Depends(get_db)):
    """Step 6 – Travel style (Family / Luxury / Adventure / Relaxation). Completes the wizard."""
    return TripPlannerService(db).update_step6(session_key, data)


# ── Recommendations ──────────────────────────────────────────────────

@router.get("/sailing-dates")
def get_sailing_dates(destination: Optional[str] = Query(None), db: Session = Depends(get_db)):
    """The date step: sailings on sale for the planner's destination (one per
    cruise — its next to set sail). The traveler picks one of these dates."""
    return {"sailings": TripPlannerService(db).sailing_dates(destination)}


@router.get("/session/{session_key}/recommendations", response_model=TripPlannerRecommendationsResponse)
def get_recommendations(
    session_key: str,
    travel_date: Optional[date] = Query(None, description="The traveler's chosen date (none: flexible dates)"),
    db: Session = Depends(get_db),
    traveler=Depends(get_optional_traveler),
):
    """
    Returns active cruises that match the traveller's wizard preferences —
    with a chosen date, only those whose sailing on sale sets sail that day.
    Can be called after any step; returns progressively filtered results.
    With AI recommendations on, ranked for this traveler (their history when
    logged in) and the closest matches when nothing matches every choice.
    """
    return TripPlannerService(db).get_recommendations(
        session_key, travel_date, traveler.id if traveler else None,
    )


# ── STORY 3 – Accept / Modify / Regenerate ───────────────────────────

@router.post("/session/{session_key}/alternate", response_model=ItineraryResponse)
def alternate_cruise(session_key: str, db: Session = Depends(get_db)):
    """Alternate cruise – returns a different AI recommendation, excluding the current one."""
    try:
        ai_service = AIItineraryService(db)
        result = ai_service.regenerate_alternate(session_key=session_key)
        return ItineraryResponse(**result)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Alternate failed: {str(e)}")


@router.get("/session/{session_key}/edit", response_model=TripPlannerSessionResponse)
def edit_itinerary(session_key: str, db: Session = Depends(get_db)):
    try:
        service = TripPlannerService(db)
        session = service._get_session_or_404(session_key)
        return TripPlannerSessionResponse.model_validate(session)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Edit failed: {str(e)}")


@router.post("/session/{session_key}/proceed", response_model=dict)
def proceed_to_booking(session_key: str, db: Session = Depends(get_db)):
    service = TripPlannerService(db)
    session = service._get_session_or_404(session_key)
    if not session.selected_cruise_id:
        raise HTTPException(status_code=400, detail="No cruise selected. Generate a recommendation first.")
    return {
        "message": "Proceed to booking flow",
        "session_key": session_key,
        "selected_cruise_id": session.selected_cruise_id,
        "user_id": session.user_id,
    }
