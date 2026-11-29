import enum

from sqlalchemy import Column, String, Integer, Boolean
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


# class AdminLogin(str, enum.Enum):
#     admin="admin"
#     PARTNER = "partner"
class Admin(BaseModel):
    __tablename__ = "admins"
    __table_args__ = {'extend_existing': True}  # Add this line
    
    email = Column(String(255), nullable=False, unique=True, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(50), default="admin")
    is_active = Column(Boolean, default=True)
    profile_image = Column(String(500), nullable=True)
    
    # Relationships
    cruises = relationship("Cruise", back_populates="admin", foreign_keys="Cruise.admin_id")
    password_history = relationship("AdminPasswordHistory", back_populates="admin", cascade="all, delete-orphan")