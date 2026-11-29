from sqlalchemy import Column, String, Boolean
from app.models.base import BaseModel


class CountryList(BaseModel):
    __tablename__ = "country_list"

    name = Column(String(150), nullable=False, unique=True)
    is_custom = Column(Boolean, default=False, nullable=False)
