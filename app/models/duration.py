from sqlalchemy import Column, Integer, String, Boolean, TIMESTAMP
from sqlalchemy.sql import func
from app.models.base import BaseModel 

class Duration(BaseModel):
    __tablename__ = "cruise_durations"
    category_name = Column(String(50), unique=True, nullable=False)
    category_name_ar = Column(String(100), nullable=True)
    min_nights = Column(Integer, nullable=False)
    max_nights = Column(Integer, nullable=False)
    is_active = Column(Boolean, default=True)
    is_deleted = Column(Boolean, default=False, nullable=True)
    
    
    # class Duration(Base):
    # __tablename__ = "cruise_durations"
    # id = Column(Integer, primary_key=True, index=True)
    # category_name = Column(String(50), unique=True, nullable=False)
    # min_nights = Column(Integer, nullable=False)
    # max_nights = Column(Integer, nullable=False)
    # is_active = Column(Boolean, default=True)
    # created_at = Column(TIMESTAMP, server_default=func.now())