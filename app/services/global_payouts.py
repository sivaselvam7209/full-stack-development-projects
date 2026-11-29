"""
Stripe Global Payouts — Auto Pay for partners whose bank is in a country
Stripe Connect can't reach from iCruise's (US) Stripe account: Egypt, the UAE,
Thailand, Vietnam … (docs.stripe.com/global-payouts).

Switched on with STRIPE_GLOBAL_PAYOUTS=true. Partners in the US, UK, EEA,
Canada and Switzerland stay on Connect (Stripe's cross-border payouts reach
them); every other country Global Payouts supports goes through here.

  register  the partner becomes a Stripe "recipient" (an Accounts v2 account
            with the recipient configuration) and their verified bank its
            payout method (OutboundSetupIntent)
  check     before paying: the payout method on Stripe is still that bank
  send      an OutboundPayment from iCruise's Treasury financial account

The money comes from the Treasury financial account: fund it from the Stripe
payments balance (Dashboard → Balances → Transfer, or a recurring transfer).
Keys: a sandbox (test) secret key works. In live mode Stripe refuses full
secret keys for these APIs — set STRIPE_GLOBAL_PAYOUTS_KEY to a restricted key
with the recipient / money-management permissions.

Settings (.env):
  STRIPE_GLOBAL_PAYOUTS              true to switch it on (default off)
  STRIPE_FINANCIAL_ACCOUNT_ID        fa_… to pay from (default: the first
                                     open "storage" financial account)
  STRIPE_GLOBAL_PAYOUTS_KEY          restricted key for live mode (default:
                                     STRIPE_SECRET_KEY)
  STRIPE_GLOBAL_PAYOUTS_API_VERSION  Stripe-Version for the v2 APIs
"""
import hashlib
import json
import logging
import os
import re
from datetime import datetime, timezone
from typing import Optional

from app.services import bank_codes

logger = logging.getLogger(__name__)

DEFAULT_API_VERSION = "2026-09-30.preview"

# Stripe Connect's cross-border payouts reach these from a US platform; they
# keep paying through Connect
CONNECT_COUNTRIES = bank_codes.CONNECT_CROSS_BORDER

# Recipient countries a US sender can pay with Global Payouts, and how —
# "local" (local bank network) or "wire" — the OutboundPayments capability
# to request (docs.stripe.com/global-payouts/recipient-requirements)
_WIRE = ("AL DZ AG AM BS BH BT BA BW BN CN EC EG SV ET GM GY HK JP JO KE KW MG MY MU MD MN MZ NA MK OM PK PA "
         "PH QA RW LC RS LK ZA TW TZ TH TR AE UZ VN")
_LOCAL = ("AU AT BE BJ BG CA CR CI HR CY CZ DK DO EE FI FR DE GR HU IS IN ID IE IL IT JM LV LI LT LU MT MX MC "
          "MA PE NL NZ NO PL PT RO SM SN SG SK SI ES SE CH TT TN GB US")
GLOBAL_PAYOUT_METHODS = {**{c: "wire" for c in _WIRE.split()}, **{c: "local" for c in _LOCAL.split()}}

# Test mode only: an address in each country's format, so a sandbox recipient
# is complete at once (a live recipient's real address is added in the
# Stripe Dashboard: Treasury → Payouts → Recipients)
_TEST_ADDRESS = {
    "EG": {"city": "Cairo", "postal_code": "11511"}, "AE": {"city": "Dubai"}, "TH": {"city": "Bangkok", "postal_code": "10110"},
    "VN": {"city": "Hanoi", "postal_code": "100000"}, "JO": {"city": "Amman", "postal_code": "11118"},
    "KW": {"city": "Kuwait City"}, "QA": {"city": "Doha"}, "OM": {"city": "Muscat"}, "BH": {"city": "Manama"},
    "TR": {"city": "Istanbul", "postal_code": "34000"}, "MA": {"city": "Casablanca", "postal_code": "20000"},
    "IN": {"city": "Mumbai", "state": "MH", "postal_code": "400001"}, "PH": {"city": "Manila", "postal_code": "1000"},
    "MY": {"city": "Kuala Lumpur", "postal_code": "50000"}, "ID": {"city": "Jakarta", "postal_code": "10110"},
}

# Requirement names Stripe reports → what the admin is told is missing
_REQUIREMENT_LABELS = {
    "address": "address", "given_name": "first name", "surname": "last name", "registered_name": "company name",
    "date_of_birth": "date of birth", "id_number": "ID number", "phone": "phone number", "email": "email",
}


class GlobalPayoutsError(Exception):
    pass


def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


def _key() -> str:
    return (os.getenv("STRIPE_GLOBAL_PAYOUTS_KEY") or os.getenv("STRIPE_SECRET_KEY") or "").strip()


def enabled() -> bool:
    return _flag("STRIPE_GLOBAL_PAYOUTS") and bool(_key())


def test_mode() -> bool:
    return _key().startswith(("sk_test_", "rk_test_"))


def api_version() -> str:
    return (os.getenv("STRIPE_GLOBAL_PAYOUTS_API_VERSION") or DEFAULT_API_VERSION).strip()


def client():
    """The Stripe client for the v2 money-management APIs (tests replace it)."""
    import stripe
    return stripe.StripeClient(_key(), max_network_retries=2)


def uses_global_payouts(account) -> bool:
    """Does Auto Pay reach this bank through Global Payouts?"""
    country = (getattr(account, "country", None) or "").upper()
    return enabled() and bool(country) and country not in CONNECT_COUNTRIES and country in GLOBAL_PAYOUT_METHODS


def _call(method: str, path: str, body: Optional[dict] = None, *, context: Optional[str] = None,
          idempotency_key: Optional[str] = None) -> dict:
    options = {"stripe_version": api_version()}
    if context:
        options["stripe_context"] = context
    if idempotency_key:
        options["idempotency_key"] = idempotency_key
    resp = client().raw_request(method, path, **options, **(body or {}))
    data = getattr(resp, "data", None)
    if data is None:
        body_text = getattr(resp, "body", None)
        data = json.loads(body_text) if body_text else {}
    return data


def message(error) -> str:
    """A Stripe error, said plainly for the admin."""
    text = getattr(error, "user_message", None) or str(error) or "Stripe error"
    if text.startswith("Request req_") and ": " in text:
        text = text.split(": ", 1)[1]
    lowered = text.lower()
    if "insufficient" in lowered and "fund" in lowered:
        return ("Not enough money in iCruise's Stripe financial account. Move funds from the payments balance "
                "(Stripe Dashboard → Balances → Transfer) and try again.")
    if "treasury" in lowered or "financial account" in lowered and "not" in lowered:
        return f"{text} (Stripe Dashboard → Treasury: switch it on and fund the financial account.)"
    return text


def financial_account_id() -> str:
    """The Treasury financial account Auto Pay sends from."""
    configured = (os.getenv("STRIPE_FINANCIAL_ACCOUNT_ID") or "").strip()
    if configured:
        return configured
    accounts = _call("get", "/v2/money_management/financial_accounts").get("data") or []
    usable = [a for a in accounts if (a.get("status") or "open") == "open"]
    storage = [a for a in usable if a.get("type") == "storage"]
    chosen = (storage or usable or [None])[0]
    if not chosen:
        raise GlobalPayoutsError("iCruise has no Stripe financial account yet (Stripe Dashboard → Treasury: switch it on "
                                 "and add funds).")
    return chosen["id"]


def _identity(user, partner, account) -> dict:
    country = (account.country or "").upper()
    company = (getattr(partner, "company_name", None) or "").strip()
    identity = {"country": country.lower(), "entity_type": "company" if company else "individual"}
    address = None
    if test_mode():
        address = {"line1": "1 Test Street", "country": country, **_TEST_ADDRESS.get(country, {"city": "Test City"})}
    if company:
        details = {"registered_name": company[:100]}
        if address:
            details["address"] = address
        identity["business_details"] = details
    else:
        first, _, last = (account.account_holder_name or getattr(user, "full_name", "") or "Partner").strip().partition(" ")
        person = {"given_name": (first or "Partner")[:100], "surname": (last or first or "Partner")[:100]}
        if address:
            person["address"] = address
        identity["individual"] = person
    return identity


def _bank_data(account) -> dict:
    from app.services import bank_codes

    country = (account.country or "").upper()
    data = {
        "country": country,
        "currency": (account.currency or "").lower(),
        "account_number": bank_codes.stripe_account_number(country, account.account_number, account.bank_code),
        "bank_account_type": "savings" if str(getattr(account, "account_type", "") or "").upper().endswith("SAVINGS")
        else "checking",
    }
    # as for Connect: Stripe's test mode only knows its own test bank identifiers
    routing = bank_codes.stripe_routing(country, account.bank_code, account.swift_bic, test_mode())
    if bank_codes.rules(country)["routing"] == "swift":
        data["swift_code"] = routing
    else:
        swift = bank_codes.normalize(account.swift_bic)
        if swift:
            data["swift_code"] = swift
        if routing:
            data["routing_number"] = routing
    return data


def _readiness(recipient_id: str, country: str) -> Optional[str]:
    """None when Stripe can pay the recipient; else what's still missing."""
    acct = _call("get", f"/v2/core/accounts/{recipient_id}",
                 {"include": ["configuration.recipient", "requirements"]})
    method = GLOBAL_PAYOUT_METHODS.get(country.upper(), "wire")
    capability = ((((acct.get("configuration") or {}).get("recipient") or {}).get("capabilities") or {})
                  .get("bank_accounts") or {}).get(method) or {}
    if capability.get("status") == "active":
        return None
    missing = []
    for entry in ((acct.get("requirements") or {}).get("entries") or []):
        if not (entry.get("impact") or {}).get("restricts_capabilities"):
            continue
        field = str(entry.get("description") or "").split(".")[-1]
        label = _REQUIREMENT_LABELS.get(field, field.replace("_", " "))
        if label and label not in missing:
            missing.append(label)
    if missing:
        return (f"Stripe still needs the partner's {', '.join(missing)} before it can pay them. Add it in the Stripe "
                "Dashboard (Treasury → Payouts → Recipients), then press Register on Stripe again.")
    return "Stripe is still checking the partner's details. Press Register on Stripe again in a few minutes."


def _payout_method_matches(recipient_id: str, method_id: str, account, quiet: bool = True) -> bool:
    """Is this payout method on Stripe the account's bank? quiet: a Stripe
    error counts as "no" (else it is raised)."""
    try:
        method = _call("get", f"/v2/money_management/payout_methods/{method_id}", context=recipient_id)
    except Exception:
        if quiet:
            return False
        raise
    bank = method.get("bank_account") or {}
    from app.services import bank_codes
    number = bank_codes.stripe_account_number(account.country, account.account_number, account.bank_code)
    return (str(bank.get("last4") or "") == number[-4:]
            and str(bank.get("country") or "").upper() == (account.country or "").upper())


def register(db, partner_user_id: int, account, signature: str) -> bool:
    """Make the partner a Global Payouts recipient with this (verified) bank as
    its payout method. Problems are kept on the account (stripe_error); the
    caller commits. True when Stripe can pay them now."""
    from app.models.partner import Partner

    partner = db.query(Partner).filter(Partner.user_id == partner_user_id).first()
    if not partner or not partner.user:
        account.stripe_error = "This partner has no partner profile to link to Stripe."
        return False
    country = (account.country or "").upper()
    user = partner.user
    try:
        recipient = partner.stripe_recipient_id
        if not recipient:
            body = {
                "contact_email": user.email,
                "display_name": (partner.company_name or account.account_holder_name or user.full_name or user.email)[:100],
                "identity": _identity(user, partner, account),
                "configuration": {"recipient": {"capabilities": {"bank_accounts": {
                    GLOBAL_PAYOUT_METHODS[country]: {"requested": True}}}}},
                "include": ["identity", "configuration.recipient", "requirements"],
                "metadata": {"icruise_partner_user_id": str(user.id)},
            }
            # the same request again (e.g. after a failed save) returns the
            # same recipient instead of creating a second one
            digest = hashlib.sha256(json.dumps(body, sort_keys=True).encode("utf-8")).hexdigest()[:16]
            created = _call("post", "/v2/core/accounts", body, idempotency_key=f"icruise-recipient-{user.id}-{digest}")
            recipient = created["id"]
            partner.stripe_recipient_id = recipient
            db.flush()

        method_id = account.stripe_bank_account_id
        if not (method_id and _payout_method_matches(recipient, method_id, account)):
            setup = _call("post", "/v2/money_management/outbound_setup_intents", {
                "payout_method_data": {"type": "bank_account", "bank_account": _bank_data(account)},
            }, context=recipient)
            method_id = (setup.get("payout_method") or {}).get("id")
            if not method_id:
                raise GlobalPayoutsError("Stripe didn't return a payout method for this bank account.")
        account.stripe_bank_account_id = method_id
        problem = _readiness(recipient, country)
    except Exception as e:  # a Stripe error, or a network failure
        account.stripe_error = message(e)
        logger.warning("Global Payouts registration failed for partner %s: %s", partner_user_id, account.stripe_error)
        return False

    if problem:
        account.stripe_error = problem
        account.stripe_synced_signature = None
        return False
    account.stripe_synced_signature = signature
    account.stripe_synced_at = datetime.now(timezone.utc)
    account.stripe_error = None
    return True


def check(db, partner_user_id: int, account) -> Optional[str]:
    """Before paying: None when the payout method on Stripe is still this bank
    and Stripe can pay the recipient; else why not. Stripe errors are raised."""
    from app.models.partner import Partner

    partner = db.query(Partner).filter(Partner.user_id == partner_user_id).first()
    if not partner or not partner.stripe_recipient_id or not account.stripe_bank_account_id:
        return "The partner isn't set up on Stripe Global Payouts yet."
    if not _payout_method_matches(partner.stripe_recipient_id, account.stripe_bank_account_id, account, quiet=False):
        return "Bank details don't match Stripe: the partner's bank there isn't the verified one. Verify the bank again."
    return _readiness(partner.stripe_recipient_id, account.country or "")


def send(partner, account, amount: float, description: str, reference: str) -> dict:
    """Pay the partner's share (USD) from the financial account to their bank."""
    payment = _call("post", "/v2/money_management/outbound_payments", {
        "from": {"financial_account": financial_account_id(), "currency": "usd"},
        "to": {"recipient": partner.stripe_recipient_id, "payout_method": account.stripe_bank_account_id},
        "amount": {"value": int(round(amount * 100)), "currency": "usd"},
        "description": re.sub(r"\s+", " ", description)[:100],
    }, idempotency_key=reference)
    status = payment.get("status")
    if status in {"failed", "canceled", "returned"}:
        raise GlobalPayoutsError(f"Stripe didn't send the payout (status: {status}).")
    return payment


def cancel(payment_id: str) -> None:
    """Undo a payout that was sent twice by mistake (while it can be cancelled)."""
    _call("post", f"/v2/money_management/outbound_payments/{payment_id}/cancel")
