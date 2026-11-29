from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
from app.models.rating import RatingStatusEnum

class RatingCreate(BaseModel):
    booking_reference: str
    overall_rating: int = Field(..., ge=1, le=5)
    experience_rating: int = Field(..., ge=1, le=5)
    cabin_rating: int = Field(..., ge=1, le=5)
    food_rating: int = Field(..., ge=1, le=5)
    crew_rating: int = Field(..., ge=1, le=5)
    cleanliness_rating: int = Field(..., ge=1, le=5)
    likes_feedback: Optional[str] = None
    recommend_cruise: bool = True

class RatingResponse(BaseModel):
    id: int
    booking_id: int
    cruise_id: int
    user_id: int
    overall_rating: int
    experience_rating: int
    cabin_rating: int
    food_rating: int
    crew_rating: int
    cleanliness_rating: int
    likes_feedback: Optional[str]
    recommend_cruise: bool
    status: RatingStatusEnum
    created_at: datetime

    # Optional fields for dashboard
    traveler_name: Optional[str] = None
    cruise_name: Optional[str] = None
    booking_reference: Optional[str] = None
    departure_date: Optional[str] = None
    partner_name: Optional[str] = None
    cruise_image: Optional[str] = None

    model_config = {"from_attributes": True}

class RatingSummary(BaseModel):
    total_reviews: int
    average_rating: float
    five_star_reviews: int
    pending_reviews: Optional[int] = 0

class RatingDistribution(BaseModel):
    five_star: int
    four_star: int
    three_star: int
    two_star: int
    one_star: int

class PartnerRatingDashboard(BaseModel):
    summary: RatingSummary
    distribution: RatingDistribution
    recent_reviews: list[RatingResponse]
