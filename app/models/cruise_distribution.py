from sqlalchemy import Column, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class CruiseDistribution(BaseModel):
    """A cruise the admin has opened up to a B2B distribution agency
    ("External Distribution" on the Listings page). One row per cruise/agency."""
    __tablename__ = "cruise_distributions"
    __table_args__ = (UniqueConstraint("cruise_id", "agency_id", name="uq_cruise_distribution"),)

    cruise_id = Column(Integer, ForeignKey("cruises.id", ondelete="CASCADE"), nullable=False, index=True)
    agency_id = Column(Integer, ForeignKey("distribution_agencies.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_by_admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)

    agency = relationship("DistributionAgency")
