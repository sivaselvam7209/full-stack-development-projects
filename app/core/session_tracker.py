import threading
import hashlib
from datetime import datetime, timedelta

_session_activity: dict = {}
_session_lock = threading.Lock()
# A signed-in admin, partner or traveler is logged out after 3 minutes with no
# keyboard / mouse / touch activity. The browser enforces the 3 minutes (it is
# the only side that sees key presses); the server expires a session it hasn't
# heard from in that long, so a closed tab can't be reopened later still
# signed in. Single source of truth — main.py and auth_service import this.
INACTIVITY_TIMEOUT_SECONDS = 180


def _token_key(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()[:24]


def register_session(token: str):
    key = _token_key(token)
    with _session_lock:
        _session_activity[key] = datetime.utcnow()


def clear_session(token: str):
    key = _token_key(token)
    with _session_lock:
        _session_activity.pop(key, None)


def check_and_update_activity(token: str) -> bool:
    """Return True if session is still active and RESET the inactivity timer."""
    key = _token_key(token)
    now = datetime.utcnow()
    with _session_lock:
        last = _session_activity.get(key)
        if last is None:
            # No record (e.g. after server restart) — register and allow
            _session_activity[key] = now
            return True
        if (now - last).total_seconds() > INACTIVITY_TIMEOUT_SECONDS:
            _session_activity.pop(key, None)
            return False
        _session_activity[key] = now  # reset timer on activity
        return True


def check_session_active(token: str) -> bool:
    """Return True if session is still active WITHOUT resetting the inactivity timer.
    Used by the heartbeat endpoint so polling itself never keeps a dead session alive.
    If no record exists (server restart), re-registers and allows — the JWT cookie
    already provides the hard expiry deadline."""
    key = _token_key(token)
    now = datetime.utcnow()
    with _session_lock:
        last = _session_activity.get(key)
        if last is None:
            # No record after server restart — re-register and allow
            _session_activity[key] = now
            return True
        return (now - last).total_seconds() <= INACTIVITY_TIMEOUT_SECONDS
