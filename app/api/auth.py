import os
import uuid
import random
import string
import threading
import time
import urllib.parse
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.core.dependencies import get_db, require_login, get_current_user
from app.models.user import User
from app.services.auth_service import AuthService, record_traveler_login
from app.schemas.user import (
    UserCreate,
    UserLogin,
    UserForgotPassword,
    UserResetPassword,
    VerifyOTPRequest,
)
from app.schemas.admin import AdminLogin
from app.services.email_service import EmailService, _pending_signups
from pydantic import BaseModel as _BM

class SecurityQuestionVerify(_BM):
    email:    str
    question: str = ""
    answer:   str
from app.core.security import security
from app.oauth.google_oauth import oauth
from app.core.config import settings
from app.services.auth_microsoft_service import get_microsoft_data
from app.services import device_login_service as device_login

router = APIRouter(tags=["Authentication"])

# ==============================
# CAPTCHA Store (in-memory)
# ==============================
_CAPTCHA_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"
_CAPTCHA_TTL_MINUTES = 10
_captcha_store: dict = {}
_captcha_lock = threading.Lock()


def _generate_captcha() -> tuple[str, str]:
    captcha_id = str(uuid.uuid4())
    captcha_text = "".join(random.choices(_CAPTCHA_CHARSET, k=6))
    expires = datetime.utcnow() + timedelta(minutes=_CAPTCHA_TTL_MINUTES)
    with _captcha_lock:
        # Clean up expired entries
        expired = [k for k, v in _captcha_store.items() if datetime.utcnow() > v["expires"]]
        for k in expired:
            _captcha_store.pop(k, None)
        _captcha_store[captcha_id] = {"text": captcha_text, "expires": expires}
    return captcha_id, captcha_text


def _verify_captcha(captcha_id: str, user_value: str) -> bool:
    with _captcha_lock:
        entry = _captcha_store.get(captcha_id)
        if not entry:
            return False
        if datetime.utcnow() > entry["expires"]:
            _captcha_store.pop(captcha_id, None)
            return False
        is_valid = user_value.strip().replace(" ", "") == entry["text"]
        _captcha_store.pop(captcha_id, None)  # consume — one use only
        return is_valid


# ==============================
# CAPTCHA
# ==============================
@router.get("/captcha")
def get_captcha():
    captcha_id, captcha_text = _generate_captcha()
    return {"captcha_id": captcha_id, "captcha_text": captcha_text}


# ==============================
# DEV/TEST ONLY — Simulate password expiry for a user (remove before production)
# Usage: POST /auth/test/simulate-expiry?email=user@example.com
# ==============================
@router.post("/test/simulate-expiry")
def simulate_expiry(email: str, db: Session = Depends(get_db)):
    from app.models.user import User
    user = db.query(User).filter(User.email == email.strip().lower()).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.last_login_at = datetime.utcnow() - timedelta(days=46)
    user.password_expiry_notified = False
    db.commit()
    return {"message": f"Simulated 46-day inactivity for {email}. Now try logging in."}


@router.post("/test/reset-expiry")
def reset_expiry(email: str, db: Session = Depends(get_db)):
    from app.models.user import User
    user = db.query(User).filter(User.email == email.strip().lower()).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.last_login_at = datetime.utcnow()
    user.password_expiry_notified = False
    db.commit()
    return {"message": f"Reset expiry for {email}. Login should work normally now."}



# ==============================
# Check email existence (signup duplicate guard)
# Only block emails already VERIFIED (in DB), not pending/unverified signups
# ==============================
@router.get("/check-email")
def check_email(email: str, db: Session = Depends(get_db)):
    from app.models.user import UserRole
    from app.models.partner_request import PartnerRequest
    normalized = email.strip().lower()
    user = db.query(User).filter(User.email.ilike(normalized)).first()
    in_db = user is not None
    # Only flag as partner if the user ACCOUNT exists with partner role.
    # A partner_request record alone (no active account) must not block signup —
    # the account may have been deleted or never fully created.
    is_partner = (user is not None and user.role == UserRole.PARTNER)
    return {"exists": in_db, "is_partner": is_partner}


# ==============================
# Resend Signup OTP
# ==============================
@router.post("/resend-signup-otp")
def resend_signup_otp(data: UserForgotPassword, db: Session = Depends(get_db)):
    normalized = data.email.strip().lower()
    pending = _pending_signups.get(normalized)
    if not pending:
        raise HTTPException(
            status_code=400,
            detail="Signup session expired. Please sign up again."
        )
    email_service = EmailService(db)
    sent = email_service.signup_send_otp(normalized, pending["data"])
    if not sent:
        raise HTTPException(status_code=500, detail="Failed to resend OTP. Please try again.")
    return {"message": "OTP resent successfully"}


# ==============================
# Signup
# ==============================
@router.post("/signup")
def signup(user_data: UserCreate= Depends(UserCreate.as_form), db: Session = Depends(get_db)):
    service = AuthService(db)
    return service.register(user_data)


#verify OTP
@router.post("/verify-otp")
def verify_otp(data: VerifyOTPRequest, db: Session = Depends(get_db)):
    # i updated this code only singup time  
        
    service = EmailService(db)
    return service.verify_signup_otp(data.email, data.otp)
    
    # is_valid=service.verify_signup_otp(data.email, data.otp)
    # print("OTP VALID:", is_valid)
    # if not is_valid:
    #    raise HTTPException(status_code=400, detail="Invalid or expired OTP")
    # return {"message": "OTP verified successfully"}
# ==============================
# User Login
# ==============================
@router.post("/login")
def login(login_data: UserLogin, response: Response, db: Session = Depends(get_db)):
    if not _verify_captcha(login_data.captcha_id, login_data.captcha_value):
        raise HTTPException(
            status_code=400,
            detail="Invalid or expired CAPTCHA. Please refresh and try again."
        )
    service = AuthService(db)
    return service.login(login_data, response)


_OAUTH_ROLES = ("traveler", "admin", "partner")
_STAFF_ROLES = ("admin", "partner")


def _remember_oauth_role(request: Request, role: str) -> None:
    """The login page the sign-in started from: the traveler page, or the
    admin-partner page with the role picked there. Kept in the server session
    across the trip to Google / Microsoft, so it can't be changed on the way."""
    request.session["oauth_role"] = role if role in _OAUTH_ROLES else "traveler"


def _oauth_failed(role: str, provider: str) -> RedirectResponse:
    frontend_url = settings.FRONTEND_URL
    if role in _STAFF_ROLES:
        message = f"{provider} sign-in failed or was cancelled. Please try again."
        return RedirectResponse(f"{frontend_url}/admin-partner-login?{urllib.parse.urlencode({'oauth_error': message, 'role': role})}")
    return RedirectResponse(f"{frontend_url}/login?error={provider.lower()}_failed")


def _staff_oauth_redirect(db: Session, email: str, role: str) -> RedirectResponse:
    """Admin / partner page: back to it logged in as the role picked there
    (oauth=success), or with why not (oauth_error) — e.g. the Google /
    Microsoft email isn't an admin."""
    page = f"{settings.FRONTEND_URL}/admin-partner-login"
    redirect = RedirectResponse(f"{page}?oauth=success&role={role}")
    try:
        AuthService(db).staff_oauth_login(email, role, redirect)   # the login cookies go on this redirect
    except HTTPException as e:
        return RedirectResponse(f"{page}?{urllib.parse.urlencode({'oauth_error': str(e.detail), 'role': role})}")
    except Exception:
        return RedirectResponse(f"{page}?{urllib.parse.urlencode({'oauth_error': 'Sign-in failed. Please try again.', 'role': role})}")
    return redirect


#================================
#Google Login
#================================
@router.get("/google/login")
async def google_login(request: Request, role: str = "traveler"):
    print("Redirect:", settings.GOOGLE_REDIRECT_URI)
    _remember_oauth_role(request, role)
    return await oauth.google.authorize_redirect(request, settings.GOOGLE_REDIRECT_URI)


@router.get("/google/callback")
async def google_callback(request: Request, db: Session = Depends(get_db)):
    role = request.session.pop("oauth_role", "traveler")
    try:
        access_token = await oauth.google.authorize_access_token(request)
        # Call Google user API
        resp = await oauth.google.get("https://www.googleapis.com/oauth2/v2/userinfo", token=access_token)
        user_info = resp.json()
    except Exception:   # OAuth2Error, a stale state, Google unreachable
        return _oauth_failed(role, "Google")
    email = user_info.get("email", "")
    name = user_info.get("name", "")
    if not email:
        return _oauth_failed(role, "Google")
    if role in _STAFF_ROLES:
        return _staff_oauth_redirect(db, email, role)

    # The login cookies go on the redirect itself: cookies set on an injected
    # `response` are dropped when a handler returns its own Response, which left
    # the traveler on the login page after "Congratulations"
    frontend_url = settings.FRONTEND_URL
    redirect = RedirectResponse(f"{frontend_url}/login?google=success")
    service = AuthService(db)
    try:
        service.google_login(email, name, redirect)
    except Exception:
        return RedirectResponse(f"{frontend_url}/login?error=google_failed")

    return redirect
#=================================
# microsoft login
#================================
@router.get("/microsoft/login")
def microsoft_login(request: Request, role: str = "traveler"):
    _remember_oauth_role(request, role)
    base_url = f"https://login.microsoftonline.com/{os.getenv('MS_TENANT_ID')}/oauth2/v2.0/authorize"

    params = {
        "client_id": os.getenv("MS_CLIENT_ID"),
        "response_type": "code",
        "redirect_uri": os.getenv("MS_REDIRECT_URI"),
        "response_mode": "query",
        "scope": "openid profile email User.Read",
    }

    auth_url = f"{base_url}?{urllib.parse.urlencode(params)}"

    return RedirectResponse(auth_url)


#  Step 2: Callback
@router.get("/microsoft/callback")
async def microsoft_callback(request: Request, code: str = None, db: Session = Depends(get_db)):
    """Microsoft sends the user back here: a traveler is logged in like a Google
    sign-in (cookies on the redirect to the site's login page, which takes them
    on to their dashboard); the admin-partner page's sign-in goes back there."""
    role = request.session.pop("oauth_role", "traveler")
    if not code:   # cancelled on Microsoft's page, or Microsoft refused
        return _oauth_failed(role, "Microsoft")
    try:
        user_info = await get_microsoft_data(code)
    except Exception:
        return _oauth_failed(role, "Microsoft")

    email = (user_info.get("email") or "").strip()
    if not email:
        return _oauth_failed(role, "Microsoft")
    if role in _STAFF_ROLES:
        return _staff_oauth_redirect(db, email, role)

    frontend_url = settings.FRONTEND_URL
    redirect = RedirectResponse(f"{frontend_url}/login?microsoft=success")
    try:
        AuthService(db).oauth_login(email, user_info.get("name") or "", redirect, provider="microsoft")
    except Exception:
        return RedirectResponse(f"{frontend_url}/login?error=microsoft_failed")
    return redirect
# ==============================
# Sign in with a code (Google / Microsoft without a return address)
# ==============================
# The test server is http://<IP>: Google never sends a sign-in back to an IP,
# Microsoft never to http:// (other than localhost). There the login pages use
# a code instead (app/services/device_login_service.py): start → the popup shows
# the code and the page to type it on; poll → logged in once the user has
# picked their account — the same role checks and cookies as the redirect
# sign-in above. The flow lives in the server session of the browser that
# started it, so only that browser can finish it.
class _DeviceStart(_BM):
    role: str = "traveler"


@router.post("/device/{provider}/start")
def device_login_start(provider: str, body: _DeviceStart, request: Request):
    provider = provider.lower()
    if provider not in device_login.PROVIDERS:
        raise HTTPException(status_code=404, detail="Unknown sign-in provider")
    name = device_login.PROVIDER_NAMES[provider]
    if not device_login.configured(provider):
        raise HTTPException(
            status_code=503,
            detail=f"{name} sign-in with a code isn't set up on this server "
                   f"({device_login.missing_setting(provider)} missing).",
        )
    try:
        flow = device_login.start(provider)
    except device_login.DeviceLoginError as e:
        raise HTTPException(status_code=502, detail=str(e))
    request.session["device_login"] = {
        "provider": provider,
        "role": body.role if body.role in _OAUTH_ROLES else "traveler",
        "device_code": flow["device_code"],
        "interval": flow["interval"],
        "expires_at": time.time() + flow["expires_in"],
        "next_poll_at": time.time() + flow["interval"],
    }
    return {
        "provider": provider,
        "user_code": flow["user_code"],
        "verification_url": flow["verification_url"],
        "expires_in": flow["expires_in"],
        "interval": flow["interval"],
    }


@router.post("/device/poll")
def device_login_poll(request: Request, db: Session = Depends(get_db)):
    """status: pending (ask again after `interval` s) | ok (logged in — cookies
    set; `redirect` for the admin / partner page) | refused (`detail`: e.g. the
    email isn't an admin) | denied (cancelled on Google / Microsoft) | expired |
    error."""
    flow = request.session.get("device_login")
    now = time.time()
    if not flow or now > flow.get("expires_at", 0):
        request.session.pop("device_login", None)
        return {"status": "expired"}
    if now < flow.get("next_poll_at", 0):   # never faster than the provider allows
        return {"status": "pending", "interval": flow["interval"]}

    provider, role = flow["provider"], flow["role"]
    status, user = device_login.poll(provider, flow["device_code"])
    if status in ("pending", "slow_down"):
        if status == "slow_down":
            flow["interval"] += 5
        flow["next_poll_at"] = now + flow["interval"]
        request.session["device_login"] = flow
        return {"status": "pending", "interval": flow["interval"]}
    request.session.pop("device_login", None)
    if status != "ok":
        return {"status": status}

    name = device_login.PROVIDER_NAMES[provider]
    if role in _STAFF_ROLES:
        response = JSONResponse({"status": "ok", "role": role,
                                 "redirect": "/partner/dashboard" if role == "partner" else "/dashboard"})
        try:
            AuthService(db).staff_oauth_login(user["email"], role, response)   # the login cookies go on this response
        except HTTPException as e:
            return {"status": "refused", "detail": str(e.detail)}
        except Exception:
            return {"status": "error", "detail": f"{name} sign-in failed. Please try again."}
        return response

    response = JSONResponse({"status": "ok", "role": "traveler"})
    try:
        AuthService(db).oauth_login(user["email"], user["name"], response, provider=provider)
    except Exception:
        return {"status": "error", "detail": f"{name} sign-in failed. Please try again."}
    return response


# ==============================
# Admin Login
# ==============================
@router.post("/admin/login")
def admin_login(login_data: AdminLogin, response: Response, db: Session = Depends(get_db)):
    service = AuthService(db)
    return service.admin_login(login_data, response)


# ==============================
# Logout
# ==============================
@router.post("/logout")
def logout(request: Request, response: Response):
    service = AuthService(None)
    return service.logout(request, response)


# ==============================
# Forgot Password (Send OTP)
# ==============================
@router.post("/forgot-password")
def forgot_password(data: UserForgotPassword, db: Session = Depends(get_db)):

    email_service = EmailService(db)

    # ✅ This must use DB
    return email_service.send_otp(data.email, db)




#i add this for forget
@router.post("/verify-otp-forget-password")
def verify_opt(data: VerifyOTPRequest, db: Session = Depends(get_db)):
    from app.models.temp_otp import TempOtp
    from datetime import datetime as dt
    email_service = EmailService(db)
    normalized = data.email.strip().lower()

    # Check DB record state before verifying
    record = (
        db.query(TempOtp)
        .filter(TempOtp.email == normalized, TempOtp.used == False)
        .order_by(TempOtp.created_at.desc())
        .first()
    )

    if not record:
        raise HTTPException(status_code=400, detail="No active OTP found. Please request a new OTP.")

    if record.expires_at < dt.utcnow():
        db.delete(record)
        db.commit()
        raise HTTPException(status_code=400, detail="OTP has expired. Please request a new OTP.")

    is_valid = email_service.verify_otp(normalized, data.otp)
    print("OTP VALID:", is_valid)

    if not is_valid:
        db.refresh(record)
        # Forgot-password max 3 wrong attempts → lock
        if record.attempts >= 3:
            db.delete(record)
            db.commit()
            raise HTTPException(
                status_code=429,
                detail="Account temporarily locked due to too many wrong OTP attempts. Please request a new OTP."
            )
        remaining = 3 - record.attempts
        raise HTTPException(
            status_code=400,
            detail=f"Invalid OTP. You have {remaining} attempt(s) remaining."
        )

    return {"message": "OTP verified successfully"}



# ==============================
# Reset Password
# ==============================
@router.post("/reset-password")
def reset_password(data: UserResetPassword, db: Session = Depends(get_db)):
    email_service = EmailService(db)
    return email_service.verfiy_restpassword_otp(data, db)
    # email = data.email.lower().strip()

    # user = db.query(User).filter(User.email == email).first()

    # if not user:
    #     raise HTTPException(status_code=404, detail="User not found")
    
    # # ✅ Check OTP match
    # if user.otp != data.otp:
    #     raise HTTPException(status_code=400, detail="Invalid or expired OTP")

    # # ✅ Check expiry
    # if not user.otp_expiry or user.otp_expiry < datetime.utcnow():
    #     raise HTTPException(status_code=400, detail="Invalid or expired OTP")

    # # ✅ Hash new password
    # hashed_password = security.hash_password(data.new_password)
    # user.password_hash = hashed_password

    # # ✅ Clear OTP after successful reset
    # user.otp = None
    # user.otp_expiry = None

    # db.commit()

    # return {"message": "Password reset successfully"}


# ==============================
# DEV/TEST: Reset expiry state + send both emails immediately
# GET /auth/test-expiry?email=xxx   → resets last_login_at to NOW, clears flags
# GET /auth/test-expiry?email=xxx&trigger=reminder  → sends reminder email now
# GET /auth/test-expiry?email=xxx&trigger=expiry    → sends expiry email now
# ==============================
@router.get("/test-expiry")
def test_expiry_email(
    email: str,
    trigger: str = "reset",
    db: Session = Depends(get_db)
):
    from app.models.user import User
    user = db.query(User).filter(User.email == email.strip().lower()).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    email_service = EmailService(db)

    if trigger == "reminder":
        ok = email_service.send_password_expiry_reminder_email(user.email)
        return {"sent": ok, "type": "reminder (40-day warning)", "to": user.email}

    if trigger == "expiry":
        ok = email_service.send_password_expiry_email(user.email)
        return {"sent": ok, "type": "expiry (45-day expired)", "to": user.email}

    # Default: reset last_login_at to NOW so timer restarts fresh
    from datetime import datetime as _dt
    user.last_login_at = _dt.utcnow()
    user.password_expiry_notified = False
    user.password_expiry_reminder_sent = False
    user.password_expiry_last_prompted = None
    db.commit()
    return {
        "message": "State reset. last_login_at set to NOW.",
        "email": user.email,
        "reminder_email_in": "3 minutes",
        "expiry_email_in":   "5 minutes (on next login attempt)",
    }


# ==============================
# Security Question (for locked account recovery)
# ==============================
@router.get("/security-question")
def get_security_question(email: str, db: Session = Depends(get_db)):
    from app.models.user import User
    normalized = email.strip().lower()
    user = db.query(User).filter(User.email == normalized).first()
    if not user or not user.security_question:
        raise HTTPException(status_code=404, detail="User not found or no security question set.")
    return {"question": user.security_question}


@router.post("/verify-security-question")
def verify_security_question(data: SecurityQuestionVerify, db: Session = Depends(get_db)):
    from app.models.user import User
    from app.core.security import security as sec
    email    = data.email.strip().lower()
    question = data.question.strip()
    answer   = data.answer.strip().lower()  # case-insensitive

    user = db.query(User).filter(User.email == email).first()
    if not user or not user.security_answer or not user.security_question:
        raise HTTPException(status_code=404, detail="User not found.")

    # Verify the selected question matches the stored question
    if question and user.security_question.strip().lower() != question.lower():
        raise HTTPException(status_code=400, detail="Incorrect question or answer. Please try again.")

    # Verify answer (case-insensitive — answers stored as lowercased hash)
    if not sec.verify_password(answer, user.security_answer):
        raise HTTPException(status_code=400, detail="Incorrect answer. Please try again.")

    # Both match — send forgot-password OTP so user can reset password
    email_service = EmailService(db)
    return email_service.send_otp(email, db)


# ==============================
# Admin/Partner Forgot Password (Send OTP)
# Checks admins table first, then users (partner) table
# ==============================
@router.post("/admin/forgot-password")
def admin_forgot_password(data: UserForgotPassword, db: Session = Depends(get_db)):
    from app.models.admin import Admin as AdminModel
    normalized = data.email.strip().lower()

    admin = db.query(AdminModel).filter(AdminModel.email == normalized).first()
    partner = db.query(User).filter(User.email == normalized).first()

    if not admin and not partner:
        raise HTTPException(status_code=400, detail="No account found with this email address.")

    email_service = EmailService(db)
    return email_service.send_otp_direct(normalized)


# ==============================
# Admin/Partner Reset Password
# Updates password in admins or users table as appropriate
# ==============================
@router.post("/admin/reset-password")
def admin_reset_password(data: UserResetPassword, db: Session = Depends(get_db)):
    from app.models.admin import Admin as AdminModel
    from app.services.email_service import EmailService

    normalized = data.email.strip().lower()

    email_service = EmailService(db)
    if not email_service.is_otp_verified(normalized):
        raise HTTPException(status_code=400, detail="OTP verification required before resetting password.")

    if data.new_password != data.conform_password:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    import re as _re
    pattern = r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$"
    if not _re.match(pattern, data.new_password):
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters and include uppercase, lowercase, number, and special character.")

    from app.models.password_history import UserPasswordHistory
    from app.models.admin_password_history import AdminPasswordHistory

    def _cleanup_otp(email):
        from app.models.temp_otp import TempOtp
        from app.services.email_service import _verified_reset_emails
        db.query(TempOtp).filter(TempOtp.email == email).delete()
        db.commit()
        _verified_reset_emails.discard(email)

    admin = db.query(AdminModel).filter(AdminModel.email == normalized).first()
    if admin:
        # Check current password
        if security.verify_password(data.new_password, admin.password_hash):
            raise HTTPException(status_code=400, detail="New password cannot be the same as your current password.")

        # Check last 5 admin passwords
        admin_history = (
            db.query(AdminPasswordHistory)
            .filter(AdminPasswordHistory.admin_id == admin.id)
            .order_by(AdminPasswordHistory.created_at.desc())
            .limit(3)
            .all()
        )
        for record in admin_history:
            if security.verify_password(data.new_password, record.password_hash):
                raise HTTPException(status_code=400, detail="This password was used recently. Please choose a different password (last 3 passwords cannot be reused).")

        # Save current password to history before overwriting
        db.add(AdminPasswordHistory(admin_id=admin.id, password_hash=admin.password_hash))
        admin.password_hash = security.hash_password(data.new_password)
        db.commit()
        _cleanup_otp(normalized)
        return {"message": "Password reset successfully"}

    partner = db.query(User).filter(User.email == normalized).first()
    if partner:
        if security.verify_password(data.new_password, partner.password_hash):
            raise HTTPException(status_code=400, detail="New password cannot be the same as your current password.")
        history = (
            db.query(UserPasswordHistory)
            .filter(UserPasswordHistory.user_id == partner.id)
            .order_by(UserPasswordHistory.created_at.desc())
            .limit(3)
            .all()
        )
        for record in history:
            if security.verify_password(data.new_password, record.password_hash):
                raise HTTPException(status_code=400, detail="This password was used recently. Please choose a different password.")
        db.add(UserPasswordHistory(user_id=partner.id, password_hash=partner.password_hash))
        partner.password_hash = security.hash_password(data.new_password)
        db.commit()
        _cleanup_otp(normalized)
        return {"message": "Password reset successfully"}

    raise HTTPException(status_code=400, detail="Account not found.")


# ==============================
# Session Check (heartbeat — read-only, does NOT reset inactivity timer)
# Frontend polls this every 30s. Returns 401 session_expired when idle > 1 min.
# ==============================
@router.get("/session-check")
def session_check(request: Request):
    token = request.cookies.get("access_token")
    if not token:
        raise HTTPException(status_code=401, detail="session_expired")
    from app.core.session_tracker import check_session_active
    if not check_session_active(token):
        raise HTTPException(status_code=401, detail="session_expired")
    return {"status": "active"}


# ==============================
# Ping — resets the inactivity timer (called on user activity)
# Middleware handles the actual timer reset via check_and_update_activity
# ==============================
@router.get("/ping")
def ping(request: Request):
    token = request.cookies.get("access_token")
    if not token:
        raise HTTPException(status_code=401, detail="session_expired")
    from app.core.session_tracker import check_session_active
    if not check_session_active(token):
        raise HTTPException(status_code=401, detail="session_expired")
    return {"status": "ok"}


# ==============================
# Current logged-in traveler's profile (used to auto-fill booking forms)
# ==============================
@router.get("/me")
def get_my_profile(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email,
        "full_name": getattr(current_user, "full_name", None),
        "full_name_ar": getattr(current_user, "full_name_ar", None),
        "mobile_number": getattr(current_user, "mobile_number", None),
        "profile_image": getattr(current_user, "profile_image", None),
        "role": getattr(current_user.role, "value", current_user.role),
    }


from fastapi import File, UploadFile as _UploadFile
from pydantic import BaseModel as _BM2

class _ProfileUpdate(_BM2):
    full_name: str = ""
    mobile_number: str = ""
    email: str = ""


class _LanguageUpdate(_BM2):
    language: str = "en"


@router.patch("/me/language")
def update_my_language(
    body: _LanguageUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Keep the account's stored language preference in sync with the UI toggle.
    Server-side content that depends on it (e.g. the booking confirmation
    email) reads this field, so it must track whichever language the
    traveler is actually browsing in — not just their one-time signup choice.
    """
    lang = (body.language or "en").strip().lower()
    if lang not in ("en", "ar"):
        lang = "en"
    current_user.preferred_language = lang
    db.commit()
    return {"preferred_language": current_user.preferred_language}


class _EmailOtpRequest(_BM2):
    email: str


class _EmailOtpVerify(_BM2):
    email: str
    otp: str


@router.post("/me/send-email-otp")
def send_profile_email_otp(
    body: _EmailOtpRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Send a verification OTP to a new email the logged-in user wants to set."""
    new_email = (body.email or "").strip().lower()
    if not new_email:
        raise HTTPException(status_code=400, detail="Email is required.")
    if new_email == (current_user.email or "").lower():
        raise HTTPException(status_code=400, detail="This is already your current email.")
    taken = db.query(User).filter(User.email == new_email, User.id != current_user.id).first()
    if taken:
        raise HTTPException(status_code=409, detail="This email is already in use by another account.")
    EmailService(db).send_otp_direct(new_email)
    return {"message": "OTP sent successfully"}


@router.get("/me/check-mobile")
def check_mobile_available(
    mobile: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Real-time check: is this mobile number already used by ANOTHER account?"""
    normalized = (mobile or "").strip()
    if not normalized:
        return {"exists": False}
    taken = (
        db.query(User)
        .filter(User.mobile_number == normalized, User.id != current_user.id)
        .first()
    )
    return {"exists": taken is not None}


@router.get("/me/check-email")
def check_email_available(
    email: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Real-time check: is this email already used by ANOTHER account?"""
    normalized = (email or "").strip().lower()
    if not normalized:
        return {"exists": False}
    taken = (
        db.query(User)
        .filter(User.email.ilike(normalized), User.id != current_user.id)
        .first()
    )
    return {"exists": taken is not None}


@router.post("/me/verify-email-otp")
def verify_profile_email_otp(
    body: _EmailOtpVerify,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Verify the OTP for a new email. On success the email is marked verified
    (TempOtp.used=True) so the subsequent PATCH /me is allowed to save it."""
    new_email = (body.email or "").strip().lower()
    is_valid = EmailService(db).verify_otp(new_email, (body.otp or "").strip())
    if not is_valid:
        raise HTTPException(status_code=400, detail="Invalid or expired OTP. Please try again.")
    return {"verified": True}


@router.patch("/me")
def update_my_profile(
    body: _ProfileUpdate,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.admin import Admin
    if isinstance(current_user, Admin):
        # The admin account has no name/mobile columns — only its photo is
        # editable (POST /me/upload-photo); the UI shows its name as "Admin".
        raise HTTPException(status_code=400, detail="Only the profile photo can be changed for the admin account.")
    email_changed = False
    if body.full_name:
        # Store the name in English regardless of the script it was typed in, and
        # cache an Arabic version alongside for display when Arabic is selected —
        # same pattern used for booking traveler names and cruise listing fields.
        from app.utils.arabic_translator import translate_name_to_english, translate_name_to_arabic
        english_name = translate_name_to_english(body.full_name) or body.full_name
        current_user.full_name = english_name
        current_user.full_name_ar = translate_name_to_arabic(english_name)
    if body.mobile_number:
        new_mobile = body.mobile_number.strip()
        if new_mobile != (current_user.mobile_number or ""):
            taken_mobile = (
                db.query(User)
                .filter(User.mobile_number == new_mobile, User.id != current_user.id)
                .first()
            )
            if taken_mobile:
                raise HTTPException(status_code=409, detail="This mobile number is already in use by another account.")
        current_user.mobile_number = new_mobile
    if body.email:
        new_email = body.email.strip().lower()
        if new_email != (current_user.email or "").lower():
            # Ensure the new email is not taken by someone else.
            taken = db.query(User).filter(User.email == new_email, User.id != current_user.id).first()
            if taken:
                raise HTTPException(status_code=409, detail="This email is already in use by another account.")
            # Require a recent OTP verification (TempOtp.used=True) for this email.
            from app.models.temp_otp import TempOtp
            verified = (
                db.query(TempOtp)
                .filter(
                    TempOtp.email == new_email,
                    TempOtp.used == True,  # noqa: E712
                    TempOtp.created_at >= datetime.utcnow() - timedelta(minutes=30),
                )
                .first()
            )
            if not verified:
                raise HTTPException(status_code=400, detail="Please verify the new email with an OTP before saving.")
            current_user.email = new_email
            email_changed = True
    db.commit()
    db.refresh(current_user)

    # The auth cookie identifies the user by email (JWT 'sub'). If the email just
    # changed, the old cookie would no longer resolve to a user (→ 404 / "session
    # expired" on the next request). Re-issue the cookie with the new email so the
    # current session stays valid.
    if email_changed:
        role_val = getattr(current_user.role, "value", current_user.role)
        new_token = security.create_access_token({"sub": current_user.email, "role": role_val})
        response.set_cookie(
            key="access_token",
            value=new_token,
            httponly=True,
            secure=False,
            samesite="Lax",
            max_age=None,
            path="/",
        )

    return {
        "id": current_user.id,
        "email": current_user.email,
        "full_name": current_user.full_name,
        "full_name_ar": current_user.full_name_ar,
        "mobile_number": current_user.mobile_number,
        "profile_image": current_user.profile_image or None,
    }


@router.post("/me/upload-photo")
def upload_my_photo(
    file: _UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.services.user_service import UserService

    from app.models.admin import Admin

    ct = (file.content_type or "").lower()
    if ct and not ct.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only image files are allowed")

    if isinstance(current_user, Admin):
        # Admins live in their own table — never route through UserService,
        # which would overwrite the users row that happens to share this id.
        from app.utils.file_upload import FileUploader
        path = FileUploader().save_profile_image(file, f"admin_{current_user.id}")
        current_user.profile_image = path
        db.commit()
        return {"message": "Profile photo updated", "profile_image": path}

    result = UserService(db).update_profile_image(current_user.id, file)
    return {
        "message": "Profile photo updated",
        "profile_image": result.get("profile_image", ""),
    }
