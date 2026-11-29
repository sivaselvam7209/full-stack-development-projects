from sqlalchemy import Column, Date, DateTime, Float, ForeignKey, Integer, String, Text

from app.models.base import BaseModel


class PartnerPayoutRun(BaseModel):
    """One payment of a partner's share for one payout week (Partner Management
    → Partner Payouts): an Auto Pay through Stripe or a Manual Pay the admin
    made by bank transfer. A completed run has one PartnerPayout row per booking it
    paid; a cancelled run moved no money (bank details didn't match, or Stripe
    declined) and says why."""
    __tablename__ = "partner_payout_runs"

    reference          = Column(String(40), unique=True, nullable=False, index=True)
    partner_id         = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    cruise_id          = Column(Integer, ForeignKey("cruises.id"), nullable=True, index=True)
    sailing_start      = Column(Date, nullable=True)      # NULL: flexible-date bookings
    sailing_end        = Column(Date, nullable=True)
    # The payout week it pays (Friday it starts on); NULL: flexible-date bookings
    week_start         = Column(Date, nullable=True, index=True)
    # stripe | manual — and the fees taken from the partner's share
    provider           = Column(String(10), nullable=True)
    gross_amount       = Column(Float, nullable=True)     # the partner's share before fees
    fee_amount         = Column(Float, nullable=True)
    fee_breakdown      = Column(Text, nullable=True)      # JSON lines from payout_fees.estimate
    mode               = Column(String(10), nullable=False)   # auto | manual
    status             = Column(String(15), nullable=False)   # scheduled | processing | completed | cancelled
    amount             = Column(Float, nullable=False, default=0)   # USD
    booking_count      = Column(Integer, nullable=False, default=0)
    account_currency   = Column(String(3), nullable=True)
    bank_summary       = Column(String(200), nullable=True)
    scheduled_for      = Column(Date, nullable=True)
    processed_at       = Column(DateTime(timezone=True), nullable=True)
    stripe_transfer_id = Column(String(64), nullable=True)
    manual_reference   = Column(String(120), nullable=True)
    reason             = Column(Text, nullable=True)
    admin_id           = Column(Integer, ForeignKey("admins.id"), nullable=True)
