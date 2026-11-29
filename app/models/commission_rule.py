from sqlalchemy import Column, Integer, String, Float, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class CommissionRule(BaseModel):
    __tablename__ = "commission_rules"

    partner_id = Column(Integer, ForeignKey("partners.id"), nullable=True)
    # "Per Booking": charged on every booking of `cruise_id` (the only rule type
    # now — older "Per Cruise" rules are renamed at startup and work the same)
    rule_type = Column(String(20), nullable=False, default="Per Booking")
    cruise_id = Column(Integer, ForeignKey("cruises.id"), nullable=True)
    commission_percentage = Column(Float, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    # Commission type: "percentage" (default) or "flat" (fixed $ per booking)
    commission_type = Column(String(20), nullable=False, default="percentage")
    flat_amount = Column(Float, nullable=True)  # used only when commission_type == "flat"

    # True once an admin has explicitly entered/saved a real commission value for this
    # rule (as opposed to the 0% placeholder auto-created when a cruise is added).
    # Gates whether the linked cruise is visible in admin/public listings.
    is_configured = Column(Boolean, default=False, nullable=False)

    partner = relationship("Partner", foreign_keys=[partner_id])
    cruise = relationship("Cruise", foreign_keys=[cruise_id])
