from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class PartnerAccount(BaseModel):
    """A partner's bank/payout account. A partner may hold several; exactly one
    is flagged primary — that's the account payouts go to."""
    __tablename__ = "partner_accounts"

    partner_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    account_holder_name = Column(String(100), nullable=False)
    account_type = Column(String(30), nullable=False)
    bank_name = Column(String(100), nullable=False)
    account_number = Column(String(40), nullable=False)   # local number or IBAN (up to 34)
    swift_bic = Column(String(11), nullable=False)
    currency = Column(String(3), nullable=False)
    # Bank country (ISO 3166 alpha-2) — read from the SWIFT/BIC (5th–6th letters)
    country = Column(String(2), nullable=True)
    # The country's local bank code: IFSC (India), routing number (US), sort
    # code (UK) or IBAN (UAE, Saudi Arabia, Egypt, Europe …)
    bank_code = Column(String(34), nullable=True)

    payout_method = Column(String(30), nullable=False, default="Bank Transfer", server_default="Bank Transfer")
    payout_currency = Column(String(3), nullable=False, default="USD", server_default="USD")
    min_payout_threshold = Column(Float, nullable=False, default=100, server_default="100")
    is_primary = Column(Boolean, nullable=False, default=False, server_default="false")

    # Bank details as first entered (or last verified by an admin), one hash per
    # field (app/services/partner_bank_verification.py). Payouts stop while the
    # current details differ from these.
    verified_snapshot = Column(Text, nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    details_changed_at = Column(DateTime(timezone=True), nullable=True)

    # The bank account iCruise registered for this account on the partner's
    # Stripe connected account, and the details it was registered with
    stripe_bank_account_id = Column(String(64), nullable=True)
    stripe_synced_signature = Column(String(64), nullable=True)
    stripe_synced_at = Column(DateTime(timezone=True), nullable=True)
    stripe_error = Column(Text, nullable=True)

    partner = relationship("User", foreign_keys=[partner_id])

    @property
    def bank_code_label(self) -> str:
        from app.services.bank_codes import code_label
        return code_label(self.country)

    @property
    def verification_state(self) -> str:
        """"new": added after the first account, not verified yet; "changed":
        edited since it was verified; "verified"."""
        from app.services.partner_bank_verification import changed_fields, is_new
        return "new" if is_new(self) else "changed" if changed_fields(self) else "verified"
