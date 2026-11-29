# app/models/user_preference.py
from sqlalchemy import Column, String, JSON

from app.models.base import BaseModel


class UserPreference(BaseModel):
    """
    Trip planner wizard selections keyed by client session id (e.g. trip-planner session_key).
    """

    __tablename__ = "user_preferences"

    session_id = Column(String(128), unique=True, nullable=False, index=True)
    destination_name = Column(String(255), nullable=True)
    cruise_name = Column(String(255), nullable=True)
    travel_month = Column(String(32), nullable=True)
    duration = Column(String(100), nullable=True)
    budget = Column(String(100), nullable=True)
    travel_style = Column(JSON, nullable=True)  # list[str] serialized as JSON

