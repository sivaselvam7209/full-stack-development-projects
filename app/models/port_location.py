from sqlalchemy import Column, Float, String

from app.models.base import BaseModel


class PortLocation(BaseModel):
    """Cached coordinates of a port-of-call name (geocoded once, then reused)
    so a cruise's route map / total-distance never re-queries the geocoder."""
    __tablename__ = "port_locations"

    name_key  = Column(String(150), nullable=False, unique=True, index=True)  # normalized lookup key
    name      = Column(String(150), nullable=False)                            # as first seen
    latitude  = Column(Float, nullable=True)                                   # NULL = geocoder found nothing
    longitude = Column(Float, nullable=True)
    source    = Column(String(20), nullable=False, default="geocoder")         # "static" | "geocoder" | "not_found"
