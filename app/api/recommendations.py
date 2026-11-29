from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.dependencies import get_db
from app.schemas.recommendation import (
    RecommendationSessionRequest,
    ExplainableRecommendationResponse,
    NoMatchResponse,
)
from app.services.recommendation_service import get_recommendations_by_session_key

router = APIRouter(
    prefix="/explainable-recommendations",
    tags=["Explainable Recommendations"],
)


@router.post(
    "",
    summary="Get Explainable Cruise Recommendations",
    responses={
        200: {"model": ExplainableRecommendationResponse, "description": "Matching cruises found."},
        404: {"model": NoMatchResponse, "description": "No cruises match the given criteria."},
    },
)
def explainable_recommendations(
    request: RecommendationSessionRequest,
    db: Session = Depends(get_db),
):
    cruises = get_recommendations_by_session_key(request.session_key, db)

    if not cruises:
        return JSONResponse(
            status_code=404,
            content=NoMatchResponse().model_dump(),
        )

    return ExplainableRecommendationResponse(cruises=cruises)
