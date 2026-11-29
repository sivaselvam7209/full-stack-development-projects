from sqlalchemy import Column, Integer, Float, String, ForeignKey, DateTime, func
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class CommissionRateHistory(BaseModel):
    __tablename__ = "commission_rate_history"

    rule_id    = Column(Integer, ForeignKey("commission_rules.id"), nullable=True)
    cruise_id  = Column(Integer, ForeignKey("cruises.id"),          nullable=True)

    old_type   = Column(String(20), nullable=True)   # "percentage" | "flat"
    new_type   = Column(String(20), nullable=True)

    old_pct    = Column(Float, nullable=True)         # previous commission_percentage
    new_pct    = Column(Float, nullable=True)         # new commission_percentage

    old_flat   = Column(Float, nullable=True)         # previous flat_amount
    new_flat   = Column(Float, nullable=True)         # new flat_amount

    changed_by = Column(String(150), nullable=True)   # admin display name
    note       = Column(String(500), nullable=True)

    effective_from = Column(DateTime(timezone=True), server_default=func.now())

    rule   = relationship("CommissionRule", foreign_keys=[rule_id])
    cruise = relationship("Cruise",         foreign_keys=[cruise_id])
