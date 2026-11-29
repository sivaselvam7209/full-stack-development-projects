from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import require_admin, require_login
from app.services.booking_refund_service import BookingRefundService
from app.schemas.booking_refund import (
    BookingRefundCreate,
    BookingRefundProcess,
    BookingRefundResponse,
    TravelerCancelRequest,
)

router = APIRouter()


@router.get("", response_model=list[BookingRefundResponse])
def list_refunds(
    search: str | None = None,
    status: str | None = None,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    """Admin: list all refund/cancellation requests, optionally filtered."""
    return BookingRefundService(db).list_refunds(search=search, status=status)


@router.post("", response_model=BookingRefundResponse, status_code=201)
def create_refund_request(
    data: BookingRefundCreate,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return BookingRefundService(db).create_refund_request(data)


@router.post("/cancel/{booking_reference}")
def cancel_booking(
    booking_reference: str,
    data: TravelerCancelRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    """Traveler cancels their own booking. Opens a real refund request if it was paid."""
    return BookingRefundService(db).cancel_booking_by_traveler(
        booking_reference, current_user, data.reason, data.refund_method
    )


@router.get("/status/{booking_reference}")
def get_my_refund_status(
    booking_reference: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_login),
):
    """Traveler: live status of their own cancellation/refund request (for the tracking modal)."""
    return BookingRefundService(db).get_traveler_refund_status(booking_reference, current_user)


@router.get("/{booking_reference}", response_model=BookingRefundResponse)
def get_refund(
    booking_reference: str,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return BookingRefundService(db).get_refund_by_booking(booking_reference)


@router.put("/{booking_reference}/reject", response_model=BookingRefundResponse)
def reject_refund(
    booking_reference: str,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return BookingRefundService(db).reject_refund(booking_reference)


@router.put("/{booking_reference}", response_model=BookingRefundResponse)
def process_refund(
    booking_reference: str,
    data: BookingRefundProcess,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    return BookingRefundService(db).process_refund(booking_reference, data)
