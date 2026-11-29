from pydantic import BaseModel, Field, field_validator
from typing import List, Optional
from datetime import date


class RecommendationSessionRequest(BaseModel):
    session_key: str = Field(..., min_length=8, description="Trip Planner session key")

    model_config = {
        "json_schema_extra": {
            "example": {
                "session_key": "d0f5a9be783f4f5aa6a9b2587f6b0130",
            }
        }
    }


class ExplainableRecommendationRequest(BaseModel):
    session_key: str = Field(..., min_length=8)
    destination: str
    travel_date: date
    duration: str
    budget_min: float = Field(..., ge=0)
    budget_max: float = Field(..., ge=0)
    travel_style: List[str] = Field(..., min_length=1)

    @field_validator("budget_max")
    @classmethod
    def max_must_exceed_min(cls, v, info):
        if "budget_min" in info.data and v < info.data["budget_min"]:
            raise ValueError("budget_max must be >= budget_min")
        return v

    @field_validator("travel_style", mode="before")
    @classmethod
    def normalize_styles(cls, v):
        if isinstance(v, list):
            return [s.lower().strip() for s in v]
        return v


class ExplainableCruiseResult(BaseModel):
    cruise_name: str
    duration: str
    ports: List[str]
    highlights: List[str]
    best_travel_dates: str
    price_range: str
    explanation: str


class ExplainableRecommendationResponse(BaseModel):
    cruises: List[ExplainableCruiseResult]


class NoMatchResponse(BaseModel):
    message: str = "No cruises available for selected criteria"
    suggestions: List[str] = [
        "Increase your budget",
        "Reduce duration",
        "Try flexible travel dates",
    ]
