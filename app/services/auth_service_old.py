from sqlalchemy.orm import Session
from fastapi import HTTPException, status, Response, Request
import re
import threading
import time
from datetime import datetime, timedelta

from app.core.session_tracker import INACTIVITY_TIMEOUT_SECONDS as _SESSION_TIMEOUT_SECONDS


def _set_session_expires_cookie(response: Response):
    """Set JS-readable session_expires cookie so frontend can auto-detect expiry."""
    response.set_cookie(
        key="session_expires",
        value=str(int(time.time()) + _SESSION_TIMEOUT_SECONDS),
        httponly=False,
        secure=False,
        samesite="lax",
        path="/",
    )

from app.core.security import security
from app.repositories.user_repository import UserRepository
from app.repositories.admin_repository import AdminRepository
from app.services.email_service import EmailService, _pending_signups
from app.schemas.user import UserCreate, UserLogin
from app.schemas.admin import AdminLogin
from app.core.config import settings
from app.core.session_tracker import register_session, clear_session

# In-memory login attempt tracker: email -> {count, locked_until}
_failed_attempts: dict = {}
_attempts_lock = threading.Lock()
MAX_FAILED_ATTEMPTS = 3
LOCKOUT_MINUTES = 10


def _check_lockout(email: str, role: str = "traveler"):
    with _attempts_lock:
        data = _failed_attempts.get(email)
        if data and data["locked_until"] and datetime.utcnow() < data["locked_until"]:
            if role in ("admin", "partner"):
                detail = "Account temporarily locked for 10 minutes due to too many failed attempts. Please try again later."
            else:
                detail = "Account temporarily locked due to too many failed attempts. Please verify your security question to reset your password."
            raise HTTPException(status_code=429, detail=detail)


def _record_failed_attempt(email: str) -> int:
    """Record a failed attempt and return remaining attempts before lockout."""
    with _attempts_lock:
        if email not in _failed_attempts:
            _failed_attempts[email] = {"count": 0, "locked_until": None}
        _failed_attempts[email]["count"] += 1
        count = _failed_attempts[email]["count"]
        if count >= MAX_FAILED_ATTEMPTS:
            _failed_attempts[email]["locked_until"] = datetime.utcnow() + timedelta(minutes=LOCKOUT_MINUTES)
            return 0  # locked
        return MAX_FAILED_ATTEMPTS - count  # remaining attempts


def _clear_failed_attempts(email: str):
    with _attempts_lock:
        _failed_attempts.pop(email, None)


class AuthService:

    def __init__(self, db: Session):
        self.db = db
        self.user_repo = UserRepository(db) if db else None
        self.admin_repo = AdminRepository(db) if db else None
        self.email_service = EmailService(db)

    def register(self, user_data: UserCreate) -> dict:
        #validate name
        
        check_name = r"^[a-zA-Z؀-ۿ ]+$"
        if not re.match(check_name, user_data.name):
            raise HTTPException(status_code=400, detail="Only letters allowed in name")
        
        check_phone_number = r"^\+?[0-9]{7,15}$"
        cleaned_phone = re.sub(r"[\s\-()]", "", user_data.phone_number)
        if not re.match(check_phone_number, cleaned_phone):
            raise HTTPException(status_code=400, detail="Invalid phone number. Include country code (e.g. +919876543210).")
        # Validate email
        email_pattern = r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$"
        if not re.match(email_pattern, user_data.email):
            raise HTTPException(status_code=400, detail="Invalid email format")

        # Validate password
        password_pattern = r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$"
        if not re.match(password_pattern, user_data.password):
            raise HTTPException(
                status_code=400,
                detail="Password must include uppercase, lowercase, number, and special character"
            )
            #confirm password
        # if not re.match(password_pattern,user_data.conform_password):
        #     raise HTTPException(
        #         status_code=400,
        #         detail="Conform Password must include uppercase, lowercase, number, and special character"
        #     )
        
        if (user_data.password!=user_data.conform_password):
            raise HTTPException(
                status_code=400,
                detail="Password Must match"
            )
        
        # Normalize email to lowercase — emails in the DB may have been stored
        # in mixed case (e.g. via partner creation), so always use lowercase
        # for both duplicate checks and for storing new accounts.
        normalized_email = user_data.email.strip().lower()

        # Check if user already exists (verified in DB)
        existing = self.user_repo.get_by_email(normalized_email)
        if existing:
            from app.models.user import UserRole
            from app.models.partner_request import PartnerRequest
            if existing.role == UserRole.PARTNER:
                raise HTTPException(
                    status_code=409,
                    detail="already_a_partner"
                )
            raise HTTPException(status_code=409, detail="User already exists")

        # Block only if an actual partner USER account exists (not just a request record).
        # partner_requests without a corresponding users row must not block signup.

        if self.user_repo.get_by_phone(user_data.phone_number):
            raise HTTPException(status_code=409, detail="Phone already exists")

        # Hash password and security answer before storing
        hashed_password = security.hash_password(user_data.password)
        hashed_answer = (
            security.hash_password(user_data.security_answer.strip().lower())
            if user_data.security_answer else None
        )

        # Store pending data in memory — DB write happens only after OTP verified
        pending_data = {
            "full_name": user_data.name,
            "mobile_number": user_data.phone_number,
            "email": normalized_email,   # always store lowercase
            "password_hash": hashed_password,
            "preferred_language": user_data.preferred_language or "en",
            "security_question": user_data.security_question,
            "security_answer": hashed_answer,
        }

        self.email_service.signup_send_otp(normalized_email, pending_data)
        return {"message": "OTP sent to email"}

    def login(self, login_data: UserLogin, response: Response) -> dict:
        email = login_data.email

        # Check if account is temporarily locked
        _check_lockout(email)

        user = self.user_repo.get_by_email(email)
        if not user:
            remaining = _record_failed_attempt(email)
            if remaining == 0:
                raise HTTPException(status_code=429, detail="Account temporarily locked due to too many failed attempts. Please verify your security question to reset your password.")
            raise HTTPException(status_code=401, detail=f"Invalid email or password. {remaining} attempt(s) remaining before account is locked.")

        if not user.is_active:
            raise HTTPException(status_code=403, detail="Please verify your email first")

        from app.models.user import UserRole
        if user.role == UserRole.PARTNER:
            raise HTTPException(status_code=403, detail="partner_account")

        if user.password_hash == "oauth_user":
            pass  # OAuth user → skip password verification
        else:
            if not security.verify_password(login_data.password, user.password_hash):
                remaining = _record_failed_attempt(email)
                if remaining == 0:
                    raise HTTPException(
                        status_code=429,
                        detail="Account temporarily locked due to too many failed attempts. Please verify your security question to reset your password."
                    )
                raise HTTPException(
                    status_code=401,
                    detail=f"Invalid email or password. {remaining} attempt(s) remaining before account is locked."
                )

        _clear_failed_attempts(email)

        # ── Password expiry check (same period as the background notices — see
        #    password_expiry_service), shown at most once per period for travelers ──
        from app.services.password_expiry_service import PASSWORD_EXPIRES_AFTER, claim, deliver
        PASSWORD_EXPIRY_SECONDS = PASSWORD_EXPIRES_AFTER.total_seconds()
        is_traveler = getattr(user.role, "value", str(user.role)) == "traveler"
        if is_traveler and user.last_login_at is not None:
            seconds_inactive = (datetime.utcnow() - user.last_login_at).total_seconds()
            if seconds_inactive >= PASSWORD_EXPIRY_SECONDS:
                now = datetime.utcnow()
                already_prompted = (
                    user.password_expiry_last_prompted is not None
                    and (now - user.password_expiry_last_prompted).total_seconds() < PASSWORD_EXPIRY_SECONDS
                )
                if not already_prompted:
                    # The background job may already have sent it — claim() lets
                    # exactly one of them send the expired notice
                    if user.password_hash != "oauth_user" and claim(
                        self.db, user.id, "password_expiry_notified", "password_expiry_reminder_sent"
                    ):
                        deliver(self.db, user, "expired", self.email_service)
                        self.db.refresh(user)
                    user.password_expiry_last_prompted = now
                    self.db.commit()
                    raise HTTPException(status_code=403, detail="password_expired")
                # Already prompted today → allow login

        # Update last_login_at and reset expiry flags
        user.last_login_at = datetime.utcnow()
        user.password_expiry_notified = False
        user.password_expiry_reminder_sent = False
        user.password_expiry_last_prompted = None
        self.db.commit()

        # Update active status
        self.user_repo.update(user.id, is_active=True)

        # Create JWT token
        access_token = security.create_access_token(
            {"sub": user.email, "role": user.role.value}
        )

        remember_me = getattr(login_data, "remember_me", False)
        max_age = 30 * 24 * 60 * 60 if remember_me else None  # 30 days or session

        response.set_cookie(
            key="access_token",
            value=access_token,
            httponly=True,
            secure=False,
            samesite="Lax",
            max_age=max_age,
            path="/",
        )
        register_session(access_token)
        _set_session_expires_cookie(response)

        return {
            "message": "Login successful",
            "access_token": access_token,
            "token_type": "bearer",
            "role": user.role.value
        }
    #Google Loign
    def google_login(self, login_email: str, name: str, response: Response) -> dict:
        user = self.user_repo.get_by_email(login_email)
        if not user:
            # Auto-register Google user
            user = self.user_repo.create(
                full_name=name or login_email.split("@")[0],
                email=login_email,
                password_hash="oauth_google",
                role="traveler",
                preferred_language="en",
                is_active=True,
            )
        else:
            self.user_repo.update(user.id, is_active=True)

        access_token = security.create_access_token(
            {"sub": user.email, "role": getattr(user.role, "value", user.role)}
        )
        response.set_cookie(
            key="access_token",
            value=access_token,
            httponly=True,
            secure=False,
            samesite="Lax",
            path="/",
        )
        register_session(access_token)
        _set_session_expires_cookie(response)
        return {
            "message": "Google Login Successful",
            "access_token": access_token,
            "token_type": "bearer",
            "email": login_email,
        }
    # i updated this for role based login
    def admin_login(self, login_data: AdminLogin, response: Response) -> dict:
        email = login_data.email

        # Check if account is temporarily locked (admin/partner: no security question message)
        _check_lockout(email, role=login_data.role)

        if login_data.role=="admin":

          admin = self.admin_repo.get_by_email(email)

          if not admin or not security.verify_password(login_data.password, admin.password_hash):
             _record_failed_attempt(email)
             raise HTTPException(status_code=401, detail="Invalid email or password")

          if not admin.is_active:
             raise HTTPException(status_code=403, detail="Account is inactive")

          _clear_failed_attempts(email)

          access_token = security.create_access_token(
             {
                "sub": admin.email,
                "role": "admin"
            }
          )

          role="admin"
        elif login_data.role=="partner":
            partner=self.user_repo.get_by_email(email)

            if not partner or not security.verify_password(login_data.password, partner.password_hash):
               _record_failed_attempt(email)
               raise HTTPException(status_code=401, detail="Invalid email or password")

            if partner.role!="partner":
               raise HTTPException(status_code=403, detail="Not an approved partner")

            # ── Suspension gate ──────────────────────────────────────────────
            from app.models.partner import Partner as _Partner, PartnerStatus as _PStatus
            from datetime import datetime as _dt, timezone as _tz
            _prow = self.db.query(_Partner).filter(_Partner.user_id == partner.id).first()
            # Robust status check — works whether ORM returns the enum member or a raw string.
            _status_val = str(getattr(_prow.status, "value", _prow.status)).lower() if _prow else None
            if _prow and _status_val == "suspended":
                # suspended_until comes back timezone-aware from Postgres; normalize
                # any naive value to UTC so the comparison never raises.
                _until = _prow.suspended_until
                if _until is not None and _until.tzinfo is None:
                    _until = _until.replace(tzinfo=_tz.utc)
                # Reactivate only AFTER the suspension date fully passes (blocked
                # through the whole end day); no date = indefinite = never reactivate.
                if _until and _dt.now(_tz.utc).date() > _until.date():
                    _prow.status = _PStatus.ACTIVE
                    _prow.suspended_until = None
                    self.db.commit()
                elif _until:
                    raise HTTPException(
                        status_code=403,
                        detail=f"Hi Partner, you have been suspended by admin. You can log in again after {_until.date().isoformat()}.",
                    )
                else:
                    raise HTTPException(
                        status_code=403,
                        detail="Hi Partner, you have been suspended by admin.",
                    )

            _clear_failed_attempts(email)

            access_token = security.create_access_token(
             {
                "sub": partner.email,
                "role": "partner"
            }
          )
            role="Partner"
        else:
            raise HTTPException(status_code=403, detail="Invalid role")
          # Set cookie
        response.set_cookie(
            key="access_token",
            value=access_token,
            httponly=True,
            secure=False,
            samesite="lax",
            path="/"
        )
        register_session(access_token)
        _set_session_expires_cookie(response)
        return {
            "access_token": access_token,
            "token_type": "bearer",
            "role": role
        }

    def logout(self, request: Request, response: Response) -> dict:
        token = request.cookies.get("access_token")
        if token:
            clear_session(token)
        response.delete_cookie("access_token", path="/")
        response.delete_cookie("session_expires", path="/")
        return {"message": "Logout successful"}