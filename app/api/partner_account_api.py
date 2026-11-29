from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.schemas.partner_account_schema import PartnerAccountCreate, PartnerAccountOut, PartnerAccountUpdate
from app.services import partner_bank_verification
from app.services.partner_account_service import PartnerAccountService
from app.services.partner_payout_schedule_service import PartnerPayoutScheduleService

router = APIRouter(prefix="/partner_account", tags=["Partner_account"])


def require_partner(current_user=Depends(get_current_user)):
    role = getattr(current_user.role, "value", current_user.role)
    if str(role).lower() != "partner":
        raise HTTPException(status_code=403, detail="Only partner")
    return current_user


@router.get("/admin/list")
def list_all_partner_accounts(admin=Depends(require_admin), db: Session = Depends(get_db)):
    """Admin-only: every partner's primary payout account, for the Partner
    Management dashboard's "Partner Account Details" section."""
    return PartnerAccountService(db).list_all_for_admin()


@router.get("/admin/partner-cruises")
def partner_cruise_details(admin=Depends(require_admin), db: Session = Depends(get_db)):
    """Admin "Partner's Cruise Details" table: each partner's cruises with
    duration, base price, cabins, ports covered and status."""
    return PartnerAccountService(db).partner_cruise_details()


@router.get("/admin/payout-overview")
def partner_payout_overview(admin=Depends(require_admin), db: Session = Depends(get_db)):
    """Admin "Partner Account Details" table: one row per partner cruise with
    the partner's payout account and that cruise's payment status."""
    return PartnerAccountService(db).payout_overview()


class MakePaymentRequest(BaseModel):
    partner_user_id: int
    cruise_id: int


@router.post("/admin/make-payment")
def make_partner_payment(payload: MakePaymentRequest, admin=Depends(require_admin), db: Session = Depends(get_db)):
    """Pay out everything still owed to the partner for one cruise."""
    return PartnerAccountService(db).make_payment(payload.partner_user_id, payload.cruise_id, getattr(admin, "id", None))


# ── Partner Payouts (one payment per partner sailing, the day before it sails:
#    Auto Pay through Stripe / Manual Pay) ──

class PartnerTarget(BaseModel):
    partner_user_id: int


class SailingTarget(PartnerTarget):
    cruise_id: int
    sailing_start: Optional[date] = None   # None: the flexible-date bookings


class ManualPayRequest(SailingTarget):
    transfer_reference: Optional[str] = Field(None, max_length=120)


@router.get("/admin/payouts")
def partner_payouts(admin=Depends(require_admin), db: Session = Depends(get_db)):
    """Admin "Partner Payouts" table: one row per partner sailing with its
    payment date (the day before it sails), status, payout fees, breakdown
    and the partner's payout details."""
    return PartnerPayoutScheduleService(db).overview()


@router.post("/admin/payouts/auto-pay")
def partner_auto_pay(payload: SailingTarget, admin=Depends(require_admin), db: Session = Depends(get_db)):
    """Pay the sailing through Stripe,
    minus the provider's fees — or, before its payment date, schedule it."""
    return PartnerPayoutScheduleService(db).auto_pay(
        payload.partner_user_id, payload.cruise_id, payload.sailing_start, getattr(admin, "id", None))


@router.post("/admin/payouts/manual-pay")
def partner_manual_pay(payload: ManualPayRequest, admin=Depends(require_admin), db: Session = Depends(get_db)):
    """Record the transfer the admin made for the sailing."""
    return PartnerPayoutScheduleService(db).manual_pay(
        payload.partner_user_id, payload.cruise_id, payload.sailing_start, getattr(admin, "id", None),
        payload.transfer_reference)


@router.post("/admin/payouts/cancel-auto-pay")
def partner_cancel_auto_pay(payload: SailingTarget, admin=Depends(require_admin), db: Session = Depends(get_db)):
    return PartnerPayoutScheduleService(db).cancel_schedule(payload.partner_user_id, payload.cruise_id, payload.sailing_start)


@router.post("/admin/payouts/verify-bank")
def partner_verify_bank(payload: PartnerTarget, admin=Depends(require_admin), db: Session = Depends(get_db)):
    """The admin confirmed the partner's changed bank details: they become the
    verified ones and replace the bank on Stripe."""
    return partner_bank_verification.verify_current(db, payload.partner_user_id)


@router.get("/bank-rules")
def bank_rules():
    """Worldwide bank rules for the partner bank form: per country its usual
    currency, IBAN or local account number, and which bank code Stripe needs
    (with Stripe's test numbers as examples)."""
    from app.services import bank_codes
    return bank_codes.rules_payload(partner_bank_verification.stripe_test_mode())


@router.get("/accounts", response_model=list[PartnerAccountOut])
def list_accounts(partner=Depends(require_partner), db: Session = Depends(get_db)):
    return PartnerAccountService(db).list_accounts(partner.id)


@router.post("/accounts", response_model=PartnerAccountOut, status_code=201)
def create_account(data: PartnerAccountCreate, partner=Depends(require_partner), db: Session = Depends(get_db)):
    return PartnerAccountService(db).create_account(partner.id, data)


@router.patch("/accounts/{account_id}", response_model=PartnerAccountOut)
def update_account(account_id: int, data: PartnerAccountUpdate, partner=Depends(require_partner), db: Session = Depends(get_db)):
    return PartnerAccountService(db).update_account(partner.id, account_id, data)


@router.delete("/accounts/{account_id}", status_code=204)
def delete_account(account_id: int, partner=Depends(require_partner), db: Session = Depends(get_db)):
    PartnerAccountService(db).delete_account(partner.id, account_id)
