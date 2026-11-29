"""
"Sign in with a code" — Google / Microsoft sign-in that needs no return address
(the OAuth 2.0 device authorization grant, RFC 8628 — what smart TVs use).

Why: Google only sends a sign-in back to an https:// address on a real domain
(or localhost), never to a raw IP such as the test server's http://<IP>, and
Microsoft only allows http:// for localhost. With a code there's nothing to
send back to:

  1. start()  — Google / Microsoft give a short code (e.g. "HJK-PQR") and a page
                (google.com/device, microsoft.com/devicelogin); the login popup
                shows both.
  2. The user opens that page — on this computer or their phone — types the code
     and picks their account.
  3. poll()   — the backend asks every few seconds whether they've finished; once
                they have, it gets the account's email, and the user is logged
                in exactly like the normal Google / Microsoft sign-in (same role
                checks, same cookies — app/api/auth.py).

Settings (.env / ICRUISE_ENV):
  GOOGLE_DEVICE_CLIENT_ID / GOOGLE_DEVICE_CLIENT_SECRET
      An OAuth client of type "TVs and Limited Input devices" (Google Cloud
      Console → APIs & Services → Credentials). The normal "Web application"
      client can't be used for this.
  MS_CLIENT_ID / MS_TENANT_ID (the existing Microsoft app)
      with Azure → App registration → Authentication → "Allow public client
      flows" = Yes. MS_DEVICE_CLIENT_ID overrides the client id if a separate
      app is used.
"""
import logging
import os
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

PROVIDERS = ("google", "microsoft")
PROVIDER_NAMES = {"google": "Google", "microsoft": "Microsoft"}
_DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"
_TIMEOUT = 10.0


class DeviceLoginError(Exception):
    """The provider refused or couldn't be reached — the message is shown to the user."""


def _env(name: str) -> str:
    return (os.getenv(name) or "").strip()


def _google_client() -> tuple:
    return _env("GOOGLE_DEVICE_CLIENT_ID"), _env("GOOGLE_DEVICE_CLIENT_SECRET")


def _microsoft_client() -> tuple:
    return _env("MS_DEVICE_CLIENT_ID") or _env("MS_CLIENT_ID"), _env("MS_TENANT_ID") or "common"


def configured(provider: str) -> bool:
    if provider == "google":
        return all(_google_client())
    if provider == "microsoft":
        return bool(_microsoft_client()[0])
    return False


def missing_setting(provider: str) -> str:
    """What to add to .env when the provider isn't set up (shown in the error)."""
    return ("GOOGLE_DEVICE_CLIENT_ID and GOOGLE_DEVICE_CLIENT_SECRET" if provider == "google"
            else "MS_CLIENT_ID")


# Network calls in one place (the tests replace these)
def _post(url: str, data: dict) -> httpx.Response:
    return httpx.post(url, data=data, timeout=_TIMEOUT)


def _get(url: str, access_token: str) -> httpx.Response:
    return httpx.get(url, headers={"Authorization": f"Bearer {access_token}"}, timeout=_TIMEOUT)


def _json(resp) -> dict:
    try:
        data = resp.json()
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def start(provider: str) -> dict:
    """Ask the provider for a code. Returns {device_code, user_code,
    verification_url, expires_in, interval}; device_code stays on the server
    (the session) — the browser only ever sees the code the user types."""
    if provider == "google":
        client_id, _ = _google_client()
        url, data = "https://oauth2.googleapis.com/device/code", {"client_id": client_id, "scope": "openid email profile"}
    else:
        client_id, tenant = _microsoft_client()
        url = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/devicecode"
        data = {"client_id": client_id, "scope": "openid profile email User.Read"}
    try:
        resp = _post(url, data)
    except httpx.HTTPError as e:
        logger.warning("%s device code request failed: %s", provider, e)
        raise DeviceLoginError(f"Couldn't reach {PROVIDER_NAMES[provider]}. Please try again.")
    body = _json(resp)
    if resp.status_code != 200 or not body.get("device_code") or not body.get("user_code"):
        logger.error("%s device code request refused (%s): %s", provider, resp.status_code,
                     body.get("error_description") or body.get("error") or resp.text[:300])
        raise DeviceLoginError(f"{PROVIDER_NAMES[provider]} refused the sign-in request. "
                               "Check the code sign-in setup (see app/services/device_login_service.py).")
    return {
        "device_code": body["device_code"],
        "user_code": body["user_code"],
        # Google says verification_url, Microsoft (and the RFC) verification_uri
        "verification_url": body.get("verification_url") or body.get("verification_uri")
        or ("https://www.google.com/device" if provider == "google" else "https://microsoft.com/devicelogin"),
        "expires_in": int(body.get("expires_in") or 900),
        "interval": max(int(body.get("interval") or 5), 1),
    }


def poll(provider: str, device_code: str) -> tuple:
    """Has the user finished on the provider's page yet? Returns (status, user):
    status "ok" (user = {email, name}) | "pending" | "slow_down" | "denied" |
    "expired" | "error" (user = None)."""
    if provider == "google":
        client_id, client_secret = _google_client()
        url = "https://oauth2.googleapis.com/token"
        data = {"client_id": client_id, "client_secret": client_secret,
                "device_code": device_code, "grant_type": _DEVICE_GRANT}
    else:
        client_id, tenant = _microsoft_client()
        url = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"
        data = {"client_id": client_id, "device_code": device_code, "grant_type": _DEVICE_GRANT}
    try:
        resp = _post(url, data)
    except httpx.HTTPError as e:
        logger.warning("%s device token poll failed: %s", provider, e)
        return "pending", None          # a network blip — ask again next time
    body = _json(resp)
    if resp.status_code != 200:
        error = body.get("error") or ""
        if error == "authorization_pending":
            return "pending", None
        if error == "slow_down":
            return "slow_down", None
        if error in ("access_denied", "authorization_declined"):
            return "denied", None
        if error in ("expired_token", "code_expired", "bad_verification_code"):
            return "expired", None
        logger.error("%s device token refused (%s): %s", provider, resp.status_code,
                     body.get("error_description") or error or resp.text[:300])
        return "error", None
    access_token = body.get("access_token")
    if not access_token:
        return "error", None
    user = _user(provider, access_token)
    return ("ok", user) if user else ("error", None)


def _user(provider: str, access_token: str) -> Optional[dict]:
    """The signed-in account's email and name."""
    try:
        if provider == "google":
            resp = _get("https://openidconnect.googleapis.com/v1/userinfo", access_token)
            info = _json(resp)
            if resp.status_code != 200 or not info.get("email") or info.get("email_verified") is False:
                logger.error("Google userinfo failed (%s): %s", resp.status_code, resp.text[:300])
                return None
            return {"email": info["email"].strip(), "name": info.get("name") or ""}
        resp = _get("https://graph.microsoft.com/v1.0/me", access_token)
        info = _json(resp)
        email = (info.get("mail") or info.get("userPrincipalName") or "").strip()
        if resp.status_code != 200 or not email:
            logger.error("Microsoft Graph /me failed (%s): %s", resp.status_code, resp.text[:300])
            return None
        return {"email": email, "name": info.get("displayName") or ""}
    except httpx.HTTPError as e:
        logger.warning("%s profile request failed: %s", provider, e)
        return None
