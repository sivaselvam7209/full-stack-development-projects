from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional, List
from datetime import datetime, date
import re


# ─────────────────────────────────────────
# Individual step request bodies
# ─────────────────────────────────────────

class Step1Destination(BaseModel):
    """Step 1 – Where do you want to go?"""
    destination_id: Optional[int] = Field(None, description="ID from destinations table")
    destination_text: Optional[str] = Field(None, max_length=200, description="Manual input if not in list")


class Step2CruiseSelection(BaseModel):
    """Step 2 – Cruise Selection"""
    selected_cruise_id: Optional[int] = Field(None, description="ID of the chosen cruise")


class Step3TravelDate(BaseModel):
    """Step 3 – When do you want to travel?"""
    travel_month: Optional[str] = Field(None, description="Month in YYYY-MM format")
    is_flexible_date: bool = False

    @field_validator("travel_month")
    @classmethod
    def validate_future_month(cls, v):
        if v is None:
            return v
        if not re.match(r"^\d{4}-(0[1-9]|1[0-2])$", v):
            raise ValueError("travel_month must be in YYYY-MM format")
        year, month = map(int, v.split("-"))
        today = date.today()
        from app.services.cruise_schedule import past_dates_allowed   # testing switch
        if (year, month) < (today.year, today.month) and not past_dates_allowed():
            raise ValueError("Travel month must be a current or future month")
        return v


class Step4Duration(BaseModel):
    """Step 4 – How long is your trip?"""
    duration_id: Optional[int] = Field(None, description="ID from cruise_durations table")


class Step5Budget(BaseModel):
    """Step 5 – What is your budget?"""
    budget_category_id: Optional[int] = Field(None, description="ID from budget_categories table")


class Step6TravelStyle(BaseModel):
    """Step 6 – What is your travel style?"""
    travel_style_id: Optional[int] = Field(None, description="ID from travel_style_tags table")


# ─────────────────────────────────────────
# Session create / response
# ─────────────────────────────────────────

class TripPlannerSessionCreate(BaseModel):
    """Optional user_id when creating a session (for logged-in travellers)."""
    user_id: Optional[int] = None


class TripPlannerSessionResponse(BaseModel):
    """Full session state returned to the frontend after each step update."""
    session_key: str
    user_id: Optional[int] = None

    # Step data
    destination_id: Optional[int] = None
    destination_text: Optional[str] = None
    selected_cruise_id: Optional[int] = None
    travel_month: Optional[str] = None
    is_flexible_date: bool = False
    duration_id: Optional[int] = None
    budget_category_id: Optional[int] = None
    travel_style_id: Optional[int] = None

    # Progress
    current_step: int
    is_completed: bool
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ─────────────────────────────────────────
# Recommendations response
# ─────────────────────────────────────────

class CruiseTravelStyleInfo(BaseModel):
    id: int
    name: str
    name_ar: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)


class CruiseRecommendation(BaseModel):
    id: Optional[int] = None          # None when cruise listing couldn't be resolved
    cruiseName: str
    cruiseName_ar: Optional[str] = None
    cruisePort: Optional[str] = None
    cruiseLine: Optional[str] = None
    destination: str
    destination_ar: Optional[str] = None
    duration: Optional[str] = None
    duration_ar: Optional[str] = None
    shipName: Optional[str] = None
    status: str = "active"
    description: Optional[str] = None
    destination_id: Optional[int] = None
    duration_id: Optional[int] = None
    budget_category_id: Optional[int] = None
    budget_range: Optional[str] = None
    port: Optional[str] = None          # comma-separated port names from cruise listing
    travel_styles: List[CruiseTravelStyleInfo] = []
    images: List[str] = []
    sailing_start_date: Optional[str] = None   # start sailing, YYYY-MM-DD
    sailing_end_date: Optional[str] = None     # return sailing, YYYY-MM-DD
    booking_closes_on: Optional[str] = None    # that sailing's last booking day, YYYY-MM-DD
    # AI recommendations (app/ai/recommender.py): how a closest match differs
    # from what was asked, and the price travelers see — for the explanation
    match_note: Optional[str] = None
    price_from: Optional[float] = None
    # Child fares offer ("Kids up to 5 sail free · ages 6–11 pay half price")
    child_fare_note: Optional[str] = None
    child_fare_note_ar: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class TripPlannerRecommendationsResponse(BaseModel):
    session_key: str
    total: int
    cruises: List[CruiseRecommendation]
    alternates: List[CruiseRecommendation] = []


# ─────────────────────────────────────────
# Planner options (all dropdowns in one call)
# ─────────────────────────────────────────

class DestinationOption(BaseModel):
    id: int
    name: str
    name_ar: Optional[str] = None
    region: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)


class DurationOption(BaseModel):
    id: int
    category_name: str
    category_name_ar: Optional[str] = None
    min_nights: int
    max_nights: int
    model_config = ConfigDict(from_attributes=True)


class BudgetOption(BaseModel):
    id: int
    category_name: str
    category_name_ar: Optional[str] = None
    range_price: Optional[str] = None
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    model_config = ConfigDict(from_attributes=True)


class TravelStyleOption(BaseModel):
    id: int
    name: str
    name_ar: Optional[str] = None
    icon: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)


class PlannerOptionsResponse(BaseModel):
    destinations: List[DestinationOption]
    durations: List[DurationOption]
    budgets: List[BudgetOption]
    travel_styles: List[TravelStyleOption]
