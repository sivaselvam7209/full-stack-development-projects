from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.partner import Partner
from app.models.partner_account import PartnerAccount
from app.repositories.partner_account_repository import PartnerAccountRepository
from app.schemas.partner_account_schema import PartnerAccountCreate, PartnerAccountUpdate
from app.services import bank_codes, partner_bank_verification as bank_check

MAX_ACCOUNTS_PER_PARTNER = 5


class PartnerAccountService:
    """A partner's bank/payout accounts. Invariant: a partner with at least one
    account always has exactly one primary account."""

    def __init__(self, db: Session):
        self.db = db
        self.repo = PartnerAccountRepository(db)

    def _get_owned(self, partner_id: int, account_id: int) -> PartnerAccount:
        account = self.repo.get_for_partner(partner_id, account_id)
        if not account:
            raise HTTPException(status_code=404, detail="Account not found")
        return account

    def _assert_not_duplicate(self, partner_id: int, account_number: str, swift_bic: str, exclude_id: int = None):
        for acct in self.repo.list_for_partner(partner_id):
            if acct.id != exclude_id and acct.account_number == account_number and acct.swift_bic == swift_bic:
                raise HTTPException(status_code=409, detail="This bank account is already saved")

    @staticmethod
    def _bank_fields(values: dict, account: PartnerAccount = None) -> None:
        """Worldwide bank rules (app/services/bank_codes.py): the country from
        the SWIFT/BIC, the account number or IBAN and the country's bank code
        checked and normalised, and known currencies."""
        swift = values.get("swift_bic", account.swift_bic if account else None)
        country = bank_codes.country_from_swift(swift)
        if not country:
            raise HTTPException(status_code=400, detail="The SWIFT/BIC must include the bank's country (letters 5–6).")
        given = values.pop("country", None)
        if given and given != country:
            raise HTTPException(status_code=400, detail=f"Country must match the SWIFT/BIC bank country ({country}).")
        number = values.get("account_number", account.account_number if account else None)
        rules = bank_codes.rules(country)
        number = bank_codes.normalize(number) if rules["account"] == "iban" else "".join(str(number or "").split()).upper()
        problem = bank_codes.account_error(country, number)
        if problem:
            raise HTTPException(status_code=400, detail=problem)
        code = bank_codes.normalize(values.get("bank_code", account.bank_code if account else None)) or None
        if rules["routing"] != "code":
            code = None   # the SWIFT/BIC or the account number identifies the bank
        problem = bank_codes.code_error(country, code)
        if problem:
            raise HTTPException(status_code=400, detail=problem)
        for field in ("currency", "payout_currency"):
            if values.get(field) is not None:
                values[field] = str(values[field]).upper()
                if not bank_codes.known_currency(values[field]):
                    raise HTTPException(status_code=400, detail=f"Unknown currency {values[field]}.")
        values["account_number"] = number
        values["country"] = country
        values["bank_code"] = code

    def _has_payout_history(self, partner_id: int) -> bool:
        """Paid before, or linked to Stripe: a new account isn't a first entry."""
        from app.models.partner_payout import PartnerPayout
        partner = self.db.query(Partner).filter(Partner.user_id == partner_id).first()
        if partner and partner.stripe_account_id:
            return True
        return self.db.query(PartnerPayout.id).filter(PartnerPayout.partner_id == partner_id).first() is not None

    def list_accounts(self, partner_id: int) -> list[PartnerAccount]:
        return self.repo.list_for_partner(partner_id)

    def create_account(self, partner_id: int, data: PartnerAccountCreate) -> PartnerAccount:
        existing = self.repo.list_for_partner(partner_id)
        if len(existing) >= MAX_ACCOUNTS_PER_PARTNER:
            raise HTTPException(status_code=400, detail=f"You can save up to {MAX_ACCOUNTS_PER_PARTNER} accounts")
        values = data.model_dump(mode="json")
        self._bank_fields(values)
        self._assert_not_duplicate(partner_id, values["account_number"], values["swift_bic"])
        make_primary = values.pop("is_primary") or not existing
        if make_primary:
            self.repo.clear_primary(partner_id)
        account = PartnerAccount(partner_id=partner_id, is_primary=make_primary, **values)
        if existing or self._has_payout_history(partner_id):
            bank_check.mark_new(account)    # another bank: an admin verifies it before it can be paid
        else:
            bank_check.mark_verified(account)   # first entry: these are the verified details
        self.db.add(account)
        self.db.commit()
        if make_primary:
            bank_check.sync_primary(self.db, partner_id)
        self.db.refresh(account)
        return account

    def update_account(self, partner_id: int, account_id: int, data: PartnerAccountUpdate) -> PartnerAccount:
        account = self._get_owned(partner_id, account_id)
        values = data.model_dump(mode="json", exclude_unset=True, exclude_none=True)

        if "account_number" in values or "swift_bic" in values:
            self._assert_not_duplicate(
                partner_id,
                values.get("account_number", account.account_number),
                values.get("swift_bic", account.swift_bic),
                exclude_id=account.id,
            )

        self._bank_fields(values, account)
        want_primary = values.pop("is_primary", None)
        if want_primary is True:
            self.repo.clear_primary(partner_id, except_id=account.id)
            account.is_primary = True
        elif want_primary is False and account.is_primary:
            raise HTTPException(status_code=400, detail="Set another account as primary instead")

        for key, value in values.items():
            setattr(account, key, value)
        # A real change keeps payouts on hold until an admin verifies it
        bank_check.after_partner_edit(account)
        self.db.commit()
        if account.is_primary:
            bank_check.sync_primary(self.db, partner_id)
        self.db.refresh(account)
        return account

    def delete_account(self, partner_id: int, account_id: int) -> None:
        account = self._get_owned(partner_id, account_id)
        was_primary = account.is_primary
        self.db.delete(account)
        self.db.flush()
        if was_primary:
            replacement = self.repo.get_primary(partner_id)
            if replacement:
                replacement.is_primary = True
        self.db.commit()
        if was_primary:
            bank_check.sync_primary(self.db, partner_id)

    def list_all_for_admin(self) -> list[dict]:
        """Admin view: every partner with their primary payout account (if any)
        — powers the Partner Management "Partner Account Details" table."""
        results = []
        for p in self.db.query(Partner).all():
            if not p.user:
                continue
            accounts = self.repo.list_for_partner(p.user_id)
            primary = next((a for a in accounts if a.is_primary), accounts[0] if accounts else None)
            results.append({
                "partner_user_id": p.user_id,
                "partner_name": p.user.full_name or "",
                "company_name": p.company_name or "",
                "email": p.user.email,
                "has_account": primary is not None,
                "account_count": len(accounts),
                "account_holder_name": primary.account_holder_name if primary else None,
                "account_type": primary.account_type if primary else None,
                "bank_name": primary.bank_name if primary else None,
                "account_number": primary.account_number if primary else None,
                "swift_bic": primary.swift_bic if primary else None,
                "currency": primary.currency if primary else None,
                "payout_method": primary.payout_method if primary else None,
                "payout_currency": primary.payout_currency if primary else None,
                "min_payout_threshold": primary.min_payout_threshold if primary else None,
            })
        return results

    # ── Admin: Partner's Cruise Details table ─────────────────────────────

    def partner_cruise_details(self) -> list[dict]:
        """One row per partner cruise: duration, base price, cabins, the ports
        it covers in order and whether it is active (partners without a
        cruise get one empty row)."""
        import json
        from app.models.cruise import Cruise, CruiseStatusEnum

        rows = []
        partners = [p for p in self.db.query(Partner).all() if p.user]
        partners.sort(key=lambda p: (p.user.full_name or p.user.email or "").lower())
        for p in partners:
            cruises = (self.db.query(Cruise)
                       .filter(Cruise.partner_id == p.user_id, Cruise.is_deleted == False)  # noqa: E712
                       .order_by(Cruise.cruiseName).all())
            base = {"partner_user_id": p.user_id, "partner_name": p.user.full_name or p.user.email,
                    "company_name": p.company_name or ""}
            if not cruises:
                rows.append({**base, "cruise_id": None})
                continue
            for c in cruises:
                try:
                    ports = [str(x).strip() for x in json.loads(c.cruisePort or "[]") if str(x).strip()]
                except (TypeError, ValueError):
                    ports = [x.strip() for x in str(c.cruisePort or "").split(",") if x.strip()]
                if not ports:
                    ports = [x for x in (c.starting_point, c.Destination) if x]
                rows.append({
                    **base,
                    "cruise_id": c.id,
                    "cruise_name": c.cruiseName,
                    "duration": c.Duration,
                    "base_price": c.base_price,
                    "cabins": sorted({cab.cabin_type for cab in c.cabins if cab.cabin_type}),
                    "ports": ports,
                    "status": "Active" if c.Status == CruiseStatusEnum.ACTIVE else "Inactive",
                })
        return rows

    # ── Admin: Partner Account Details table (payout per partner cruise) ───

    def _payout_figures(self, cruise_ids: list) -> dict:
        """{cruise_id: {"pending": [bookings], "pending_amount", "paid_amount", "paid_count"}}
        from the confirmed bookings of those cruises and the payouts already made."""
        from sqlalchemy import func
        from app.models.booking import Booking
        from app.models.partner_payout import PartnerPayout

        figures = {cid: {"pending": [], "pending_amount": 0.0, "paid_amount": 0.0, "paid_count": 0} for cid in cruise_ids}
        if not cruise_ids:
            return figures
        bookings = (
            self.db.query(Booking)
            .filter(Booking.cruise_id.in_(cruise_ids), func.lower(Booking.booking_status) == "confirmed")
            .all()
        )
        paid = {
            p.booking_id: p
            for p in self.db.query(PartnerPayout).filter(PartnerPayout.booking_id.in_([b.id for b in bookings]))
        } if bookings else {}
        for b in bookings:
            share = float(b.total_amount or 0) - float(b.commission_amount or 0)
            entry = figures[b.cruise_id]
            if b.id in paid:
                entry["paid_amount"] += float(paid[b.id].payout_amount or 0)
                entry["paid_count"] += 1
            else:
                entry["pending"].append(b)
                entry["pending_amount"] += share
        return figures

    @staticmethod
    def _account_out(account):
        if not account:
            return None
        return {
            "account_holder_name": account.account_holder_name,
            "account_type": account.account_type,
            "bank_name": account.bank_name,
            "account_number": account.account_number,
            "swift_bic": account.swift_bic,
            "currency": account.currency,
            "country": account.country,
            "bank_code": account.bank_code,
            "bank_code_label": account.bank_code_label,
            "account_label": "IBAN" if bank_codes.rules(account.country)["account"] == "iban" else "Account Number",
            "stripe_supported": bank_codes.rules(account.country)["stripe_listed"],
            "payout_method": account.payout_method,
            "payout_currency": account.payout_currency,
            "min_payout_threshold": account.min_payout_threshold,
            "verification": bank_check.status_out(account),
        }

    def payout_overview(self) -> list[dict]:
        """One row per partner cruise: who owns it, the partner's primary payout
        account, and how much of that cruise's confirmed bookings is still owed."""
        from app.models.cruise import Cruise

        partners = [p for p in self.db.query(Partner).all() if p.user]
        cruises = (
            self.db.query(Cruise)
            .filter(Cruise.partner_id.in_([p.user_id for p in partners]), Cruise.is_deleted == False)  # noqa: E712
            .order_by(Cruise.id.desc())
            .all()
        ) if partners else []
        by_partner: dict = {}
        for cruise in cruises:
            by_partner.setdefault(cruise.partner_id, []).append(cruise)
        figures = self._payout_figures([c.id for c in cruises])

        rows = []
        for p in partners:
            accounts = self.repo.list_for_partner(p.user_id)
            primary = next((a for a in accounts if a.is_primary), accounts[0] if accounts else None)
            base = {
                "partner_user_id": p.user_id,
                "partner_name": p.user.full_name or p.user.email,
                "company_name": p.company_name or "",
                "email": p.user.email,
                "has_account": primary is not None,
                "account": self._account_out(primary),
            }
            owned = by_partner.get(p.user_id) or [None]
            for cruise in owned:
                fig = figures.get(cruise.id) if cruise else None
                pending_count = len(fig["pending"]) if fig else 0
                if pending_count:
                    payment_status = "Payment Pending"
                elif fig and fig["paid_count"]:
                    payment_status = "Payment Completed"
                else:
                    payment_status = "No Payout Due"
                rows.append({
                    **base,
                    "cruise_id": cruise.id if cruise else None,
                    "cruise_name": cruise.cruiseName if cruise else None,
                    "payment_status": payment_status,
                    "pending_amount": round(fig["pending_amount"], 2) if fig else 0,
                    "pending_count": pending_count,
                    "paid_amount": round(fig["paid_amount"], 2) if fig else 0,
                    "paid_count": fig["paid_count"] if fig else 0,
                })
        return rows

    def make_payment(self, partner_user_id: int, cruise_id: int, admin_id=None) -> dict:
        """Pay the partner everything still owed on one cruise: records a payout
        for each of its confirmed, not-yet-paid bookings under one reference."""
        import uuid
        from datetime import datetime, timezone
        from app.models.cruise import Cruise
        from app.models.partner_payout import PartnerPayout

        cruise = self.db.query(Cruise).filter(
            Cruise.id == cruise_id,
            Cruise.partner_id == partner_user_id,
            Cruise.is_deleted == False,  # noqa: E712
        ).first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise not found for this partner")

        accounts = self.repo.list_for_partner(partner_user_id)
        primary = next((a for a in accounts if a.is_primary), accounts[0] if accounts else None)
        if not primary:
            raise HTTPException(status_code=400, detail="This partner has not added a payout account yet.")

        fig = self._payout_figures([cruise.id])[cruise.id]
        pending = fig["pending"]
        if not pending:
            raise HTTPException(status_code=400, detail="There is no pending payout for this cruise.")

        # Same rule as Partner Payouts: no money to bank details that changed
        # after they were verified, or that don't match Stripe
        check = bank_check.check_before_payment(self.db, partner_user_id, require_stripe=False)
        self.db.commit()
        if not check.ok:
            raise HTTPException(status_code=409, detail=check.reason)

        now = datetime.now(timezone.utc)
        reference = f"PAY-{now:%Y%m%d}-{uuid.uuid4().hex[:6].upper()}"
        note = f"{primary.payout_method} to {primary.bank_name} (account ending {str(primary.account_number)[-4:]})"
        total = 0.0
        for booking in pending:
            amount     = float(booking.total_amount or 0)
            commission = float(booking.commission_amount or 0)
            total += amount - commission
            self.db.add(PartnerPayout(
                booking_id=booking.id,
                partner_id=partner_user_id,
                booking_amount=round(amount, 2),
                commission_amount=round(commission, 2),
                payout_amount=round(amount - commission, 2),
                status="processed",
                reference=reference,
                notes=note,
                processed_by_admin_id=admin_id,
                processed_at=now,
            ))
        try:
            self.db.commit()
        except IntegrityError:
            # partner_payouts.booking_id is unique: another admin request paid
            # (some of) these bookings between our read and this commit.
            self.db.rollback()
            raise HTTPException(
                status_code=409,
                detail="A payout for this cruise was just processed. Refresh to see what is still pending.",
            )

        # Best-effort: tell the partner their payout went out
        try:
            from app.services.notification_service import NotificationService
            NotificationService(self.db).create(
                type="payout_processed",
                title="Payout Processed",
                message=f"{cruise.cruiseName}: {total:,.2f} USD paid out for {len(pending)} booking(s)",
                reference=reference,
                section="bookings",
                partner_id=partner_user_id,
            )
        except Exception:
            import logging
            logging.getLogger(__name__).exception("Payout notification failed")

        return {
            "reference": reference,
            "cruise_id": cruise.id,
            "cruise_name": cruise.cruiseName,
            "paid_count": len(pending),
            "amount": round(total, 2),
            "payment_status": "Payment Completed",
        }
