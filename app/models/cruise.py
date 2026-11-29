# from sqlalchemy import Column, String, Integer, Float, Date, ForeignKey, Boolean, Text
# from sqlalchemy.orm import relationship
# from app.models.base import BaseModel

# class Cruise(BaseModel):
#     __tablename__ = "cruises"
#     __table_args__ = {'extend_existing': True}
    
#     name = Column(String(200), nullable=False)
#     description = Column(Text, nullable=True)
#     destination = Column(String(100), nullable=False)
#     duration_days = Column(Integer, nullable=False)
#     duration_nights = Column(Integer, nullable=False)
#     base_price = Column(Float, nullable=False)
#     currency = Column(String(10), default="EGP")
#     departure_port = Column(String(100), nullable=False)
#     arrival_port = Column(String(100), nullable=False)
#     route_type = Column(String(50), nullable=False)
#     start_date = Column(Date, nullable=False)
#     end_date = Column(Date, nullable=False)
#     status = Column(String(20), default="active")
#     max_capacity = Column(Integer, nullable=True)
#     is_featured = Column(Boolean, default=False)
    
#     admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
#     vendor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    
#     # Relationships
#     admin = relationship("Admin", back_populates="cruises", foreign_keys=[admin_id])
#     vendor = relationship("User", back_populates="cruises", foreign_keys=[vendor_id])
#     images = relationship("CruiseImage", back_populates="cruise")
#     bookings = relationship("Booking", back_populates="cruise")
    
    
from sqlalchemy import Column, String, Integer, Float, Date, ForeignKey, Boolean, Text, DateTime, Enum as SQLEnum
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
from datetime import datetime
import enum


class CruiseStatusEnum(str, enum.Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class Cruise(BaseModel):
    __tablename__ = "cruises"

    # Frontend form fields
    cruiseName = Column("cruise_name", String(200), nullable=False)
    cruisePort = Column("cruise_port", Text, nullable=False)   # JSON array of port names
    cruiseLine = Column("cruise_line", String(100), nullable=False)
    Destination = Column("destination", String(100), nullable=False)
    Duration = Column("duration", String(50), nullable=False)
    shipName = Column("ship_name", String(100), nullable=False)
    Status = Column("status", SQLEnum(CruiseStatusEnum), default=CruiseStatusEnum.ACTIVE)
    Description = Column("description", Text, nullable=True)
    base_price = Column(Float, nullable=True)

    # Listing form (Add/Edit Cruise): where the cruise departs from, and the
    # route legs with their on-shore programs — a JSON array of
    # {"start_port", "start_programs", "dest_port", "dest_programs"}.
    # cruisePort above is kept in sync with the legs' port names so everything
    # that reads the plain ports list (route map, recommendations) still works.
    starting_point = Column(String(150), nullable=True)
    itinerary = Column(Text, nullable=True)

    # Sailing schedule & capacity: the first sailing (Start / Return Sailing in
    # the form) and the next sailings after it — a JSON list of {"start", "end"}
    # (app/services/cruise_schedule.py)
    sailing_start_date = Column(Date, nullable=True)
    sailing_end_date = Column(Date, nullable=True)
    next_sailings = Column(Text, nullable=True)
    # Booking closes this many days before each sailing departs (None: the day before)
    booking_close_days = Column(Integer, nullable=True)
    # Child fares (optional, app/services/child_fares.py): children up to the
    # free age travel free; older children up to the offer age get the offer —
    # a percentage ("percent", 1–99) or a fixed amount ("amount") off their fare.
    # (The offer age keeps its first column name, from when it was half price.)
    child_free_max_age = Column(Integer, nullable=True)
    child_offer_max_age = Column("child_half_max_age", Integer, nullable=True)
    child_offer_type = Column(String(10), nullable=True)
    child_offer_value = Column(Float, nullable=True)
    # Booking state ("open" / "closed") travelers who saved the cruise were last
    # pushed about (app/services/booking_status_alerts.py)
    booking_alert_state = Column(String(10), nullable=True)
    capacity = Column(Integer, nullable=True)
    available_seats = Column(Integer, nullable=True)

    # Arabic translations (auto-generated on save)
    cruiseName_ar = Column("cruise_name_ar", String(200), nullable=True)
    cruiseLine_ar = Column("cruise_line_ar", String(100), nullable=True)
    Destination_ar = Column("destination_ar", String(100), nullable=True)
    cruisePort_ar = Column("cruise_port_ar", String(100), nullable=True)
    Description_ar = Column("description_ar", Text, nullable=True)
    cruisePortNames_ar = Column("cruise_port_names_ar", Text, nullable=True)  # JSON array, same order as cruisePort
    shipName_ar = Column("ship_name_ar", String(100), nullable=True)

    # Rating (0–5, set by admin or computed from reviews)
    rating = Column(Float, nullable=True)

    # Sprint 4 – Recommendation tuning (Admin Story 4)
    # Legacy single-tag (kept for backward compat with Listing.jsx inline tag)
    recommendation_tag = Column(String(20), nullable=True)
    # Multi-tag booleans (used by Recommendation Management page)
    tag_featured        = Column(Boolean, default=False, nullable=False, server_default="false")
    tag_promotional     = Column(Boolean, default=False, nullable=False, server_default="false")
    tag_high_priority   = Column(Boolean, default=False, nullable=False, server_default="false")
    # Display section controls
    show_recommended    = Column(Boolean, default=True,  nullable=False, server_default="true")
    show_similar        = Column(Boolean, default=True,  nullable=False, server_default="true")
    show_trending       = Column(Boolean, default=True,  nullable=False, server_default="true")

    # Soft delete
    is_deleted = Column(Boolean, default=False, nullable=False)
    deleted_at = Column(DateTime, nullable=True)

    # Foreign Keys (owners)
    admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
    partner_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # Smart Trip Planner mapping FKs (nullable for backward compat)
    destination_id = Column(Integer, ForeignKey("destinations.id"), nullable=True)
    duration_id = Column(Integer, ForeignKey("cruise_durations.id"), nullable=True)
    budget_category_id = Column(Integer, ForeignKey("budget_categories.id"), nullable=True)
    cruise_master_id   = Column(Integer, ForeignKey("cruise_master.id"), nullable=True)

    # Relationships
    admin = relationship("Admin", back_populates="cruises", foreign_keys=[admin_id])
    partner = relationship("User", back_populates="cruises", foreign_keys=[partner_id])
    images = relationship("CruiseImage", back_populates="cruise", cascade="all, delete-orphan")
    bookings = relationship("Booking", back_populates="cruise", cascade="all, delete-orphan")
    cruise_master = relationship("CruiseMaster", back_populates="cruises")

    # Price overrides
    price_overrides = relationship(
        "PriceOverride",
        back_populates="cruise",
        cascade="all, delete-orphan",
    )

    # Many-to-many travel style tags
    travel_styles = relationship(
        "TravelStyle",
        secondary="cruise_travel_styles",
        backref="cruises",
        lazy="subquery",
    )

    # Sprint 5
    cabins    = relationship("Cabin",    back_populates="cruise", cascade="all, delete-orphan")
    discounts = relationship("Discount", back_populates="cruise", cascade="all, delete-orphan")