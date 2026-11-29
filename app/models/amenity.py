from sqlalchemy import Column, Integer, String, Text, Boolean
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class Amenity(BaseModel):
    """Cabin amenity catalog entry (Sprint 9A cabin builder).

    `amenity_type` / `tier` are used by the deliberate admin catalog-management
    flow (see app/services/amenity_service.py) and are nullable here because the
    cabin builder (CruiseService.create_aminites/update_aminites) also
    get-or-creates a bare-bones row (name only) the first time a free-text
    amenity name is typed into a cabin's amenities list.
    """
    __tablename__ = "amenities"

    name = Column(String(150), nullable=False, unique=True)
    amenity_type = Column(String(100), nullable=True)
    category = Column(String(50), nullable=True, default="CABIN_AMENITY")
    tier = Column(String(50), nullable=True)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)

    cabin_links = relationship("CabinAmenity", back_populates="amenity", cascade="all, delete-orphan")
