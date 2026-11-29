import logging
from datetime import date, datetime, timezone

from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.models.discount import Discount
from app.schemas.discount_schemas import CreateDiscount, UpdateDiscount
from app.services.cruise_alternative_alerts import listing_snapshot, notify_cheaper_alternative

logger = logging.getLogger(__name__)


class DiscountService:
    def __init__(self, db: Session):
        self.db = db

    def _cruise(self, cruise_id):
        from app.models.cruise import Cruise
        return self.db.query(Cruise).filter(Cruise.id == cruise_id).first()

    def create(self, data: CreateDiscount) -> Discount:
        cruise = self._cruise(data.cruise_id)
        listing_before = listing_snapshot(cruise)   # for the cheaper-cruise alert
        discount = Discount(
            cruise_id       = data.cruise_id,
            discount        = data.discount or 0.0,
            discount_amount = data.discount_amount or 0.0,
            status          = (data.status or "inactive").lower(),
            start_date = data.start_date,
            end_date   = data.end_date,
        )
        self.db.add(discount)
        self.db.commit()
        self.db.refresh(discount)
        self._notify_if_active_now(discount)  # a new active discount notifies right away
        if cruise:
            notify_cheaper_alternative(self.db, cruise, listing_before)
        return discount

    def get_all(self, skip: int = 0, limit: int = 100):
        return self.db.query(Discount).offset(skip).limit(limit).all()

    def get_by_id(self, discount_id: int):
        return self.db.query(Discount).filter(Discount.id == discount_id).first()

    def get_by_cruise(self, cruise_id: int):
        return self.db.query(Discount).filter(Discount.cruise_id == cruise_id).first()

    def update(self, discount_id: int, data: UpdateDiscount):
        obj = self.get_by_id(discount_id)
        if not obj:
            return None
        cruise = self._cruise(obj.cruise_id)
        listing_before = listing_snapshot(cruise)

        # Validate discount_amount against cruise base_price
        if data.discount_amount is not None and data.discount_amount > 0:
            from app.models.cruise import Cruise
            cruise = self.db.query(Cruise).filter(Cruise.id == obj.cruise_id).first()
            if cruise and cruise.base_price is not None:
                if data.discount_amount > cruise.base_price:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Discount amount (${data.discount_amount}) cannot exceed the base price (${cruise.base_price}).",
                    )

        if data.discount is not None:
            obj.discount = data.discount
        if data.discount_amount is not None:
            obj.discount_amount = data.discount_amount
        if data.status is not None:
            obj.status = data.status.lower()
        if data.start_date is not None:
            obj.start_date = data.start_date
        if data.end_date is not None:
            obj.end_date = data.end_date
        self.db.commit()
        self.db.refresh(obj)
        self._notify_if_active_now(obj)
        if cruise:
            notify_cheaper_alternative(self.db, cruise, listing_before)
        return obj

    def _notify_if_active_now(self, discount: "Discount") -> None:
        """
        Push notification rule 6 — the discount half. Same shape and same
        reasoning as PriceOverrideService._notify_if_active_now: checks
        whether this discount is active AND within its date window (no dates
        set = always in-window once active, matching how the Discount
        Management table already treats it elsewhere in this app), and if so
        notifies interested travelers — dedup happens per traveler inside
        push_service.notify_price_change (via period_key), NOT via a flag on
        this row, so it's safe and intended to call this repeatedly for the
        same active discount (on save, and on every tick of the recurring
        safety-net job) so a traveler who searches partway through the
        discount's run still gets notified. `notified_at` is kept only as an
        informational "last checked" stamp. Best-effort — never lets a push
        failure surface as a discount-save error.
        """
        try:
            if (discount.status or "").lower() != "active":
                return
            today = date.today()
            if discount.start_date and discount.start_date > today:
                return
            if discount.end_date and discount.end_date < today:
                return
            if not discount.discount_amount and not discount.discount:
                return  # "active" with nothing actually discounted isn't worth a push

            from app.models.cruise import Cruise
            cruise = self.db.query(Cruise).filter(Cruise.id == discount.cruise_id).first()
            if not cruise:
                return

            if discount.discount_amount:
                detail = f"Save ${discount.discount_amount:,.0f} now!"
            else:
                detail = f"Save {discount.discount:.0f}% now!"

            from app.services.push_service import notify_price_change
            # Same fix as PriceOverrideService._notify_if_active_now: update()
            # reuses this same discount row on an edit, so the dedup key must
            # change with the row's actual content (via updated_at) or a changed
            # discount would be silently skipped for everyone already notified
            # about the row's previous terms.
            version_stamp = (discount.updated_at or discount.created_at).isoformat()
            sent = notify_price_change(self.db, cruise, kind="discount", detail=detail, period_key=f"discount:{discount.id}:{version_stamp}")
            # Record the check WITHOUT touching updated_at: the dedup key above is
            # built from updated_at, so bumping it here made every later check
            # (the hourly safety-net job) look like a new change and re-push.
            self.db.query(Discount).filter(Discount.id == discount.id).update(
                {Discount.notified_at: datetime.now(timezone.utc), Discount.updated_at: Discount.updated_at},
                synchronize_session=False,
            )
            self.db.commit()
            if sent:
                logger.info("Discount push sent to %d traveler(s) for cruise %s", sent, cruise.id)
        except Exception:
            logger.exception("Push notification failed (discount) for discount %s", discount.id)

    def check_pending_activations(self) -> int:
        """Rule 6's date-rollover safety net for discounts — same reasoning as
        PriceOverrideService.check_pending_activations: re-checks EVERY
        currently-active discount, not just ones never checked before, so a
        traveler who searches partway through an already-active discount's
        run still gets caught. Called by the recurring
        `_run_price_activation_check` job in main.py."""
        checked = 0
        try:
            today = date.today()
            candidates = (
                self.db.query(Discount)
                .filter(
                    Discount.status == "active",
                    (Discount.start_date.is_(None)) | (Discount.start_date <= today),
                    (Discount.end_date.is_(None)) | (Discount.end_date >= today),
                )
                .all()
            )
            from app.services.price_override import _first_day_in_effect
            for discount in candidates:
                # First check while in effect (a future-dated discount that started
                # today): compare with the price without it for the cheaper-cruise alert
                starting = (bool(discount.discount or discount.discount_amount)
                            and _first_day_in_effect(discount.notified_at, discount.start_date))
                cruise = self._cruise(discount.cruise_id) if starting else None
                listing_before = listing_snapshot(cruise, skip_discount_id=discount.id) if cruise else None
                self._notify_if_active_now(discount)
                if cruise:
                    notify_cheaper_alternative(self.db, cruise, listing_before)
                checked += 1
        except Exception:
            logger.exception("check_pending_activations (discounts) failed")
        return checked

    def delete(self, discount_id: int):
        obj = self.get_by_id(discount_id)
        if not obj:
            return None
        self.db.delete(obj)
        self.db.commit()
        return obj

    def sync_status_from_cruise(self, cruise_id: int, cruise_status: str):
        obj = self.get_by_cruise(cruise_id)
        if obj:
            obj.status = "active" if cruise_status == "active" else "inactive"
            self.db.commit()
