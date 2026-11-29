# app/core/dependencies.py
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt
from pydantic import BaseModel as PydanticBaseModel
from sqlalchemy.orm import Session

# Import from session directly, not from db.__init__
from app.db.session import SessionLocal, get_db
# from app.core.security import security
from app.repositories.user_repository import UserRepository
from app.repositories.admin_repository import AdminRepository
from app.core.security import SecurityService
from app.models.admin import Admin
from app.models.user import User


security_scheme = HTTPBearer()


def get_request_locale(request: Request) -> str:
    language = (request.headers.get("Accept-Language") or "en").strip().lower()
    if language.startswith("ar"):
        return "ar"
    return "en"


def _has_localized_value(value) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, tuple, dict, set)):
        return bool(value)
    return True


def localize_response_payload(payload, locale: str):
    if locale != "ar":
        return payload

    if isinstance(payload, PydanticBaseModel):
        payload = payload.model_dump()

    if isinstance(payload, list):
        return [localize_response_payload(item, locale) for item in payload]

    if isinstance(payload, tuple):
        return tuple(localize_response_payload(item, locale) for item in payload)

    if not isinstance(payload, dict):
        return payload

    localized = {
        key: localize_response_payload(value, locale)
        for key, value in payload.items()
    }

    for key, value in list(localized.items()):
        if not key.endswith("_ar") or not _has_localized_value(value):
            continue
        base_key = key[:-3]
        if base_key in localized:
            localized[base_key] = value

    return localized

# Remove this duplicate definition - it's already in session.py
# def get_db():
#     db = SessionLocal()
#     try:
#         yield db
#     finally:
#         db.close()

# def get_current_user(
#     credentials: HTTPAuthorizationCredentials = Depends(security_scheme),
#     db: Session = Depends(get_db)
# ):
#     token = credentials.credentials
#     payload = security.decode_token(token)
    
#     email = payload.get("sub")
#     if not email:
#         raise HTTPException(
#             status_code=status.HTTP_401_UNAUTHORIZED,
#             detail="Invalid token"
#         )
    
#     user_repo = UserRepository(db)
#     user = user_repo.get_by_email(email)
    
#     if not user or not user.is_active:
#         raise HTTPException(
#             status_code=status.HTTP_403_FORBIDDEN,
#             detail="User not found or inactive"
#         )
    
#     return user


# i updated this code get the cookies

#     db: Session = Depends(get_db)
def get_current_user(request: Request, db: Session = Depends(get_db)):
    token = request.cookies.get("access_token")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please log in."
        )
    payload = SecurityService.decode_token(token)
    email = payload.get("sub") # The JWT uses 'sub' for email
    role = payload.get("role")

    if not email:
        raise HTTPException(status_code=401, detail="Invalid token payload")

    if role == "admin":
        admin_repo = AdminRepository(db)
        user = admin_repo.get_by_email(email)
    elif role in ["partner", "user", "traveler"]:
        partner_repo = UserRepository(db)
        user = partner_repo.get_by_email(email)
    else:
        raise HTTPException(status_code=403, detail="Access denied: insufficient role")

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # ── Enforce partner suspension on EVERY request (not just login) so an
    # already-logged-in partner is blocked the moment they're suspended. If the
    # suspension period has passed, auto-reactivate and let them through.
    if role == "partner":
        from app.models.partner import Partner, PartnerStatus
        from datetime import datetime, timezone
        prow = db.query(Partner).filter(Partner.user_id == user.id).first()
        status_val = str(getattr(prow.status, "value", prow.status)).lower() if prow else None
        if prow and status_val == "suspended":
            until = prow.suspended_until
            if until is not None and until.tzinfo is None:
                until = until.replace(tzinfo=timezone.utc)
            # Auto-reactivate ONLY after the suspension date has fully passed (they
            # stay blocked through the whole end day). No date = indefinite = never here.
            if until and datetime.now(timezone.utc).date() > until.date():
                prow.status = PartnerStatus.ACTIVE
                prow.suspended_until = None
                db.commit()
            else:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="account_suspended",
                )

    return user


def ensure_partner_write_access(current_user, db: Session):
    """Block WRITE actions for a partner whose admin-controlled access is DISABLED
    (read-only mode). Admins and other roles are unaffected here — they have their
    own guards. A partner with no Partner row is treated as enabled (edge case)."""
    role = getattr(getattr(current_user, "role", None), "value", getattr(current_user, "role", None))
    if str(role).lower() != "partner":
        return
    from app.models.partner import Partner
    prow = db.query(Partner).filter(Partner.user_id == current_user.id).first()
    if prow is not None:
        access_val = getattr(prow.access, "value", prow.access)
        if str(access_val).lower() == "disabled":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="read_only_access",
            )


def require_login(request: Request, db: Session = Depends(get_db)):
    """
    Dependency — requires a valid traveler session cookie.

    Raises 401 immediately if:
      - no access_token cookie is present, OR
      - the token is invalid / expired.

    Returns the User object on success.
    Use this on every booking / payment endpoint instead of get_current_user
    so the frontend logincheck.js and the backend are in sync.
    """
    token = request.cookies.get("access_token")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="login_required",          # frontend key the popup listens for
        )

    payload = SecurityService.decode_token(token)
    email = payload.get("sub")
    role  = payload.get("role")

    if not email:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="login_required")

    # Only travelers are allowed to book — partners/admins use their own portals
    if role not in ("traveler", "user"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only registered travelers can make bookings.",
        )

    user_repo = UserRepository(db)
    user = user_repo.get_by_email(email)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="login_required",
        )
    return user


def get_optional_traveler(request: Request, db: Session = Depends(get_db)):
    """
    Like require_login, but never raises — returns the traveler User on a
    valid session cookie, or None for an anonymous/invalid one.

    Used on public browse/search endpoints (cruise listing, SeShat search)
    that must keep working for anonymous visitors, but still want to know
    WHICH traveler is searching when one is logged in — that's what feeds the
    push-notification "cruise search interest" tracking (see
    push_service.log_cruise_search), so a price drop only pings people who
    actually looked at that cruise, not the whole user base.
    """
    token = request.cookies.get("access_token")
    if not token:
        return None
    try:
        payload = SecurityService.decode_token(token)
        email = payload.get("sub")
        role = payload.get("role")
        if not email or role not in ("traveler", "user"):
            return None
        user = UserRepository(db).get_by_email(email)
        if not user or not user.is_active:
            return None
        return user
    except Exception:
        return None


def require_admin(request: Request, db: Session = Depends(get_db)):
    """Dependency — requires a valid admin session cookie."""
    token = request.cookies.get("access_token")
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    payload = SecurityService.decode_token(token)
    role = payload.get("role")
    if role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")

    email = payload.get("sub")
    admin_repo = AdminRepository(db)
    admin = admin_repo.get_by_email(email)
    if not admin:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin not found")
    return admin


def get_current_vendor(
    current_user = Depends(get_current_user)
):
    if current_user.role != "partner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vendor access required"
        )
    return current_user

# def get_current_admin(
#     credentials: HTTPAuthorizationCredentials = Depends(security_scheme),
#     db: Session = Depends(get_db)
# ):
#     token = credentials.credentials
#     payload = security.decode_token(token)
    
#     admin_id = payload.get("sub")
#     if not admin_id:
#         raise HTTPException(
#             status_code=status.HTTP_401_UNAUTHORIZED,
#             detail="Invalid token"
#         )
    
#     admin_repo = AdminRepository(db)
#     admin = admin_repo.get(int(admin_id))
    
#     if not admin or not admin.is_active:
#         raise HTTPException(
#             status_code=status.HTTP_403_FORBIDDEN,
#             detail="Admin not found or inactive"
#         )
    
#     return admin