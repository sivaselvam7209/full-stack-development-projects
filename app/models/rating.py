from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, Text, Enum as SQLEnum
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
import enum

class RatingStatusEnum(str, enum.Enum):
    PENDING = "pending"
    PUBLISHED = "published"
    REJECTED = "rejected"

class Rating(BaseModel):
    __tablename__ = "ratings"

    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=False, unique=True)
    cruise_id = Column(Integer, ForeignKey("cruises.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    overall_rating = Column(Integer, nullable=False)
    experience_rating = Column(Integer, nullable=False)
    cabin_rating = Column(Integer, nullable=False)
    food_rating = Column(Integer, nullable=False)
    crew_rating = Column(Integer, nullable=False)
    cleanliness_rating = Column(Integer, nullable=False)

    likes_feedback = Column(Text, nullable=True)
    recommend_cruise = Column(Boolean, default=True)

    status = Column(SQLEnum(RatingStatusEnum), default=RatingStatusEnum.PUBLISHED)

    # Relationships
    booking = relationship("Booking", foreign_keys=[booking_id])
    cruise = relationship("Cruise", foreign_keys=[cruise_id])
    user = relationship("User", foreign_keys=[user_id])
