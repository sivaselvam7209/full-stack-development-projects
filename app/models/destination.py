from sqlalchemy import Boolean, Column, String, Text
from app.models.base import BaseModel


class Destination(BaseModel):
    __tablename__ = "destinations"
    name = Column(String(255), nullable=False, index=True)
    cruise_name = Column(String(255), nullable=True, index=True)
    name_ar = Column(String(255), nullable=True)
    cruise_name_ar = Column(String(255), nullable=True)
    code = Column(String(20), nullable=True)
    description = Column(Text, nullable=True)
    region = Column(String(100), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    is_deleted = Column(Boolean, default=False, nullable=True)
