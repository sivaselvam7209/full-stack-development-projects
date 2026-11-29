from sqlalchemy import Column, String, Enum as SQLEnum, Integer, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
import enum


class CruiseMasterStatusEnum(str, enum.Enum):
    ACTIVE = "Active"
    INACTIVE = "Inactive"


class CruiseMaster(BaseModel):
    __tablename__ = "cruise_master"

    cruise_name          = Column(String(255), nullable=False, index=True)   # the cruise LINE name
    listing_cruise_name  = Column(String(255), nullable=True, index=True)   # specific cruise in the listing
    cruise_code          = Column(String(50), nullable=False, index=True)
    status = Column(SQLEnum(CruiseMasterStatusEnum), default=CruiseMasterStatusEnum.ACTIVE, nullable=False)

    admin_id   = Column(Integer, ForeignKey("admins.id"), nullable=True)
    partner_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    cruises = relationship("Cruise", back_populates="cruise_master")
