"""
Snapshot the active commission rate onto a booking at confirmation time.

Called at every point where booking_status is set to "confirmed":
  - booking_api.py  (manual confirm)
  - wallet_service.py (wallet payment)
  - stripe_api.py   (stripe webhook + verify)

The snapshot is immutable after this point — admin rate changes only affect
bookings confirmed AFTER the change.
"""
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.commission_rule import CommissionRule


def snapshot_duration(booking: Booking, db: Session) -> None:
    """Lock the cruise duration snapshot into booking.duration_text at confirmation time."""
    if getattr(booking, "duration_text", None):
        return
    cruise = getattr(booking, "cruise", None)
    if not cruise and getattr(booking, "cruise_id", None):
        from app.models.cruise import Cruise
        cruise = db.query(Cruise).filter(Cruise.id == booking.cruise_id).first()
    if cruise and cruise.Duration:
        booking.duration_text = cruise.Duration


def snapshot_commission(booking: Booking, db: Session) -> None:
    """Lock the current commission rate into booking.commission_pct / commission_amount."""
    # Ensure duration is snapshotted at confirmation time as well
    snapshot_duration(booking, db)

    # Skip if already snapshotted (idempotent on double-confirm events)
    if booking.commission_amount is not None:
        return

    if not booking.cruise_id:
        booking.commission_pct = 0.0
        booking.commission_amount = 0.0
        return

    rule = (
        db.query(CommissionRule)
        .filter(
            CommissionRule.cruise_id == booking.cruise_id,
            CommissionRule.is_active == True,  # noqa: E712
        )
        .first()
    )

    if not rule:
        booking.commission_pct = 0.0
        booking.commission_amount = 0.0
        return

    total = float(booking.total_amount or 0)
    c_type = getattr(rule, "commission_type", "percentage") or "percentage"

    if c_type == "flat":
        flat = float(getattr(rule, "flat_amount", None) or 0)
        booking.commission_pct = 0.0
        booking.commission_amount = round(flat, 2)
    else:
        pct = float(rule.commission_percentage or 0)
        booking.commission_pct = pct
        booking.commission_amount = round(total * pct / 100, 2)
