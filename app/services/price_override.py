from sqlalchemy.orm import Session, joinedload
from sqlalchemy.exc import SQLAlchemyError
from fastapi import HTTPException
from datetime import date, datetime, timezone
from typing import List, Optional, Dict, Any
from decimal import Decimal
import logging

from app.models.cruise import Cruise
from app.models.price_override import PriceOverride
from app.repositories.price_override import PriceOverrideRepository
from app.services.cruise_alternative_alerts import listing_snapshot, notify_cheaper_alternative
from app.schemas.price_override import (
    PriceOverrideUpdate,
    PriceOverrideResponse,
    CruisePricingRow,
    PriceOverrideStatusResponse,
)

logger = logging.getLogger(__name__)

MAX_OVERRIDE_AMOUNT = Decimal("1000000.00")
MAX_OVERRIDE_DAYS = 365
MIN_OVERRIDE_AMOUNT = Decimal("1.00")


class PriceOverrideValidationError(ValueError):
    pass


def _get_current_date() -> date:
    return datetime.now(timezone.utc).date()


def _base_price(cruise: Cruise) -> Decimal:
    if cruise.base_price is not None:
        return Decimal(str(cruise.base_price))
    return Decimal("0.00")


def _days_remaining(end_date: date) -> Optional[int]:
    today = _get_current_date()
    if end_date < today:
        return None
    return (end_date - today).days


def _is_window_active(override: PriceOverride) -> bool:
    if not override or not override.is_active:
        return False
    today = _get_current_date()
    return override.start_date <= today <= override.end_date


def _calculate_effective_price(base: Decimal, override: Optional[PriceOverride]) -> Decimal:
    if not override or not _is_window_active(override):
        return base
    override_amount = Decimal(str(override.override_amount))
    if override.override_type == "increase":
        return base + override_amount
    else:
        result = base - override_amount
        return max(Decimal("0.00"), result)


def _first_day_in_effect(notified_at: Optional[datetime], start_date: Optional[date]) -> bool:
    """An override / discount the hourly check sees in effect for the first time:
    never checked while active, or last checked before its current window began."""
    if notified_at is None:
        return True
    return bool(start_date) and notified_at.date() < start_date


def _override_display(override: Optional[PriceOverride], is_active: bool) -> str:
    if not override or not is_active:
        return "None"
    sign = "+" if override.override_type == "increase" else "-"
    amount = Decimal(str(override.override_amount))
    return f"${amount:.0f}{sign}"


def _validate_override_data(override_type, override_amount, start_date, end_date, base_price):
    override_amount_decimal = Decimal(str(override_amount))
    if base_price <= Decimal("0.00"):
        raise PriceOverrideValidationError(
            f"Cannot set price override. Base price (${base_price:.2f}) must be greater than $0."
        )
    if override_type not in ["increase", "decrease"]:
        raise PriceOverrideValidationError("Override type must be 'increase' or 'decrease'")
    if override_amount_decimal < MIN_OVERRIDE_AMOUNT:
        raise PriceOverrideValidationError(f"Override amount must be at least ${MIN_OVERRIDE_AMOUNT}")
    if override_amount_decimal > MAX_OVERRIDE_AMOUNT:
        raise PriceOverrideValidationError(f"Override amount cannot exceed ${MAX_OVERRIDE_AMOUNT}")
    if override_type == "decrease" and override_amount_decimal > base_price:
        raise PriceOverrideValidationError(
            f"Decrease amount (${override_amount_decimal:.2f}) cannot exceed base price (${base_price:.2f})."
        )
    today = _get_current_date()
    if start_date < today:
        raise PriceOverrideValidationError("Start date cannot be in the past")
    if end_date < start_date:
        raise PriceOverrideValidationError("End date must be after or equal to start date")
    duration_days = (end_date - start_date).days + 1
    if duration_days > MAX_OVERRIDE_DAYS:
        raise PriceOverrideValidationError(f"Override duration cannot exceed {MAX_OVERRIDE_DAYS} days.")


def _to_override_response(override: PriceOverride, base: Decimal) -> PriceOverrideResponse:
    is_active = _is_window_active(override)
    days_rem = _days_remaining(override.end_date) if is_active else None
    effective_price = _calculate_effective_price(base, override if is_active else None)
    return PriceOverrideResponse(
        id=override.id,
        cruise_id=override.cruise_id,
        cruise_name=override.cruise.cruiseName if override.cruise else None,
        base_price=float(base),
        effective_price=float(effective_price),
        override_type=override.override_type,
        override_amount=float(override.override_amount),
        start_date=override.start_date,
        end_date=override.end_date,
        is_active=is_active,
        days_remaining=days_rem,
    )


class PriceOverrideService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = PriceOverrideRepository(db)

    def list_cruise_pricing(self, admin_id: int) -> List[CruisePricingRow]:
        try:
            # Platform-wide, same as the "Add / Modify Cruise" table above it —
            # not scoped to the currently logged-in admin. Cruises created by a
            # partner have admin_id = None, and a cruise created by one admin
            # must stay manageable after a different admin account logs in.
            cruises = (
                self.db.query(Cruise)
                .options(joinedload(Cruise.price_overrides))
                .filter(Cruise.is_deleted == False, Cruise.base_price > 0)
                .order_by(Cruise.id.desc())
                .all()
            )
            rows = []
            for cruise in cruises:
                try:
                    base = _base_price(cruise)
                    override = self.repo.get_any_for_cruise(cruise.id)
                    is_active = override and _is_window_active(override)
                    days_remaining = None
                    days_remaining_display = "None"
                    if override and is_active:
                        days_remaining = _days_remaining(override.end_date)
                        if days_remaining is not None:
                            days_remaining_display = f"{days_remaining} Days"
                    effective_price = _calculate_effective_price(base, override if is_active else None)
                    override_display = _override_display(override, is_active)
                    rows.append(CruisePricingRow(
                        cruise_id=cruise.id,
                        cruise_name=cruise.cruiseName,
                        base_price=float(base),
                        override_display=override_display,
                        days_remaining_display=days_remaining_display,
                        days_remaining=days_remaining,
                        active_override_id=override.id if is_active else None,
                        has_override=override is not None,
                        override_expired=override is not None and not is_active,
                        # So the edit modal can reopen pre-filled instead of blank.
                        override_type=override.override_type if override else None,
                        override_amount=float(override.override_amount) if override else None,
                        start_date=override.start_date if override else None,
                        end_date=override.end_date if override else None,
                    ))
                except Exception as e:
                    logger.error(f"Error processing cruise {cruise.id}: {str(e)}", exc_info=True)
                    continue
            return rows
        except SQLAlchemyError as e:
            logger.error(f"Database error in list_cruise_pricing: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to retrieve cruise pricing data")

    def upsert_override(self, cruise_id: int, admin_id: int, data: PriceOverrideUpdate) -> PriceOverrideResponse:
        try:
            cruise = self._cruise_or_404(cruise_id)
            base = _base_price(cruise)
            listing_before = listing_snapshot(cruise)   # for the cheaper-cruise alert
            try:
                _validate_override_data(data.override_type, data.override_amount, data.start_date, data.end_date, base)
            except PriceOverrideValidationError as e:
                raise HTTPException(status_code=400, detail=str(e))
            existing = self.repo.get_any_for_cruise(cruise_id)
            if existing:
                updated = self.repo.update(
                    existing.id,
                    override_type=data.override_type,
                    override_amount=data.override_amount,
                    start_date=data.start_date,
                    end_date=data.end_date,
                    is_active=True,
                )
                # BaseRepository.update() skips None kwargs (see its `if value is
                # not None` guard), so this reset has to happen directly — the
                # admin just changed the dates/amount, which makes this a NEW
                # period that should be eligible to notify searchers again.
                updated.notified_at = None
                self.db.commit()
                self.db.refresh(updated)
                self._notify_if_active_now(cruise, updated, base)
                notify_cheaper_alternative(self.db, cruise, listing_before)
                return _to_override_response(updated, base)
            else:
                created = self.repo.create(
                    cruise_id=cruise_id,
                    created_by_admin_id=admin_id,
                    override_type=data.override_type,
                    override_amount=data.override_amount,
                    start_date=data.start_date,
                    end_date=data.end_date,
                    is_active=True,
                )
                self.db.flush()
                self.db.refresh(created)
                self._notify_if_active_now(cruise, created, base)
                notify_cheaper_alternative(self.db, cruise, listing_before)
                return _to_override_response(created, base)
        except HTTPException:
            raise
        except SQLAlchemyError as e:
            logger.error(f"Database error in upsert_override: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to save price override")

    def delete_override_by_cruise(self, cruise_id: int, admin_id: int) -> Dict[str, str]:
        try:
            cruise = self._cruise_or_404(cruise_id)
            existing = self.repo.get_any_for_cruise(cruise_id)
            if not existing:
                raise HTTPException(status_code=404, detail="No price override found for this cruise")
            listing_before = listing_snapshot(cruise)
            self.repo.delete(existing.id)
            self.db.flush()
            # Removing an increase brings the price down
            notify_cheaper_alternative(self.db, cruise, listing_before)
            return {"message": "Price override deleted successfully", "cruise_id": str(cruise_id)}
        except HTTPException:
            raise
        except SQLAlchemyError as e:
            logger.error(f"Database error in delete_override: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to delete price override")

    def resolve_effective_price(self, cruise_id: int) -> Optional[Decimal]:
        try:
            cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id, Cruise.is_deleted == False).first()
            if not cruise:
                return None
            base = _base_price(cruise)
            override = self.repo.get_active_for_cruise(cruise_id)
            return _calculate_effective_price(base, override)
        except SQLAlchemyError as e:
            logger.error(f"Database error in resolve_effective_price: {str(e)}", exc_info=True)
            return None

    def _cruise_or_404(self, cruise_id: int) -> Cruise:
        # Platform-wide lookup — any admin can manage pricing on any cruise,
        # same scope as the cruise listing itself (see list_cruise_pricing).
        cruise = (
            self.db.query(Cruise)
            .filter(Cruise.id == cruise_id, Cruise.is_deleted == False)
            .first()
        )
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise not found or you don't have permission")
        return cruise

    def _notify_if_active_now(self, cruise: Cruise, override: PriceOverride, base: Decimal) -> None:
        """
        Push notification rule 6 — checks whether this override is in effect
        today (start_date <= today <= end_date) and, if so, notifies any
        traveler who searched this cruise and hasn't already been told about
        THIS override (push_service.notify_price_change dedupes per traveler
        via period_key, not a single flag on this row) — so this is safe, and
        deliberately meant, to be called repeatedly for the same active
        override: once right when an admin saves it, and again on every tick
        of the recurring `_run_price_activation_check` safety-net job in
        main.py for as long as it stays active, so a traveler who searches the
        cruise partway through the promotional period still gets notified.
        `notified_at` is kept only as an informational "last checked" stamp,
        not a gate — an earlier version used it to skip a period after its
        first check, which meant anyone who searched afterward could never be
        notified at all. Best-effort — never lets a push failure surface as a
        pricing-save error.
        """
        try:
            today = _get_current_date()
            if not (override.start_date <= today <= override.end_date):
                return
            amount = float(override.override_amount)
            if override.override_type == "increase":
                after = float(base) + amount
                detail = f"New price: ${after:,.0f} (up ${amount:,.0f})."
            else:
                after = max(0.0, float(base) - amount)
                detail = f"Now ${after:,.0f} — save ${amount:,.0f}!"
            from app.services.push_service import notify_price_change
            # The dedup key must change whenever the admin edits an existing
            # override, not only when a brand-new row is created — upsert_override()
            # reuses the SAME row (same id) on an edit, so keying on id alone made
            # every already-notified traveler look "already handled" forever and
            # silently swallowed the notification for the changed terms. Folding in
            # updated_at (falling back to created_at, which is always set) gives a
            # fresh key exactly when the row's terms actually changed, while
            # staying stable across the safety-net job's repeat checks of an
            # unmodified row.
            version_stamp = (override.updated_at or override.created_at).isoformat()
            sent = notify_price_change(self.db, cruise, kind="override", detail=detail, period_key=f"override:{override.id}:{version_stamp}")
            # Record the check WITHOUT touching updated_at: the dedup key above is
            # built from updated_at, so bumping it here made every later check
            # (the hourly safety-net job) look like a new change and re-push.
            self.db.query(PriceOverride).filter(PriceOverride.id == override.id).update(
                {PriceOverride.notified_at: datetime.now(timezone.utc), PriceOverride.updated_at: PriceOverride.updated_at},
                synchronize_session=False,
            )
            self.db.commit()
            if sent:
                logger.info("Price-override push sent to %d traveler(s) for cruise %s", sent, cruise.id)
        except Exception:
            logger.exception("Push notification failed (price_override) for cruise %s", cruise.id)

    def check_pending_activations(self) -> int:
        """
        Rule 6's date-rollover safety net — called by the recurring
        `_run_price_activation_check` job in main.py, NOT by any API request.

        Re-checks EVERY currently-active override (not just ones never
        checked before — see _notify_if_active_now's docstring for why),
        catching both a future-dated override whose start_date has now
        arrived, and a traveler who started searching a cruise partway
        through an already-active promotional period.
        """
        checked = 0
        try:
            today = _get_current_date()
            candidates = (
                self.db.query(PriceOverride)
                .filter(
                    PriceOverride.is_active == True,
                    PriceOverride.start_date <= today,
                    PriceOverride.end_date >= today,
                )
                .all()
            )
            for override in candidates:
                cruise = (
                    self.db.query(Cruise)
                    .filter(Cruise.id == override.cruise_id, Cruise.is_deleted == False)
                    .first()
                )
                if not cruise:
                    continue
                # Its first check while in effect = the day it started (a future-dated
                # override saved earlier): the price changed today, so compare with the
                # price without it for the cheaper-cruise alert
                starting = _first_day_in_effect(override.notified_at, override.start_date)
                listing_before = listing_snapshot(cruise, skip_override_id=override.id) if starting else None
                self._notify_if_active_now(cruise, override, _base_price(cruise))
                if starting:
                    notify_cheaper_alternative(self.db, cruise, listing_before)
                checked += 1
        except Exception:
            logger.exception("check_pending_activations (price overrides) failed")
        return checked
