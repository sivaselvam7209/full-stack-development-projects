from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class CruiseChangeRequest(BaseModel):
    """Records partner requests to add, edit, or delete a cruise.
    status: pending | accepted | rejected
    request_type: add | edit | delete
    cruise_data: JSON-serialized cruise fields (None for delete)
    """
    __tablename__ = "cruise_change_requests"

    partner_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    cruise_id       = Column(Integer, ForeignKey("cruises.id"), nullable=True)   # None for ADD
    request_type    = Column(String(10), nullable=False)   # add | edit | delete
    status          = Column(String(10), default="pending", nullable=False)
    cruise_data     = Column(Text, nullable=True)           # JSON payload
    reject_reason   = Column(Text, nullable=True)
    reviewed_at     = Column(DateTime(timezone=True), nullable=True)

    partner = relationship("User",   foreign_keys=[partner_user_id])
    cruise  = relationship("Cruise", foreign_keys=[cruise_id])
