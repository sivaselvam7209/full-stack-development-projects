import enum
from sqlalchemy import Column, Integer, String, Float, Enum, ForeignKey

from app.models.base import BaseModel


class AgencyStatus(str, enum.Enum):
    ACTIVE = "Active"
    INACTIVE = "Inactive"


class DistributionAgency(BaseModel):
    """A B2B distribution partner (travel agency) that integrates with iCruise
    via an issued API key. Separate from `Partner` (cruise-owning operators)."""
    __tablename__ = "distribution_agencies"

    agency_code = Column(String(20), unique=True, nullable=False, index=True)
    name = Column(String(150), nullable=False)
    contact_phone = Column(String(30), nullable=False)
    contact_email = Column(String(150), nullable=False)
    status = Column(Enum(AgencyStatus), default=AgencyStatus.ACTIVE, nullable=False)
    commission_rate = Column(Float, nullable=False, default=0)
    total_users = Column(Integer, nullable=False, default=1)

    # The API key itself is never stored — only a hash (for future verification)
    # and the last 4 chars (for display, e.g. "sk_live_...ab12").
    api_key_hash = Column(String(128), nullable=True)
    api_key_last4 = Column(String(4), nullable=True)

    created_by_admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
