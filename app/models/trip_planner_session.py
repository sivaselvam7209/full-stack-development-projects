from sqlalchemy import Column, String, Integer, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class TripPlannerSession(BaseModel):
    """
    Stores the state of a traveller's Smart Trip Planner wizard session.
    Each step is persisted so the user can go back and edit answers.
    """
    __tablename__ = "trip_planner_sessions"

    # Unique session identifier (UUID string) - no login required
    session_key = Column(String(64), unique=True, nullable=False, index=True)

    # Optional link to a logged-in user
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Step 1 – Destination
    destination_id = Column(Integer, ForeignKey("destinations.id", ondelete="SET NULL"), nullable=True)
    destination_text = Column(String(200), nullable=True)   # manual input fallback

    # Step 2 – Cruise Selection
    selected_cruise_id = Column(Integer, ForeignKey("cruises.id", ondelete="SET NULL"), nullable=True)

    # Step 3 – Travel Date
    travel_month = Column(String(7), nullable=True)    # format: "YYYY-MM"
    is_flexible_date = Column(Boolean, default=False)

    # Step 4 – Duration
    duration_id = Column(Integer, ForeignKey("cruise_durations.id", ondelete="SET NULL"), nullable=True)

    # Step 5 – Budget
    budget_category_id = Column(Integer, ForeignKey("budget_categories.id", ondelete="SET NULL"), nullable=True)

    # Step 6 – Travel Style
    travel_style_id = Column(Integer, ForeignKey("travel_style_tags.id", ondelete="SET NULL"), nullable=True)

    # Wizard progress
    current_step     = Column(Integer, default=1)   # 1-6
    is_completed     = Column(Boolean, default=False)
    booking_reference = Column(String(50), nullable=True)

    # Relationships (for eager reads in recommendations)
    destination     = relationship("Destination",    foreign_keys=[destination_id],     lazy="joined")
    selected_cruise = relationship("Cruise",         foreign_keys=[selected_cruise_id], lazy="joined")
    duration        = relationship("Duration",       foreign_keys=[duration_id],        lazy="joined")
    budget_category = relationship("BudgetCategory", foreign_keys=[budget_category_id], lazy="joined")
    travel_style    = relationship("TravelStyle",    foreign_keys=[travel_style_id],    lazy="joined")
    bookings        = relationship("Booking",        back_populates="session",          foreign_keys="[Booking.session_id]")
