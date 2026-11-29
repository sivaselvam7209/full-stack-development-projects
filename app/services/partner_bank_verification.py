"""
Partner bank details: verified once, checked before every payout.

1. First entry — when a partner saves a bank account, iCruise keeps a
   fingerprint of its details (one hash per field) and registers the primary
   account on the partner's Stripe connected account (Stripe Connect).
2. Changes — if the partner later edits those details, the fingerprint no
   longer matches and nothing is sent to Stripe, so Stripe still holds the
   verified bank. A bank account added after the first one starts unverified
   too. Every payout (Auto Pay or Manual Pay) is cancelled until an admin
   confirms the change with the partner and verifies it, which also updates
   Stripe. A hijacked partner login can't redirect money this way.
3. Before paying — the current details must match the fingerprint, and the
   bank account on Stripe must match them too (Auto Pay can't run without it).
"""
import hashlib
import json
import logging
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.services import bank_codes, global_payouts

logger = logging.getLogger(__name__)

FIELDS = ("account_holder_name", "bank_name", "account_number", "swift_bic", "country", "currency", "bank_code")
FIELD_LABELS = {
    "account_holder_name": "account holder name",
    "bank_name": "bank name",
    "account_number": "account number",
    "swift_bic": "SWIFT/BIC",
    "country": "country",
    "currency": "currency",
    "bank_code": "bank code",
}


def _norm(field: str, value) -> str:
    text = str(value or "").strip()
    if field in ("account_holder_name", "bank_name"):
        return " ".join(text.split()).casefold()
    return bank_codes.normalize(text)


def _hash(field: str, value) -> str:
    return hashlib.sha256(f"{field}:{_norm(field, value)}".encode("utf-8")).hexdigest()


_BLANK = {field: _hash(field, "") for field in FIELDS}


def _now():
    return datetime.now(timezone.utc)


def snapshot(account) -> str:
    return json.dumps({field: _hash(field, getattr(account, field, None)) for field in FIELDS}, sort_keys=True)


def signature(account) -> str:
    return hashlib.sha256(snapshot(account).encode("utf-8")).hexdigest()


def synced_signature(account) -> str:
    """What stripe_synced_signature holds when Stripe has this account's
    current details on the route Auto Pay uses now (Connect, or Global
    Payouts) — switching routes makes it register again."""
    if global_payouts.uses_global_payouts(account):
        return hashlib.sha256(f"global_payouts:{snapshot(account)}".encode("utf-8")).hexdigest()
    return signature(account)


def mark_verified(account) -> None:
    account.verified_snapshot = snapshot(account)
    account.verified_at = _now()
    account.details_changed_at = None


def mark_new(account) -> None:
    """A bank account added after the partner already had one: it can't be
    paid until an admin verifies it."""
    account.verified_snapshot = snapshot(account)
    account.verified_at = None
    account.details_changed_at = _now()


def is_new(account) -> bool:
    return bool(account.verified_snapshot) and account.verified_at is None


def needs_verification(account) -> bool:
    return is_new(account) or bool(changed_fields(account))


def changed_fields(account) -> list:
    """Verified fields whose value differs now. A field that was blank when
    the details were verified (e.g. a bank code added later) may be filled in."""
    if not account.verified_snapshot:
        return []
    try:
        saved = json.loads(account.verified_snapshot)
    except (TypeError, ValueError):
        return list(FIELDS)
    return [
        field for field in FIELDS
        if saved.get(field) not in (None, _BLANK[field]) and saved[field] != _hash(field, getattr(account, field, None))
    ]


def after_partner_edit(account) -> None:
    """A partner edited this account: keep the verified fingerprint (so a real
    change blocks payouts) but take in fields that were only filled in."""
    if changed_fields(account):
        account.details_changed_at = _now()
    else:
        account.verified_snapshot = snapshot(account)
        account.details_changed_at = None


def code_label(account) -> str:
    return bank_codes.code_label(account.country)


def provider_for(account) -> Optional[str]:
    """How Auto Pay reaches this account: "stripe", or None (Manual Pay only)."""
    if not account:
        return None
    if global_payouts.uses_global_payouts(account):
        return "stripe"
    return "stripe" if account.country and bank_codes.rules(account.country)["stripe_listed"] else None


def status_out(account) -> dict:
    """Verification state for the admin and partner screens."""
    changed = changed_fields(account)
    new = is_new(account)
    linked = bool(account.stripe_bank_account_id) and account.stripe_synced_signature == synced_signature(account)
    if changed or new:
        stripe_state = "mismatch"
    elif linked:
        stripe_state = "linked"
    else:
        stripe_state = "not_linked"
    return {
        "state": "new" if new else "changed" if changed else "verified",
        "changed_fields": [FIELD_LABELS[f] for f in changed],
        "changed_at": account.details_changed_at.isoformat() if account.details_changed_at else None,
        "verified_at": account.verified_at.isoformat() if account.verified_at else None,
        "stripe": {
            "state": stripe_state,
            "synced_at": account.stripe_synced_at.isoformat() if account.stripe_synced_at else None,
            "error": None if linked else account.stripe_error,
            "route": "global_payouts" if global_payouts.uses_global_payouts(account) else "connect",
        },
    }


def backfill(db: Session) -> int:
    """Accounts saved before verification existed: their current details are
    the first-entered ones."""
    from app.models.partner_account import PartnerAccount

    count = 0
    for account in db.query(PartnerAccount).filter(PartnerAccount.verified_snapshot.is_(None)):
        if not account.country:
            account.country = bank_codes.country_from_swift(account.swift_bic)
        mark_verified(account)
        account.verified_at = account.created_at or account.verified_at
        count += 1
    count += _drop_retired_fields(db)
    if count:
        db.commit()
    return count


# Payout method and PayPal email were fingerprinted while PayPal payouts
# existed (since removed): fingerprints made then are re-made without them, so
# verified details and the Stripe link still match.
_RETIRED = ("payout_method", "paypal_email")


def _retired_signature(account) -> str:
    snap = {field: _hash(field, getattr(account, field, None)) for field in FIELDS}
    for field in _RETIRED:
        text = " ".join(str(getattr(account, field, None) or "").split()).casefold()
        snap[field] = hashlib.sha256(f"{field}:{text}".encode("utf-8")).hexdigest()
    return hashlib.sha256(json.dumps(snap, sort_keys=True).encode("utf-8")).hexdigest()


def _drop_retired_fields(db: Session) -> int:
    from app.models.partner_account import PartnerAccount

    count = 0
    for account in db.query(PartnerAccount).filter(PartnerAccount.verified_snapshot.isnot(None)):
        try:
            saved = json.loads(account.verified_snapshot)
        except (TypeError, ValueError):
            continue
        if not any(field in saved for field in _RETIRED):
            continue
        if account.stripe_synced_signature and account.stripe_synced_signature == _retired_signature(account):
            account.stripe_synced_signature = signature(account)
        for field in _RETIRED:
            saved.pop(field, None)
        account.verified_snapshot = json.dumps(saved, sort_keys=True)
        count += 1
    return count


# ── Stripe Connect ────────────────────────────────────────────────────────

def stripe_client():
    """The stripe module, or None when payouts through Stripe are off."""
    key = (os.getenv("STRIPE_SECRET_KEY") or "").strip()
    if not key or os.getenv("STRIPE_CONNECT_PAYOUTS", "true").strip().lower() in {"false", "0", "no", "off"}:
        return None
    import stripe
    stripe.api_key = key
    stripe.max_network_retries = 2   # safe: stripe-python sends an idempotency key with each retry
    return stripe


def stripe_test_mode() -> bool:
    return (os.getenv("STRIPE_SECRET_KEY") or "").strip().startswith(("sk_test_", "rk_test_"))


def stripe_message(error) -> str:
    text = getattr(error, "user_message", None) or str(error) or "Stripe error"
    if "signed up for Connect" in text:
        return ("Stripe Connect isn't switched on for iCruise's Stripe account yet "
                "(Stripe Dashboard → Connect → Get started).")
    if "platform-profile" in text or "managing losses" in text:
        return ("Finish Stripe's platform profile once: Stripe Dashboard → Settings → Connect → "
                "Platform profile (iCruise is responsible for losses / collects requirements).")
    # Stripe's cross-border payouts don't reach this country from the
    # platform's (e.g. a US platform can't pay banks in Egypt)
    blocked = re.search(r"not supported for platforms in ([A-Z]{2}) creating accounts in ([A-Z]{2})", text)
    if blocked:
        platform, country = blocked.groups()
        return (f"Stripe can't pay banks in {country} from iCruise's Stripe account ({platform}): its cross-border "
                f"payouts don't cover {country}. Pay this partner by bank transfer and record it with Manual Pay, "
                "or use the partner's bank account in a country Stripe can pay.")
    if "Accounts v1" in text or "feat_accounts_v1_support" in text:
        # Newer Stripe accounts block creating connected accounts the classic
        # (v1) way until this is switched on
        return ("Switch on \"Accounts v1 support\" once for iCruise's Stripe account (in the same mode as the "
                "server's key — test or live): Stripe Dashboard → Settings → Developers → API policies → "
                "Accounts v1 support (dashboard.stripe.com/settings/developers/api-policies/feat_accounts_v1_support). "
                "Then press Register on Stripe again.")
    # "Request req_…: message" → "message"
    return text.split(": ", 1)[1] if text.startswith("Request req_") and ": " in text else text


def _stripe_account_number(account) -> str:
    return bank_codes.stripe_account_number(account.country, account.account_number, account.bank_code)


def _stripe_routing(account) -> Optional[str]:
    return bank_codes.stripe_routing(account.country, account.bank_code, account.swift_bic, stripe_test_mode())


def _bank_params(account) -> dict:
    params = {
        "object": "bank_account",
        "country": account.country,
        "currency": (account.currency or "").lower(),
        "account_holder_name": account.account_holder_name,
        "account_number": _stripe_account_number(account),
    }
    routing = _stripe_routing(account)
    if routing:
        params["routing_number"] = routing
    return params


# Test mode only: an identity in each country's format (Stripe checks the
# format of ID numbers, postcodes …). 000000000 is Stripe's documented test ID;
# India's is a PAN, so a PAN-shaped value. Anything Stripe still refuses is
# dropped and the account created without it (_create_account).
_TEST_IDENTITY = {
    "US": {"id_number": "000000000", "address": {"city": "San Francisco", "state": "CA", "postal_code": "94103"}},
    "IN": {"id_number": "ABCPE1234F", "address": {"city": "Mumbai", "state": "MH", "postal_code": "400001"}},
    "GB": {"address": {"city": "London", "postal_code": "WC2N 5DU"}},
    "AE": {"address": {"city": "Dubai"}},
    "SA": {"address": {"city": "Riyadh", "postal_code": "12211"}},
    "EG": {"address": {"city": "Cairo", "postal_code": "11511"}},
    "TH": {"address": {"city": "Bangkok", "postal_code": "10110"}},
    "CA": {"id_number": "000000000", "address": {"city": "Toronto", "state": "ON", "postal_code": "M5V 3L9"}},
    "CH": {"address": {"city": "Zurich", "postal_code": "8001"}},
    "AT": {"address": {"city": "Vienna", "postal_code": "1010"}},
    "BE": {"address": {"city": "Brussels", "postal_code": "1000"}},
    "BG": {"address": {"city": "Sofia", "postal_code": "1000"}},
    "HR": {"address": {"city": "Zagreb", "postal_code": "10000"}},
    "CY": {"address": {"city": "Nicosia", "postal_code": "1010"}},
    "CZ": {"address": {"city": "Prague", "postal_code": "110 00"}},
    "DK": {"address": {"city": "Copenhagen", "postal_code": "1050"}},
    "EE": {"address": {"city": "Tallinn", "postal_code": "10111"}},
    "FI": {"address": {"city": "Helsinki", "postal_code": "00100"}},
    "FR": {"address": {"city": "Paris", "postal_code": "75001"}},
    "DE": {"address": {"city": "Berlin", "postal_code": "10115"}},
    "GR": {"address": {"city": "Athens", "postal_code": "105 57"}},
    "HU": {"address": {"city": "Budapest", "postal_code": "1051"}},
    "IS": {"address": {"city": "Reykjavik", "postal_code": "101"}},
    "IE": {"address": {"city": "Dublin", "postal_code": "D02 X285"}},
    "IT": {"address": {"city": "Rome", "postal_code": "00184"}},
    "LV": {"address": {"city": "Riga", "postal_code": "LV-1050"}},
    "LI": {"address": {"city": "Vaduz", "postal_code": "9490"}},
    "LT": {"address": {"city": "Vilnius", "postal_code": "LT-01103"}},
    "LU": {"address": {"city": "Luxembourg", "postal_code": "1724"}},
    "MT": {"address": {"city": "Valletta", "postal_code": "VLT 1117"}},
    "NL": {"address": {"city": "Amsterdam", "postal_code": "1012 AB"}},
    "NO": {"address": {"city": "Oslo", "postal_code": "0150"}},
    "PL": {"address": {"city": "Warsaw", "postal_code": "00-001"}},
    "PT": {"address": {"city": "Lisbon", "postal_code": "1100-148"}},
    "RO": {"address": {"city": "Bucharest", "postal_code": "010011"}},
    "SK": {"address": {"city": "Bratislava", "postal_code": "811 01"}},
    "SI": {"address": {"city": "Ljubljana", "postal_code": "1000"}},
    "ES": {"address": {"city": "Madrid", "postal_code": "28013"}},
    "SE": {"address": {"city": "Stockholm", "postal_code": "111 52"}},
}
_TEST_IDENTITY_DEFAULT = {"id_number": "000000000", "address": {"city": "Test City"}}

# Test mode only: Stripe's documented test values for details an account may
# still need before it switches on payouts (docs.stripe.com/connect/testing)
_TEST_PHONE = "0000000000"
_TEST_URL = "https://accessible.stripe.com"
_TEST_DOCUMENT = "file_identity_document_success"

# Stripe's requirement names → what the admin is told is missing
_REQUIREMENT_LABELS = {
    "individual.phone": "phone number", "individual.email": "email", "individual.id_number": "ID number",
    "individual.first_name": "first name", "individual.last_name": "last name",
    "individual.address.line1": "address", "individual.address.city": "city",
    "individual.address.postal_code": "postcode", "individual.address.state": "state",
    "individual.dob.day": "date of birth", "individual.dob.month": "date of birth", "individual.dob.year": "date of birth",
    "individual.verification.document": "ID document", "individual.verification.additional_document": "proof of address",
    "business_profile.url": "business website", "business_profile.mcc": "business category",
    "business_profile.product_description": "business description", "external_account": "bank account",
    "tos_acceptance.date": "terms acceptance", "tos_acceptance.ip": "terms acceptance",
}


def _sget(obj, key: str, default=None):
    """A field of a Stripe object, or of a dict. stripe-python 13+ objects
    aren't dicts: obj.get(...) raises AttributeError('get')."""
    if obj is None:
        return default
    value = obj.get(key) if isinstance(obj, dict) else getattr(obj, key, None)
    return default if value is None else value


def _service_agreement(country) -> str:
    """Stripe's cross-border payouts reach accounts in its region (US, UK, EEA,
    Canada, Switzerland) only under the full service agreement; elsewhere only
    the recipient one is offered."""
    return "full" if (country or "").upper() in bank_codes.CONNECT_CROSS_BORDER else "recipient"


def _account_fits(stripe, account_id: str, account) -> bool:
    """Can the partner's existing connected account take this bank? A bank goes
    only on an account in its own country, and the account needs the service
    agreement Stripe's payouts use there (it can't be changed afterwards)."""
    existing = stripe.Account.retrieve(account_id)
    agreement = _sget(_sget(existing, "tos_acceptance"), "service_agreement", "full")   # Stripe's default
    return (str(_sget(existing, "country", "")).upper() == (account.country or "").upper()
            and agreement == _service_agreement(account.country))


def _account_params(user, partner, account, bank: dict) -> dict:
    country = account.country
    agreement = _service_agreement(country)
    params = {
        "type": "custom",
        "country": country,
        "email": user.email,
        "capabilities": {"transfers": {"requested": True}},
        "business_profile": {
            "mcc": "4411",  # cruise lines
            "name": (partner.company_name if partner else None) or user.full_name or user.email,
            "product_description": "Cruise operator paid by iCruise for its confirmed bookings",
        },
        "external_account": bank,
        "metadata": {"icruise_partner_user_id": str(user.id)},
    }
    if stripe_test_mode():
        # Test mode only: Stripe's documented test identity, so the account is
        # verified at once. A live account verifies the partner's real identity
        # through Stripe instead.
        first, _, last = (account.account_holder_name or user.full_name or "Partner").partition(" ")
        identity = _TEST_IDENTITY.get(country, _TEST_IDENTITY_DEFAULT)
        individual = {
            "first_name": first[:100] or "Partner",
            "last_name": (last or first)[:100] or "Partner",
            "email": user.email,
            "dob": {"day": 1, "month": 1, "year": 1901},
            "address": {"line1": "address_full_match", "country": country, **identity["address"]},
        }
        if identity.get("id_number"):
            individual["id_number"] = identity["id_number"]
        params.update(
            business_type="individual",
            tos_acceptance={"service_agreement": agreement, "date": int(time.time()), "ip": "127.0.0.1"},
            individual=individual,
        )
    else:
        params["tos_acceptance"] = {"service_agreement": agreement}
    return params


# Test identity fields that may be left out when Stripe refuses their format
_DROPPABLE = {"id_number", "phone", "address][postal_code", "address][state", "address][city"}


def _create_account(stripe, params: dict):
    """Create the connected account. In test mode, a test identity field Stripe
    refuses for this country (error param "individual[...]") is dropped and
    the account created again without it. A full-agreement account Stripe
    won't give transfers alone also asks for card payments."""
    for _ in range(len(_DROPPABLE) + 2):
        try:
            return stripe.Account.create(**params)
        except Exception as e:
            text = str(e)
            capabilities = params.get("capabilities") or {}
            full = (params.get("tos_acceptance") or {}).get("service_agreement") == "full"
            if full and "card_payments" in text and "card_payments" not in capabilities:
                # e.g. "needs approval for accounts to have requested the
                # transfers capability without the card_payments capability"
                params["capabilities"] = {**capabilities, "card_payments": {"requested": True}}
                logger.info("Stripe wants card_payments with transfers for %s — asking for both", params.get("country"))
                continue
            param = str(getattr(e, "param", "") or "")
            key = param[len("individual["):-1] if param.startswith("individual[") and param.endswith("]") else ""
            individual = params.get("individual") or {}
            if not stripe_test_mode() or key not in _DROPPABLE:
                raise
            if key.startswith("address]["):
                removed = individual.get("address", {}).pop(key[len("address]["):], None)
            else:
                removed = individual.pop(key, None)
            if removed is None:
                raise
            logger.info("Stripe refused test %s for %s — creating the account without it", key, params.get("country"))
    return stripe.Account.create(**params)


def _first_external_id(stripe, account_obj) -> Optional[str]:
    data = ((account_obj.to_dict().get("external_accounts") or {}).get("data")) or []
    if data:
        return data[0].get("id")
    listed = stripe.Account.list_external_accounts(account_obj.id, object="bank_account", limit=1)
    return listed.data[0].id if listed.data else None


def _primary(db: Session, partner_user_id: int):
    from app.repositories.partner_account_repository import PartnerAccountRepository
    return PartnerAccountRepository(db).get_primary(partner_user_id)


def _partner(db: Session, partner_user_id: int):
    from app.models.partner import Partner
    return db.query(Partner).filter(Partner.user_id == partner_user_id).first()


def push_to_stripe(db: Session, partner_user_id: int, account) -> bool:
    """Register this account as the partner's bank on Stripe (creating their
    connected account the first time). Stripe then holds only this bank.
    Problems are kept on the account (stripe_error); the caller commits."""
    if not account.country:
        account.stripe_error = "The bank's country couldn't be read from the SWIFT/BIC."
        return False
    via_global_payouts = global_payouts.uses_global_payouts(account)
    if not via_global_payouts and not bank_codes.rules(account.country)["stripe_listed"]:
        account.stripe_error = (f"Stripe can't send payouts to banks in {account.country}. Pay this partner by "
                                "international bank transfer (SWIFT) and record it with Manual Pay.")
        return False
    problem = bank_codes.account_error(account.country, account.account_number) \
        if bank_codes.rules(account.country)["account"] == "local" or not account.bank_code else None
    problem = problem or bank_codes.code_error(account.country, account.bank_code)
    if problem:
        account.stripe_error = f"{problem} The partner needs to correct it before Stripe can pay this account."
        return False
    if via_global_payouts:   # Connect can't reach this country from iCruise's Stripe account
        return global_payouts.register(db, partner_user_id, account, synced_signature(account))
    stripe = stripe_client()
    if stripe is None:
        account.stripe_error = "Stripe payouts are not configured on the server."
        return False
    partner = _partner(db, partner_user_id)
    if not partner or not partner.user:
        account.stripe_error = "This partner has no partner profile to link to Stripe."
        return False

    bank = _bank_params(account)
    sig = synced_signature(account)
    try:
        current = partner.stripe_account_id
        if current and not _account_fits(stripe, current, account):
            # e.g. the partner moved from a US bank to a Swiss one: the bank
            # gets a new connected account (the old one stays on Stripe, unused)
            logger.info("Partner %s's Stripe account %s can't take a %s bank — creating a new account",
                        partner_user_id, current, account.country)
            current = None
        if current:
            ext = stripe.Account.create_external_account(
                current, external_account={**bank, "default_for_currency": True})
            ext_id = ext.id
        else:
            # No fixed idempotency key: the request carries the time it's made
            # (ToS acceptance), so a reused key made every retry fail with
            # "Keys for idempotent requests can only be used with the same
            # parameters". Network retries get their own key from stripe-python.
            created = _create_account(stripe, _account_params(partner.user, partner, account, bank))
            partner.stripe_account_id = created.id
            ext_id = _first_external_id(stripe, created)
            if stripe_test_mode():
                try:   # so payouts are switched on by the time Auto Pay runs
                    transfers_problem(stripe, created.id, partner.user, account)
                except Exception:
                    logger.info("Couldn't complete test details for %s yet", created.id)
    except Exception as e:  # stripe.error.StripeError, or a network failure
        account.stripe_error = stripe_message(e)
        logger.warning("Stripe bank registration failed for partner %s: %s", partner_user_id, account.stripe_error)
        return False

    # Stripe keeps only the verified bank: drop any registered before it
    from app.models.partner_account import PartnerAccount
    for other in db.query(PartnerAccount).filter(PartnerAccount.partner_id == partner_user_id):
        old_id = other.stripe_bank_account_id
        if not old_id or old_id == ext_id:
            continue
        try:
            stripe.Account.delete_external_account(partner.stripe_account_id, old_id)
        except Exception:
            logger.info("Old Stripe bank %s already gone", old_id)
        other.stripe_bank_account_id = None
        other.stripe_synced_signature = None
    account.stripe_bank_account_id = ext_id
    account.stripe_synced_signature = sig
    account.stripe_synced_at = _now()
    account.stripe_error = None
    return True


def sync_primary(db: Session, partner_user_id: int) -> None:
    """After a partner saves bank details: register the primary account on
    Stripe unless it already is — only while its details are the verified
    ones. Best-effort; commits."""
    try:
        account = _primary(db, partner_user_id)
        if not account or needs_verification(account):
            return
        if account.stripe_bank_account_id and account.stripe_synced_signature == synced_signature(account):
            return
        push_to_stripe(db, partner_user_id, account)
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Stripe sync failed for partner %s", partner_user_id)


def verify_current(db: Session, partner_user_id: int) -> dict:
    """Admin confirmed the partner's current bank details: they become the
    verified ones and replace the bank on Stripe. Commits."""
    from fastapi import HTTPException

    account = _primary(db, partner_user_id)
    if not account:
        raise HTTPException(status_code=404, detail="This partner has not added a bank account yet.")
    if not account.country:
        account.country = bank_codes.country_from_swift(account.swift_bic)
    mark_verified(account)
    push_to_stripe(db, partner_user_id, account)
    db.commit()
    db.refresh(account)
    return status_out(account)


@dataclass
class BankCheck:
    ok: bool
    reason: str = ""
    account: object = None


def check_before_payment(db: Session, partner_user_id: int, require_stripe: bool) -> BankCheck:
    """May this partner be paid now? The current details must be the verified
    ones and match the bank on Stripe. require_stripe: Auto Pay, which can't
    pay without it. The caller commits (a first Stripe registration may happen)."""
    account = _primary(db, partner_user_id)
    if not account:
        return BankCheck(False, "This partner has not added a bank account yet.")

    if is_new(account):
        when = f" on {account.details_changed_at:%d %b %Y}" if account.details_changed_at else ""
        return BankCheck(False, (
            f"Bank details don't match: the partner switched payouts to a bank account added{when} that hasn't "
            "been verified with Stripe. Confirm it with the partner, then verify it."
        ), account)

    changed = changed_fields(account)
    if changed:
        when = f" on {account.details_changed_at:%d %b %Y}" if account.details_changed_at else ""
        return BankCheck(False, (
            f"Bank details don't match: the partner changed the {', '.join(FIELD_LABELS[f] for f in changed)}{when} "
            "after they were verified with Stripe. Confirm the new details with the partner, then verify them."
        ), account)

    stripe = stripe_client()
    via_global_payouts = global_payouts.uses_global_payouts(account)
    linked_now = bool(account.stripe_bank_account_id) and account.stripe_synced_signature == synced_signature(account)
    if not linked_now and (stripe is not None or via_global_payouts):
        linked_now = push_to_stripe(db, partner_user_id, account)   # verified details, not on Stripe yet

    if not linked_now:
        if require_stripe:
            return BankCheck(False, f"Auto Pay needs the partner's bank on Stripe: {account.stripe_error or 'not registered yet'}", account)
        return BankCheck(True, account=account)   # Manual Pay: the verified details are enough

    if via_global_payouts:
        try:
            problem = global_payouts.check(db, partner_user_id, account)
        except Exception as e:
            if type(e).__name__ in {"APIConnectionError", "Timeout"} and not require_stripe:
                logger.warning("Stripe unreachable — Manual Pay relies on the verified details: %s", e)
                return BankCheck(True, account=account)
            return BankCheck(False, f"Couldn't confirm the bank account on Stripe: {global_payouts.message(e)}", account)
        # Manual Pay only needs the bank on Stripe to be the verified one
        if problem and (require_stripe or problem.startswith("Bank details")):
            return BankCheck(False, f"{problem} The payment was not sent.", account)
        return BankCheck(True, account=account)

    partner = _partner(db, partner_user_id)
    if stripe is None or not partner or not partner.stripe_account_id:
        if require_stripe:
            return BankCheck(False, "Stripe payouts are not configured on the server.", account)
        return BankCheck(True, account=account)
    try:
        ext = stripe.Account.retrieve_external_account(partner.stripe_account_id, account.stripe_bank_account_id)
    except Exception as e:
        api_down = type(e).__name__ in {"APIConnectionError", "Timeout"}
        if api_down and not require_stripe:
            logger.warning("Stripe unreachable — Manual Pay relies on the verified details: %s", e)
            return BankCheck(True, account=account)
        return BankCheck(False, f"Couldn't confirm the bank account on Stripe: {stripe_message(e)}", account)

    differs = []
    if str(getattr(ext, "last4", "") or "") != _stripe_account_number(account)[-4:]:
        differs.append("account number")
    if str(getattr(ext, "country", "") or "").upper() != (account.country or "").upper():
        differs.append("country")
    if str(getattr(ext, "currency", "") or "").upper() != (account.currency or "").upper():
        differs.append("currency")
    routing_on_stripe = bank_codes.normalize(getattr(ext, "routing_number", ""))
    if bank_codes.rules(account.country)["routing"] == "code" and routing_on_stripe and \
            routing_on_stripe != bank_codes.normalize(_stripe_routing(account)):
        differs.append(code_label(account))
    if differs:
        return BankCheck(False, (
            f"Bank details don't match Stripe ({', '.join(differs)} differ). The payment was not sent."
        ), account)
    if require_stripe:   # Auto Pay: Stripe must have switched on payouts to the account
        try:
            problem = transfers_problem(stripe, partner.stripe_account_id, partner.user, account)
        except Exception as e:
            return BankCheck(False, f"Couldn't check the partner's Stripe account: {stripe_message(e)}", account)
        if problem:
            return BankCheck(False, f"{problem} The payment was not sent.", account)
    return BankCheck(True, account=account)


def _due(acct) -> list:
    requirements = _sget(acct, "requirements")
    return list(dict.fromkeys(list(_sget(requirements, "past_due", [])) + list(_sget(requirements, "currently_due", []))))


def _test_completion(due: list, user, account) -> dict:
    """Test mode: Stripe's test values for the details still due."""
    country = (account.country or "").upper()
    identity = _TEST_IDENTITY.get(country, _TEST_IDENTITY_DEFAULT)
    first, _, last = (account.account_holder_name or (user.full_name if user else "") or "Partner").partition(" ")
    individual, profile, update = {}, {}, {}
    for field in due:
        if field.startswith("individual.address"):
            individual["address"] = {"line1": "address_full_match", "country": country, **identity["address"]}
        elif field == "individual.phone":
            individual["phone"] = _TEST_PHONE
        elif field.startswith("individual.dob"):
            individual["dob"] = {"day": 1, "month": 1, "year": 1901}
        elif field == "individual.id_number":
            individual["id_number"] = identity.get("id_number", "000000000")
        elif field == "individual.email" and user:
            individual["email"] = user.email
        elif field == "individual.first_name":
            individual["first_name"] = first[:100] or "Partner"
        elif field == "individual.last_name":
            individual["last_name"] = (last or first)[:100] or "Partner"
        elif field in ("individual.verification.document", "individual.verification.additional_document"):
            key = field.rsplit(".", 1)[1]
            individual.setdefault("verification", {})[key] = {"front": _TEST_DOCUMENT}
        elif field == "business_profile.url":
            profile["url"] = _TEST_URL
        elif field == "business_profile.mcc":
            profile["mcc"] = "4411"
        elif field == "business_profile.product_description":
            profile["product_description"] = "Cruise operator paid by iCruise for its confirmed bookings"
        elif field == "business_type":
            update["business_type"] = "individual"
        elif field.startswith("tos_acceptance"):
            update["tos_acceptance"] = {"date": int(time.time()), "ip": "127.0.0.1"}
    if individual:
        update["individual"] = individual
    if profile:
        update["business_profile"] = profile
    return update


def _modify_account(stripe, account_id: str, update: dict) -> bool:
    """Send the test values; one Stripe refuses ("individual[phone]") is left out."""
    for _ in range(4):
        try:
            stripe.Account.modify(account_id, **update)
            return True
        except Exception as e:
            param = str(getattr(e, "param", "") or "")
            individual = update.get("individual") or {}
            key = param[len("individual["):-1] if param.startswith("individual[") and param.endswith("]") else ""
            if key in individual:
                individual.pop(key)
                continue
            logger.info("Stripe refused test details for %s: %s", account_id, stripe_message(e))
            return False
    return False


def transfers_problem(stripe, account_id: str, user, account) -> Optional[str]:
    """None when Stripe has switched on transfers for the partner's connected
    account (Auto Pay can pay it); else why not. In test mode the details
    Stripe still needs are filled in with its test values first."""
    acct = stripe.Account.retrieve(account_id)
    capabilities = _sget(acct, "capabilities")
    if capabilities is None:   # can't tell — Stripe decides when the payment is sent
        return None
    if _sget(capabilities, "transfers") == "active":
        return None
    due = _due(acct)
    filled = False
    if stripe_test_mode() and due:
        update = _test_completion(due, user, account)
        if update and _modify_account(stripe, account_id, update):
            filled = True
            acct = stripe.Account.retrieve(account_id)
            capabilities = _sget(acct, "capabilities")
            if _sget(capabilities, "transfers") == "active":
                return None
            due = _due(acct)
    state = _sget(capabilities, "transfers", "not requested")
    if due:
        needs = ", ".join(dict.fromkeys(_REQUIREMENT_LABELS.get(f, f.split(".")[-1].replace("_", " ")) for f in due))
        where = (" Press Auto Pay again in a minute — iCruise has just sent Stripe's test values for them."
                 if filled else " Add them for this partner in the Stripe Dashboard (Connect → Accounts).")
        return f"Stripe hasn't switched on payouts to this partner's account yet — it still needs: {needs}.{where}"
    if state == "pending":
        return ("Stripe is still checking this partner's details before it switches on payouts. "
                "Try Auto Pay again in a few minutes.")
    reason = _sget(_sget(acct, "requirements"), "disabled_reason")
    return (f"Stripe hasn't switched on payouts to this partner's account (transfers: {state}"
            f"{f' — {reason}' if reason else ''}). Check the account in the Stripe Dashboard (Connect → Accounts).")
