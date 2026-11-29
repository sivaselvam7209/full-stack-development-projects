"""
Wallet API — FastAPI router for wallet endpoints.

Endpoints:
    GET    /api/wallet/balance
    GET    /api/wallet/dashboard
    GET    /api/wallet/transactions
    POST   /api/wallet/pay-booking
    POST   /api/wallet/pay-partial
    POST   /api/wallet/refund
    GET    /api/wallet/future-credit
    POST   /api/wallet/apply-future-credit
    GET    /api/wallet/statement
    POST   /api/wallet/test-credit          [DEV ONLY]

Admin Endpoints:
    GET    /api/wallet/admin/accounts        — all wallet accounts with user info
    GET    /api/wallet/admin/transactions    — all transactions with user_id
    GET    /api/wallet/admin/topups          — all topups with user_id
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.core.config import settings
from app.core.exceptions import (
    InsufficientWalletBalanceError,
    WalletInactiveError,
    WalletNotFoundError,
)
from app.db.session import get_db
from app.models.user import User
from app.schemas.wallet_schema import (
    ApplyFutureCreditRequest,
    ApplyFutureCreditResponse,
    FutureCreditResponse,
    PayBookingRequest,
    PayBookingResponse,
    PayPartialRequest,
    PayPartialResponse,
    ResendPaymentOtpRequest,
    SendPaymentOtpRequest,
    SendPaymentOtpResponse,
    TestWalletCreditRequest,
    TestWalletCreditResponse,
    VerifyPaymentOtpRequest,
    VerifyPaymentOtpResponse,
    WalletBalanceResponse,
    WalletDashboardResponse,
    WalletRefundRequest,
    WalletRefundResponse,
    WalletStatementResponse,
    WalletTransactionsResponse,
)
from app.services.wallet_service import WalletService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/wallet", tags=["Wallet"])


def get_wallet_service(db: Session = Depends(get_db)) -> WalletService:
    return WalletService(db)


def _is_development() -> bool:
    return settings.ENVIRONMENT == "development"


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get(
    "/balance",
    response_model=WalletBalanceResponse,
    summary="Get wallet balance",
)
async def get_wallet_balance(
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> WalletBalanceResponse:
    return service.get_balance(current_user.id)


@router.get(
    "/dashboard",
    response_model=WalletDashboardResponse,
    summary="Get wallet dashboard summary",
)
async def get_wallet_dashboard(
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> WalletDashboardResponse:
    return service.get_dashboard(current_user.id)


@router.get(
    "/transactions",
    response_model=WalletTransactionsResponse,
    summary="Get wallet transaction history",
)
async def get_wallet_transactions(
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> WalletTransactionsResponse:
    return service.get_transaction_history(current_user.id)


@router.post(
    "/pay-booking",
    response_model=PayBookingResponse,
    summary="Pay booking using wallet only",
)
async def pay_booking_with_wallet(
    body: PayBookingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    service: WalletService = Depends(get_wallet_service),
) -> PayBookingResponse:
    def rollback_booking(booking_ref: str):
        from app.models.booking import Booking
        b = db.query(Booking).filter(Booking.booking_reference == booking_ref).first()
        if b:
            db.delete(b)
            db.commit()

    try:
        result = service.pay_booking(current_user.id, body.booking_reference, body.amount)
        db.commit()
        return result
    except WalletNotFoundError as exc:
        rollback_booking(body.booking_reference)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=exc.message)
    except WalletInactiveError as exc:
        rollback_booking(body.booking_reference)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message)
    except InsufficientWalletBalanceError as exc:
        rollback_booking(body.booking_reference)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message)
    except ValueError as exc:
        rollback_booking(body.booking_reference)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        db.rollback()
        rollback_booking(body.booking_reference)
        logger.error("pay-booking error: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Payment failed")


@router.post(
    "/send-payment-otp",
    response_model=SendPaymentOtpResponse,
    summary="Send wallet payment verification OTP to the traveler's email",
)
async def send_payment_otp(
    body: SendPaymentOtpRequest,
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> SendPaymentOtpResponse:
    try:
        return service.send_payment_otp(body.booking_reference, body.email)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        logger.error("send-payment-otp error: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to send OTP")


@router.post(
    "/resend-payment-otp",
    response_model=SendPaymentOtpResponse,
    summary="Resend wallet payment verification OTP (max 3 times)",
)
async def resend_payment_otp(
    body: ResendPaymentOtpRequest,
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> SendPaymentOtpResponse:
    try:
        return service.resend_payment_otp(body.booking_reference)
    except ValueError as exc:
        if str(exc) == "maximum_resends_reached":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You have reached the maximum number of OTP resends for this booking.",
            )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        logger.error("resend-payment-otp error: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to resend OTP")


@router.post(
    "/verify-payment-otp",
    response_model=VerifyPaymentOtpResponse,
    summary="Verify wallet payment OTP",
)
async def verify_payment_otp(
    body: VerifyPaymentOtpRequest,
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> VerifyPaymentOtpResponse:
    return service.verify_payment_otp(body.booking_reference, body.otp)


@router.post(
    "/pay-partial",
    response_model=PayPartialResponse,
    summary="Hybrid payment — wallet + gateway",
)
async def pay_partial_with_wallet(
    body: PayPartialRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    service: WalletService = Depends(get_wallet_service),
) -> PayPartialResponse:
    try:
        result = service.pay_partial(
            current_user.id,
            body.booking_reference,
            body.wallet_amount,
            body.payment_method,
        )
        db.commit()
        return result
    except WalletNotFoundError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=exc.message)
    except WalletInactiveError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message)
    except InsufficientWalletBalanceError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        db.rollback()
        logger.error("pay-partial error: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Partial payment failed")


@router.post(
    "/refund",
    response_model=WalletRefundResponse,
    summary="Refund amount to wallet after cancellation",
)
async def refund_to_wallet(
    body: WalletRefundRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    service: WalletService = Depends(get_wallet_service),
) -> WalletRefundResponse:
    try:
        result = service.refund_to_wallet(
            current_user.id,
            body.booking_reference,
            body.refund_amount,
            body.reason,
        )
        db.commit()
        return result
    except WalletInactiveError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message)
    except Exception as exc:
        db.rollback()
        logger.error("wallet refund error: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Refund failed")


@router.get(
    "/future-credit",
    response_model=FutureCreditResponse,
    summary="Get future cruise credit balance",
)
async def get_future_credit(
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> FutureCreditResponse:
    return service.get_future_credit(current_user.id)


@router.post(
    "/apply-future-credit",
    response_model=ApplyFutureCreditResponse,
    summary="Apply future cruise credit to a booking",
)
async def apply_future_credit(
    body: ApplyFutureCreditRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    service: WalletService = Depends(get_wallet_service),
) -> ApplyFutureCreditResponse:
    try:
        result = service.apply_future_credit(
            current_user.id,
            body.booking_reference,
            body.credit_amount,
        )
        db.commit()
        return result
    except WalletInactiveError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        db.rollback()
        logger.error("apply-future-credit error: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to apply credit")


@router.get(
    "/statement",
    response_model=WalletStatementResponse,
    summary="Get wallet statement summary",
)
async def get_wallet_statement(
    current_user: User = Depends(get_current_user),
    service: WalletService = Depends(get_wallet_service),
) -> WalletStatementResponse:
    return service.get_statement(current_user.id)


@router.post(
    "/test-credit",
    response_model=TestWalletCreditResponse,
    summary="[DEV] Quick wallet credit for testing",
    description="Development only. Credits the authenticated user's wallet.",
)
async def test_credit_wallet(
    body: TestWalletCreditRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    service: WalletService = Depends(get_wallet_service),
) -> TestWalletCreditResponse:
    if not _is_development():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Test endpoints are disabled in production.",
        )
    try:
        result = service.test_credit(current_user.id, body.amount)
        db.commit()
        return result
    except Exception as exc:
        db.rollback()
        logger.error("test-credit error: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to credit wallet: {str(exc)}",
        )


# ---------------------------------------------------------------------------
# Admin endpoints — require admin cookie
# ---------------------------------------------------------------------------

@router.get(
    "/admin/accounts",
    summary="[Admin] List all wallet accounts with user info",
)
async def admin_list_wallet_accounts(
    request: Request,
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    from app.models.wallet import Wallet
    from app.models.user import User
    rows = db.execute(
        select(Wallet, User.full_name)
        .outerjoin(User, User.id == Wallet.user_id)
        .order_by(Wallet.created_at.desc())
    ).all()
    return {
        "accounts": [
            {
                "wallet_id":  w.id,
                "user_id":    w.user_id,
                "user_name":  name or "Unknown",
                "balance":    float(w.balance),
                "currency":   w.currency,
                "status":     "Active" if w.is_active else "Inactive",
                "created_at": w.created_at.isoformat() if w.created_at else None,
            }
            for w, name in rows
        ]
    }


@router.get(
    "/admin/transactions",
    summary="[Admin] List all wallet transactions with user_id",
)
async def admin_list_wallet_transactions(
    request: Request,
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    from app.models.wallet import Wallet, WalletTransaction
    rows = db.execute(
        select(WalletTransaction, Wallet.user_id)
        .join(Wallet, Wallet.id == WalletTransaction.wallet_id)
        .order_by(WalletTransaction.created_at.desc())
        .limit(1000)
    ).all()
    return {
        "transactions": [
            {
                "id":                    t.id,
                "user_id":               user_id,
                "wallet_id":             t.wallet_id,
                "transaction_reference": t.transaction_reference,
                "transaction_type":      t.transaction_type.value if hasattr(t.transaction_type, "value") else str(t.transaction_type),
                "amount":                float(t.amount),
                "balance_before":        float(t.balance_before),
                "balance_after":         float(t.balance_after),
                "description":           t.description or "",
                "payment_reference":     t.payment_reference or "",
                "status":                t.status.value if hasattr(t.status, "value") else str(t.status),
                "created_at":            t.created_at.isoformat() if t.created_at else None,
            }
            for t, user_id in rows
        ]
    }


@router.get(
    "/admin/topups",
    summary="[Admin] List all wallet topups with user_id",
)
async def admin_list_wallet_topups(
    request: Request,
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    from app.models.wallet import Wallet, WalletTopup
    rows = db.execute(
        select(WalletTopup, Wallet.user_id)
        .join(Wallet, Wallet.id == WalletTopup.wallet_id)
        .order_by(WalletTopup.created_at.desc())
        .limit(1000)
    ).all()
    return {
        "topups": [
            {
                "id":                t.id,
                "user_id":           user_id,
                "wallet_id":         t.wallet_id,
                "topup_reference":   t.topup_reference,
                "amount":            float(t.amount),
                "currency":          t.currency,
                "payment_reference": t.payment_reference or "",
                "gateway":           t.gateway or "",
                "status":            t.status.value if hasattr(t.status, "value") else str(t.status),
                "notes":             t.notes or "",
                "created_at":        t.created_at.isoformat() if t.created_at else None,
            }
            for t, user_id in rows
        ]
    }
