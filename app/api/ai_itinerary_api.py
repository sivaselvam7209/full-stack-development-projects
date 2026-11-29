from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.schemas.ai_itinerary import (
    GenerateItineraryRequest,
    RegenerateAlternateRequest,
    ItineraryResponse,
    EditPreferencesResponse,
)
from app.core.dependencies import get_db
from app.services.ai_itinerary_service import AIItineraryService

router = APIRouter(prefix="/ai-itinerary", tags=["AI Itinerary"])


@router.post(
    "/generate",
    response_model=ItineraryResponse,
    summary="Generate Personalised Cruise Itinerary",
)
def generate_itinerary(
    request: GenerateItineraryRequest,
    db: Session = Depends(get_db),
):
    try:
        service = AIItineraryService(db)
        result = service.generate_itinerary(session_key=request.session_key)
        return ItineraryResponse(**result)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to generate itinerary: {str(e)}")


@router.post(
    "/regenerate",
    response_model=ItineraryResponse,
    summary="Regenerate – Show Alternate Cruise",
)
def regenerate_alternate(
    request: RegenerateAlternateRequest,
    db: Session = Depends(get_db),
):
    try:
        service = AIItineraryService(db)
        result = service.regenerate_alternate(session_key=request.session_key)
        return ItineraryResponse(**result)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to regenerate alternate: {str(e)}")


@router.get(
    "/session/{session_key}/edit",
    response_model=EditPreferencesResponse,
    summary="Get Pre-filled Wizard Inputs for Edit",
)
def get_edit_preferences(
    session_key: str,
    db: Session = Depends(get_db),
):
    try:
        service = AIItineraryService(db)
        result = service.get_edit_preferences(session_key)
        return EditPreferencesResponse(**result)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to get edit preferences: {str(e)}")
