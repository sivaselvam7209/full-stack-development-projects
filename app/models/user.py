from sqlalchemy import Column, String, Integer, Boolean, Enum, DateTime
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
import enum


class UserRole(str, enum.Enum):
    TRAVELER = "traveler"
    #VENDOR = "vendor"
    PARTNER = "partner"


class User(BaseModel):
    __tablename__ = "users"
    __table_args__ = {'extend_existing': True}
    
    full_name = Column(String(100), nullable=True)
    full_name_ar = Column(String(100), nullable=True)
    email = Column(String(255), nullable=False, unique=True, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), nullable=False,default=UserRole.TRAVELER)
    preferred_language = Column(String(10), default="en")
    location = Column(String(255), nullable=True)
    profile_image = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True)
    mobile_number = Column(String(20),unique=True,  nullable=True)
    security_question = Column(String(255), nullable=True)
    security_answer = Column(String(255), nullable=True)
    last_login_at = Column(DateTime, nullable=True)
    password_expiry_notified = Column(Boolean, default=False, nullable=False)
    password_expiry_reminder_sent = Column(Boolean, default=False, nullable=True)
    password_expiry_last_prompted = Column(DateTime, nullable=True)
    # is_email_verified = Column(Boolean, default=False)
    # otp = Column(String(6), nullable=True)
    # otp_expiry = Column(DateTime, nullable=True)

    # Relationships
    cruises = relationship("Cruise", back_populates="partner", foreign_keys="Cruise.partner_id")
    bookings = relationship("Booking", back_populates="user")
    cruise_requests = relationship("CruiseRequest", back_populates="vendor", foreign_keys="CruiseRequest.vendor_id")
    password_history = relationship("UserPasswordHistory", back_populates="user", cascade="all, delete-orphan")
    # partner_agencies = relationship("PartnerAgency", back_populates="vendor")