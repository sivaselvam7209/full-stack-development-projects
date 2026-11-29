from sqlalchemy import Column, Integer, String, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from app.db.base import Base

class CruiseImage(Base):
    __tablename__ = "cruise_images"

    id = Column(Integer, primary_key=True, index=True)
    image_url = Column(String, nullable=False)
    cruise_id = Column(Integer, ForeignKey("cruises.id"))
    is_primary = Column(Boolean, default=False)
    caption = Column(String, nullable=True)

    cruise = relationship("Cruise", back_populates="images")