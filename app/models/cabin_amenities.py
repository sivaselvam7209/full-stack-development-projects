from sqlalchemy import Column, Integer, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class CabinAmenity(BaseModel):
    """Join table linking a Cabin to one of its Amenity rows (Sprint 9A cabin builder)."""
    __tablename__ = "cabin_amenities"
    __table_args__ = (
        UniqueConstraint("cabin_id", "amenity_id", name="uq_cabin_amenities_cabin_amenity"),
    )

    cabin_id = Column(Integer, ForeignKey("cabins.id", ondelete="CASCADE"), nullable=False)
    amenity_id = Column(Integer, ForeignKey("amenities.id", ondelete="CASCADE"), nullable=False)

    cabin = relationship("Cabin", back_populates="amenity_links")
    amenity = relationship("Amenity", back_populates="cabin_links")
