"""
app/middleware/booking_auth_middleware.py
=========================================
Single source of truth for booking / payment / wallet authentication.

Any request whose path starts with one of the PROTECTED_PREFIXES is checked
for a valid, non-expired traveler JWT cookie BEFORE the route handler or any
other dependency runs.

Why middleware instead of per-endpoint Depends?
  - One place to change when new booking endpoints are added.
  - Cannot be accidentally skipped on a new route.
  - Returns a consistent JSON shape that the frontend logincheck.js listens for.

Protected prefixes (all sit under /api/):
  /api/bookings               — create / list / manage bookings
  /api/booking-summary        — traveler booking summaries
  /api/payments               — Stripe checkout sessions
  /api/wallet                 — per-user wallet balance, pay, refund
  /api/etickets               — e-ticket generation / download
  /api/trip-planner/traveler-details  — save traveler passport / contact info

Public prefixes that must NEVER be blocked (browsing phase):
  /api/trip-planner/session   — wizard session creation (public)
  /api/trip-planner/options   — dropdown data (public)
  /api/seshat                 — SeShat AI chat (public)
  /api/cruises                — cruise listing (public)
"""

from __future__ import annotations

import re

from jose import jwt as _jose_jwt, JWTError, ExpiredSignatureError
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.core.config import settings


# ── Paths that REQUIRE a valid traveler session ──────────────────────────────

BOOKING_AUTH_PREFIXES: tuple[str, ...] = (
    "/api/bookings",
    "/api/booking-summary",
    "/api/payments",
    "/api/wallet",
    "/api/etickets",
    "/api/trip-planner/traveler-details",
)

# ── Sub-paths explicitly exempt even if they fall under a protected prefix ───
# verify-topup is exempt from the session-activity check: the user just returned
# from Stripe (an external redirect) so the inactivity timer may have ticked past
# the window even though the JWT is still valid.  The route itself uses
# get_current_user which validates the JWT, so authentication is still enforced.
#
# booking-summary/all is the admin "All Bookings" dashboard — it is guarded by
# its own Depends(require_admin) (role == "admin"), which the traveler-only
# role check below would otherwise reject before the route ever runs.
#
# payments/reconciliation is the admin Payment Reconciliation Dashboard — same
# situation: it sits under /api/payments (a traveler-protected prefix) but is
# actually guarded by its own Depends(require_admin).
EXEMPT_EXACT: frozenset[str] = frozenset({
    # Both verify endpoints are exempt from the inactivity check: the user just
    # returned from Stripe's hosted page, so the inactivity timer may have
    # ticked past the window even though the JWT is still valid.
    "/api/payments/stripe/verify",
    "/api/payments/stripe/verify-topup",
    # Webhook is called by Stripe's servers with no JWT cookie at all.
    "/api/payments/stripe/webhook",
    "/api/booking-summary/all",
    "/api/payments/reconciliation",
})

# Admin Booking Management edits PATCH /api/bookings/{reference} and
# /api/bookings/{reference}/status. Those sit under the traveler-protected
# /api/bookings prefix, so they must skip the traveler-only role check
# after the JWT has already been validated.
_ADMIN_BOOKING_EDIT = re.compile(r"^/api/bookings/[^/]+(?:/status)?$")


def _admin_booking_edit_allowed(method: str, path: str, role: str) -> bool:
    return role == "admin" and method == "PATCH" and bool(_ADMIN_BOOKING_EDIT.match(path))

# ── Unified 401 response the frontend logincheck.js listens for ─────────────

def _login_required_response(reason: str = "login_required") -> JSONResponse:
    return JSONResponse(
        status_code=401,
        content={
            "detail": "login_required",
            "reason": reason,
            "message": "You must be logged in to access this resource.",
        },
        headers={"X-Auth-Required": "true"},
    )


def _forbidden_response(detail: str) -> JSONResponse:
    return JSONResponse(
        status_code=403,
        content={"detail": detail},
    )


# ── Middleware ────────────────────────────────────────────────────────────────

class BookingAuthMiddleware(BaseHTTPMiddleware):
    """
    Intercepts every request that targets the booking / payment / wallet flow
    and validates the access_token cookie BEFORE the route handler runs.

    On success  → passes through to the next handler.
    On failure  → returns 401 {"detail": "login_required"} immediately.
    """

    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        # OPTIONS preflight must always pass through — CORSMiddleware handles it
        if request.method == "OPTIONS":
            return await call_next(request)

        # Fast-path: not a protected route → skip all checks
        if not any(path.startswith(prefix) for prefix in BOOKING_AUTH_PREFIXES):
            return await call_next(request)

        # Explicit exemptions — JWT still validated by the route's get_current_user
        if path in EXEMPT_EXACT:
            return await call_next(request)

        # ── 1. Cookie must exist ─────────────────────────────────────────────
        token = request.cookies.get("access_token")
        if not token:
            return _login_required_response("no_token")

        # ── 2. Token must be valid and not expired ───────────────────────────
        try:
            payload = _jose_jwt.decode(
                token,
                settings.SECRET_KEY,
                algorithms=[settings.ALGORITHM],
            )
        except ExpiredSignatureError:
            return _login_required_response("token_expired")
        except JWTError:
            return _login_required_response("invalid_token")

        # ── 3. Role must be traveler (partners/admins use their own portals) ─
        # Admins may PATCH individual bookings from Booking Management.
        role = payload.get("role", "")
        if role not in ("traveler", "user"):
            if not _admin_booking_edit_allowed(request.method, path, role):
                return _forbidden_response(
                    "Only registered travelers can access the booking flow."
                )

        # ── 4. Inactivity check (reuse existing session tracker) ─────────────
        try:
            from app.core.session_tracker import check_session_active
            if not check_session_active(token):
                return _login_required_response("session_expired")
        except Exception:
            pass  # session tracker unavailable → rely on JWT expiry only

        # All checks passed — attach user email to request state for downstream use
        request.state.user_email = payload.get("sub")
        request.state.user_role  = role

        return await call_next(request)
