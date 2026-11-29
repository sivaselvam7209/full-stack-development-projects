from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional


class GenerateItineraryRequest(BaseModel):
    session_key: str = Field(..., description="Trip planner session key")
    model_config = ConfigDict(json_schema_extra={
        "example": {"session_key": "abc123xyz"}
    })


class RegenerateAlternateRequest(BaseModel):
    session_key: str = Field(..., description="Trip planner session key")
    model_config = ConfigDict(json_schema_extra={
        "example": {"session_key": "abc123xyz"}
    })


class CruiseRecommendation(BaseModel):
    destination: str
    cruise_name: str
    travel_date: str
    duration: str
    estimated_price_min: float
    estimated_price_max: float
    price_range: str
    ports: List[str]
    highlights: List[str]
    explanation: str
    cruise_id: int

    model_config = ConfigDict(json_schema_extra={
        "example": {
            "destination": "Nile River",
            "cruise_name": "Mayfare Nile Explorer",
            "travel_date": "July 2026",
            "duration": "5 Nights",
            "estimated_price_min": 1200,
            "estimated_price_max": 1440,
            "price_range": "$1,200 – $1,440",
            "ports": ["Luxor", "Aswan", "Edfu", "Kom Ombo", "Abu Simbel"],
            "highlights": [
                "Family Friendly",
                "Entertainment",
                "Guided temple tours",
                "Luxury dining experience",
                "Pool and relaxation deck",
            ],
            "explanation": "Best family-friendly Nile cruise in July within your selected budget",
            "cruise_id": 42,
        }
    })


class ItineraryResponse(BaseModel):
    success: bool
    session_key: str
    best_cruise: Optional[CruiseRecommendation] = None
    alternate_cruises: List[CruiseRecommendation] = []
    total_matches: int = 0

    model_config = ConfigDict(json_schema_extra={
        "example": {
            "success": True,
            "session_key": "abc123xyz",
            "best_cruise": {
                "destination": "Nile River",
                "cruise_name": "Mayfare Nile Explorer",
                "travel_date": "July 2026",
                "duration": "5 Nights",
                "estimated_price_min": 1200,
                "estimated_price_max": 1440,
                "price_range": "$1,200 – $1,440",
                "ports": ["Luxor", "Aswan", "Edfu", "Kom Ombo", "Abu Simbel"],
                "highlights": [
                    "Family Friendly",
                    "Entertainment",
                    "Guided temple tours",
                    "Luxury dining experience",
                    "Pool and relaxation deck",
                ],
                "explanation": "Best family-friendly Nile cruise in July within your selected budget",
                "cruise_id": 42,
            },
            "alternate_cruises": [],
            "total_matches": 5,
        }
    })


class EditPreferencesResponse(BaseModel):
    success: bool
    session_key: str
    step1_destination: dict
    step2_cruise_selection: dict
    step3_travel_date: dict
    step4_duration: dict
    step5_budget: dict
    step6_travel_style: dict
