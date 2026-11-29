import logging
import os
import stripe

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models.booking import Booking
from app.core.dependencies import get_current_user, require_login
from app.models.user import User

router = APIRouter(prefix="/payments", tags=["Stripe"])
logger = logging.getLogger(__name__)

# Trimmed: a .env copied from Windows to the server can leave a stray carriage
# return or space on the value, which makes every Stripe call fail
stripe.api_key             = os.getenv("STRIPE_SECRET_KEY",      "").strip()
STRIPE_PUBLISHABLE_KEY     = os.getenv("STRIPE_PUBLISHABLE_KEY", "").strip()
# Stripe success/cancel URLs point back at the frontend — from .env only, so a
# deployed server never redirects a real payment to localhost.
FRONTEND_URL               = settings.FRONTEND_URL


class StripeSessionRequest(BaseModel):
    booking_reference: str
    amount:            float
    cruise_name:       str  = "Cruise Booking"
    email:             str  = ""
    currency:          str  = "usd"
    locale:            str  = "auto"


class StripeVerifyRequest(BaseModel):
    session_id:        str
    booking_reference: str


class StripeTopupRequest(BaseModel):
    amount: float
    currency: str = "usd"
    locale: str = "auto"


class StripeTopupVerifyRequest(BaseModel):
    session_id:       str
    topup_reference:  str


# ── Paying in Arabic ──────────────────────────────────────────────────────────
# Stripe's hosted Checkout page has no Arabic (its locale list has no "ar" — see
# create_stripe_session), but Stripe's embedded Payment Element does. So an
# Arabic-speaking traveler gets a PaymentIntent that the app's own payment form
# (StripeEmbeddedCheckout.jsx) shows in Arabic and confirms; Stripe then sends
# them back to the same success page as the hosted flow, with
# ?payment_intent=pi_… in place of ?session_id=cs_…. Everyone else keeps the
# hosted page. Needs STRIPE_PUBLISHABLE_KEY; without it the hosted page is used.

def _wants_arabic(locale) -> bool:
    return str(locale or "").lower().startswith("ar")


def _embedded_payment(amount: float, currency: str, metadata: dict, *, email: str = "", description: str = ""):
    return stripe.PaymentIntent.create(
        amount               = max(int(amount * 100), 50),
        currency             = currency,
        payment_method_types = ["card"],
        receipt_email        = email or None,
        description          = description or None,
        metadata             = metadata,
    )


def _embedded_response(intent, *, return_url: str, cancel_url: str, amount: float, currency: str, **extra) -> dict:
    return {
        "ui":              "embedded",
        "client_secret":   intent.client_secret,
        "payment_intent":  intent.id,
        "publishable_key": STRIPE_PUBLISHABLE_KEY,
        "return_url":      return_url,
        "cancel_url":      cancel_url,
        "amount":          amount,
        "currency":        currency,
        **extra,
    }


def _retrieve_payment(payment_id: str):
    """(paid, status, metadata, id) of a hosted Checkout Session (cs_…) or an
    embedded-form PaymentIntent (pi_…)."""
    if str(payment_id).startswith("pi_"):
        intent = stripe.PaymentIntent.retrieve(payment_id)
        return intent.status == "succeeded", intent.status, getattr(intent, "metadata", None), intent.id
    session = stripe.checkout.Session.retrieve(payment_id)
    return session.payment_status == "paid", session.payment_status, getattr(session, "metadata", None), session.id


@router.post("/stripe/create-session")
def create_stripe_session(
    payload: StripeSessionRequest,
    _user=Depends(require_login),
    db: Session = Depends(get_db)
):
    if not stripe.api_key:
        raise HTTPException(status_code=500, detail="Stripe secret key not configured")
    # Stripe Checkout's supported locale list has no Arabic option at all — passing
    # "ar" makes stripe.checkout.Session.create() raise InvalidRequestError, which
    # was surfacing as "Payment failed" for every Arabic-language user. Only "en"
    # is worth forcing explicitly; everything else (including "ar") falls back to
    # "auto" so Stripe detects the best language it actually supports.
    stripe_locale = payload.locale if payload.locale == "en" else "auto"
    try:
        # Arabic: Stripe's embedded form, which has Arabic (see _wants_arabic)
        if _wants_arabic(payload.locale) and STRIPE_PUBLISHABLE_KEY:
            intent = _embedded_payment(
                payload.amount, payload.currency, {"booking_reference": payload.booking_reference},
                email=payload.email, description=f"iCruise Egypt – {payload.cruise_name}",
            )
            return _embedded_response(
                intent,
                return_url=f"{FRONTEND_URL}/?stripe_status=success&ref={payload.booking_reference}",
                cancel_url=f"{FRONTEND_URL}/?stripe_status=cancelled&ref={payload.booking_reference}",
                amount=payload.amount, currency=payload.currency,
            )
        session = stripe.checkout.Session.create(
            payment_method_types = ["card"],
            locale = stripe_locale,
            line_items = [{
                "price_data": {
                    "currency":     payload.currency,
                    "product_data": {"name": f"iCruise Egypt – {payload.cruise_name}"},
                    "unit_amount":  max(int(payload.amount * 100), 50),
                },
                "quantity": 1,
            }],
            mode          = "payment",
            customer_email = payload.email or None,
            success_url    = (
                f"{FRONTEND_URL}/?stripe_status=success"
                f"&session_id={{CHECKOUT_SESSION_ID}}"
                f"&ref={payload.booking_reference}"
            ),
            cancel_url     = (
                f"{FRONTEND_URL}/?stripe_status=cancelled"
                f"&ref={payload.booking_reference}"
            ),
            metadata = {"booking_reference": payload.booking_reference},
            payment_intent_data = {"metadata": {"booking_reference": payload.booking_reference}},
        )
        return {"url": session.url, "session_id": session.id}
    except stripe.error.StripeError as e:
        # Stripe said no (bad key, invalid URL, can't reach Stripe…) — logged so
        # `docker logs icruise-backend` shows why
        logger.error("Stripe checkout for %s failed: %s: %s", payload.booking_reference, type(e).__name__, e)
        # Atomic rollback
        booking = db.query(Booking).filter(Booking.booking_reference == payload.booking_reference).first()
        if booking:
            db.delete(booking)
            db.commit()
        raise HTTPException(status_code=500, detail=str(e.user_message or e))
    except Exception as e:
        logger.exception("Stripe checkout for %s failed", payload.booking_reference)
        # Atomic rollback
        booking = db.query(Booking).filter(Booking.booking_reference == payload.booking_reference).first()
        if booking:
            db.delete(booking)
            db.commit()
        raise HTTPException(status_code=500, detail=f"Stripe session creation failed ({type(e).__name__})")


@router.post("/stripe/create-topup-session")
def create_topup_session(
    payload: StripeTopupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not stripe.api_key:
        raise HTTPException(status_code=500, detail="Stripe secret key not configured")
    try:
        from app.models.wallet import WalletTopup, WalletTopupStatus
        import uuid

        topup_ref = f"TOPUP-{uuid.uuid4().hex[:8].upper()}"

        # Ensure the user has a wallet
        from app.repositories.wallet_repository import WalletRepository
        repo = WalletRepository(db)
        wallet = repo.get_or_create(current_user.id)

        # Create a pending topup record
        topup = WalletTopup(
            wallet_id=wallet.id,
            topup_reference=topup_ref,
            amount=payload.amount,
            currency=payload.currency,
            status=WalletTopupStatus.PENDING,
            gateway="stripe"
        )
        db.add(topup)
        db.commit()

        # Arabic: Stripe's embedded form, which has Arabic (see _wants_arabic)
        if _wants_arabic(payload.locale) and STRIPE_PUBLISHABLE_KEY:
            intent = _embedded_payment(
                payload.amount, payload.currency, {"topup_reference": topup_ref, "amount": str(payload.amount)},
                email=current_user.email, description="iCruise Wallet Top-up",
            )
            topup.payment_reference = intent.id
            db.commit()
            return _embedded_response(
                intent,
                return_url=f"{FRONTEND_URL}/?stripe_status=topup_success&ref={topup_ref}",
                cancel_url=f"{FRONTEND_URL}/?stripe_status=topup_cancelled&ref={topup_ref}",
                amount=payload.amount, currency=payload.currency, topup_reference=topup_ref,
            )

        # Stripe Checkout has no Arabic locale option (see create_stripe_session above
        # for the full explanation) — only "en" is safe to pass through as-is.
        stripe_locale = payload.locale if payload.locale == "en" else "auto"
        session = stripe.checkout.Session.create(
            payment_method_types = ["card"],
            locale = stripe_locale,
            customer_email = current_user.email,
            line_items = [{
                "price_data": {
                    "currency":     payload.currency,
                    "product_data": {"name": "iCruise Wallet Top-up"},
                    "unit_amount":  max(int(payload.amount * 100), 50),
                },
                "quantity": 1,
            }],
            mode          = "payment",
            success_url    = (
                f"{FRONTEND_URL}/?stripe_status=topup_success"
                f"&session_id={{CHECKOUT_SESSION_ID}}"
                f"&ref={topup_ref}"
            ),
            cancel_url     = (
                f"{FRONTEND_URL}/?stripe_status=topup_cancelled"
                f"&ref={topup_ref}"
            ),
            metadata = {"topup_reference": topup_ref, "amount": str(payload.amount)},
        )

        # Update topup with payment reference
        topup.payment_reference = session.id
        db.commit()

        return {"url": session.url, "session_id": session.id, "topup_reference": topup_ref}
    except stripe.error.StripeError as e:
        raise HTTPException(status_code=500, detail=str(e.user_message or e))
    except Exception as e:
        import traceback
        traceback.print_exc()
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=400, content={"detail": f"Server Error: {str(e)}"})


@router.post("/stripe/verify-topup")
def verify_stripe_topup(
    payload: StripeTopupVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        from app.models.wallet import WalletTopup, WalletTopupStatus
        from decimal import Decimal

        # A hosted Checkout Session (cs_…) or an embedded-form PaymentIntent (pi_…)
        paid, payment_status, metadata, payment_id = _retrieve_payment(payload.session_id)

        # Validate that the Stripe session's topup_reference matches what was sent
        session_ref  = getattr(metadata, "topup_reference", None) if metadata else None

        if not session_ref:
            raise HTTPException(status_code=400, detail="No topup reference found in Stripe session metadata")

        if session_ref != payload.topup_reference:
            raise HTTPException(status_code=400, detail="Topup reference mismatch")

        topup = db.query(WalletTopup).filter(WalletTopup.topup_reference == session_ref).first()
        if not topup:
            raise HTTPException(status_code=404, detail="Topup record not found")

        # Idempotency: already credited
        if topup.status == WalletTopupStatus.SUCCESS:
            return {"success": True, "amount": float(topup.amount), "already_credited": True}

        if not paid:
            return {"success": False, "status": payment_status}

        amount_str = getattr(metadata, "amount", "0") if metadata else "0"
        amount = Decimal(str(amount_str))

        topup.status = WalletTopupStatus.SUCCESS

        from app.repositories.wallet_repository import WalletRepository
        repo   = WalletRepository(db)
        wallet = repo.get_or_create(current_user.id)
        repo.credit(
            wallet=wallet,
            amount=amount,
            description=f"Wallet Top-up {session_ref}",
            payment_reference=payment_id,
        )

        db.commit()
        return {"success": True, "amount": float(topup.amount)}

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Top-up verification failed: {str(e)}")


@router.post("/stripe/webhook")
async def stripe_webhook(request: Request, db: Session = Depends(get_db)):
    """
    Stripe calls this endpoint server-to-server after every payment event.
    This is the safety net: it confirms bookings/topups even when the user
    closes their browser before the success_url redirect fires.
    No JWT cookie required — Stripe signs the payload with STRIPE_WEBHOOK_SECRET.
    """
    payload       = await request.body()
    sig_header    = request.headers.get("stripe-signature", "")
    webhook_secret = os.getenv("STRIPE_WEBHOOK_SECRET", "")

    if not webhook_secret:
        raise HTTPException(status_code=500, detail="STRIPE_WEBHOOK_SECRET not configured")

    try:
        event = stripe.Webhook.construct_event(payload, sig_header, webhook_secret)
    except stripe.error.SignatureVerificationError:
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook signature")
    except Exception:
        raise HTTPException(status_code=400, detail="Webhook payload error")

    # Hosted page: checkout.session.completed; embedded form (Arabic):
    # payment_intent.succeeded. Confirming is idempotent, so a hosted payment's
    # own payment_intent.succeeded (same booking metadata) is harmless.
    event_type = event["type"]
    if event_type not in ("checkout.session.completed", "payment_intent.succeeded"):
        return {"received": True}

    session  = event["data"]["object"]
    # stripe-python 15's StripeObject has no .get() — work on a plain dict
    session  = session.to_dict() if hasattr(session, "to_dict") else dict(session)
    if event_type == "checkout.session.completed" and session.get("payment_status") != "paid":
        return {"received": True}
    if event_type == "payment_intent.succeeded" and session.get("status") != "succeeded":
        return {"received": True}

    metadata    = session.get("metadata") or {}
    booking_ref = metadata.get("booking_reference")
    topup_ref   = metadata.get("topup_reference")

    if booking_ref:
        booking = (
            db.query(Booking)
            .filter(Booking.booking_reference == booking_ref)
            .with_for_update()
            .first()
        )
        if booking and booking.booking_status != "confirmed":
            from app.utils.commission_snapshot import snapshot_commission
            snapshot_commission(booking, db)
            booking.booking_status    = "confirmed"
            booking.payment_method    = "stripe"

            from app.utils.wallet_utils import generate_wallet_transaction_reference
            booking.payment_reference = generate_wallet_transaction_reference()

            # Lock the booking's cabins in now that it's paid (best-effort)
            try:
                from app.services.inventory_service import InventoryService
                with db.begin_nested():   # savepoint — a failure here can't poison the payment
                    InventoryService(db).finalize_booking(booking)
            except Exception:
                pass

            db.commit()
            db.refresh(booking)
            from app.services.notification_service import notify_booking_status
            notify_booking_status(db, booking, "confirmed")
            try:
                if booking.traveler_email:
                    from app.services.email_service import EmailService
                    _pax = list(getattr(booking, "passengers", None) or [])
                    EmailService(db).send_booking_confirmation(
                        to_email          = booking.traveler_email,
                        traveler_name     = booking.traveler_name or "Traveler",
                        booking_reference = booking.booking_reference,
                        cruise_name       = booking.cruise_name or "",
                        travel_dates      = f"{booking.departure_date or ''} - {booking.return_date or ''}".strip(" -"),
                        cabin_type        = booking.cabin_type or "",
                        cruise_id         = booking.cruise_id,
                        locale            = getattr(booking, "locale", "en"),
                        passenger_count   = len(_pax) or booking.number_of_guests or 1,
                        passenger_names   = [p.full_name for p in _pax if p.full_name],
                    )
            except Exception:
                pass

    elif topup_ref:
        from app.models.wallet import Wallet, WalletTopup, WalletTopupStatus
        from app.repositories.wallet_repository import WalletRepository
        from decimal import Decimal

        topup = (
            db.query(WalletTopup)
            .filter(WalletTopup.topup_reference == topup_ref)
            .with_for_update()
            .first()
        )
        if topup and topup.status != WalletTopupStatus.SUCCESS:
            amount     = Decimal(str(metadata.get("amount", "0")))
            wallet     = db.query(Wallet).filter(Wallet.id == topup.wallet_id).first()
            topup.status = WalletTopupStatus.SUCCESS
            if wallet:
                WalletRepository(db).credit(
                    wallet            = wallet,
                    amount            = amount,
                    description       = f"Wallet Top-up {topup_ref}",
                    payment_reference = session["id"],
                )
            db.commit()

    return {"received": True}


@router.post("/stripe/verify")
def verify_stripe_payment(payload: StripeVerifyRequest, db: Session = Depends(get_db)):
    if not stripe.api_key:
        raise HTTPException(status_code=500, detail="Stripe not configured")
    try:
        # A hosted Checkout Session (cs_…) or an embedded-form PaymentIntent (pi_…)
        paid, payment_status, metadata, _ = _retrieve_payment(payload.session_id)
        if not paid:
            raise HTTPException(status_code=400, detail=f"Payment not completed: {payment_status}")
        # …and it paid for this booking (both kinds carry it in their metadata)
        paid_for = getattr(metadata, "booking_reference", None) if metadata else None
        if paid_for and paid_for != payload.booking_reference:
            raise HTTPException(status_code=400, detail="This payment is for a different booking")

        booking = (
            db.query(Booking)
            .filter(Booking.booking_reference == payload.booking_reference)
            .with_for_update()
            .first()
        )
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")

        if booking.booking_status == "confirmed":
            return {"success": True, "booking_reference": booking.booking_reference}

        from app.utils.commission_snapshot import snapshot_commission
        snapshot_commission(booking, db)
        booking.booking_status = "confirmed"
        booking.payment_method = "stripe"

        from app.utils.wallet_utils import generate_wallet_transaction_reference
        # If it hasn't been set by webhook yet, generate it.
        # Ensure we only generate it once. But since we check `booking_status == "confirmed"` above,
        # this path is only hit once.
        booking.payment_reference = generate_wallet_transaction_reference()

        # Lock the booking's cabins in now that it's paid (best-effort)
        try:
            from app.services.inventory_service import InventoryService
            with db.begin_nested():   # savepoint — a failure here can't poison the payment
                InventoryService(db).finalize_booking(booking)
        except Exception:
            pass

        db.commit()
        db.refresh(booking)

        from app.services.notification_service import notify_booking_status
        notify_booking_status(db, booking, "confirmed")

        # Send booking confirmation email (non-blocking)
        try:
            if booking.traveler_email:
                from app.services.email_service import EmailService
                _pax = list(getattr(booking, "passengers", None) or [])
                EmailService(db).send_booking_confirmation(
                    to_email        = booking.traveler_email,
                    traveler_name   = booking.traveler_name or "Traveler",
                    booking_reference = booking.booking_reference,
                    cruise_name     = booking.cruise_name or "",
                    travel_dates    = f"{booking.departure_date or ''} - {booking.return_date or ''}".strip(" -"),
                    cabin_type      = booking.cabin_type or "",
                    cruise_id       = booking.cruise_id,
                    locale          = getattr(booking, "locale", "en"),
                    passenger_count = len(_pax) or booking.number_of_guests or 1,
                    passenger_names = [p.full_name for p in _pax if p.full_name],
                )
        except Exception:
            pass  # email failure must not block payment confirmation

        return {"success": True, "booking_reference": booking.booking_reference}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))
