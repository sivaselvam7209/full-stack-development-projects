import enum
from sqlalchemy import Column, Integer, String, Enum, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class PartnerStatus(str, enum.Enum):
    ACTIVE = "Active"
    SUSPENDED = "Suspended"


class PartnerAccess(str, enum.Enum):
    ENABLED = "Enabled"
    DISABLED = "Disabled"


class Partner(BaseModel):
    """Admin-managed profile extension over a User row with role='partner'."""
    __tablename__ = "partners"

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, unique=True)
    company_name = Column(String(255), nullable=True)
    status = Column(Enum(PartnerStatus), default=PartnerStatus.ACTIVE, nullable=False)
    access = Column(Enum(PartnerAccess), default=PartnerAccess.ENABLED, nullable=False)

    created_by_admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
    suspended_by_admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
    suspended_at = Column(DateTime(timezone=True), nullable=True)
    # When set, the suspension auto-lifts on/after this date (partner can log in
    # again). NULL while suspended = indefinite suspension until admin reactivates.
    suspended_until = Column(DateTime(timezone=True), nullable=True)
    suspension_reason = Column(Text, nullable=True)
    # The partner's Stripe connected account (Stripe Connect) — payouts are
    # transferred to it and Stripe pays them out to the partner's bank
    stripe_account_id = Column(String(64), nullable=True)
    # The partner as a Stripe Global Payouts recipient (Accounts v2) — for banks
    # Connect can't reach from iCruise's Stripe account (Egypt, UAE, …)
    stripe_recipient_id = Column(String(64), nullable=True)

    user = relationship("User", backref="partner_profile", uselist=False, foreign_keys=[user_id])
