"""Does an email address's domain really exist and accept mail?

A DNS lookup of the domain's mail servers (MX records) — "sivas@gmtp.com" is
refused when gmtp.com doesn't exist or has no mail server. (Whether one
particular mailbox exists can't be checked reliably without sending mail.)
When DNS itself can't be reached the answer is "unknown" and nothing is
blocked: a network hiccup must never stop the admin saving a real address.
"""
import re
import time

import dns.exception
import dns.resolver

EMAIL_RE = re.compile(
    r"^[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?"
    r"@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$"
)

_CACHE: dict = {}
_TTL_SECONDS = 600

MESSAGES = {
    "invalid": "Enter a valid email address, e.g. name@agency.com",
    "no_domain": "The email domain “{domain}” doesn't exist. Check the spelling.",
    "no_mail": "The email domain “{domain}” can't receive email.",
}


def email_format_ok(email: str) -> bool:
    email = (email or "").strip()
    local = email.split("@", 1)[0]
    return bool(EMAIL_RE.match(email)) and ".." not in local


def domain_status(domain: str) -> str:
    """'ok' | 'no_domain' | 'no_mail' | 'unknown' (DNS unreachable)."""
    domain = (domain or "").strip().lower().rstrip(".")
    cached = _CACHE.get(domain)
    if cached and time.monotonic() - cached[1] < _TTL_SECONDS:
        return cached[0]
    resolver = dns.resolver.Resolver()
    resolver.timeout = 2.0
    resolver.lifetime = 3.0
    try:
        answers = resolver.resolve(domain, "MX")
        # A "null MX" (exchange ".") means the domain explicitly takes no mail
        status = "ok" if any(str(r.exchange).strip(".") for r in answers) else "no_mail"
    except dns.resolver.NXDOMAIN:
        status = "no_domain"
    except dns.resolver.NoAnswer:
        status = "no_mail"
    except (dns.resolver.NoNameservers, dns.exception.Timeout):
        status = "unknown"
    except Exception:
        status = "unknown"
    if status != "unknown":
        _CACHE[domain] = (status, time.monotonic())
    return status


def check_email(email: str) -> tuple[str, str]:
    """(status, message) — status 'ok' / 'unknown' are acceptable."""
    email = (email or "").strip()
    if not email_format_ok(email):
        return "invalid", MESSAGES["invalid"]
    domain = email.rsplit("@", 1)[1]
    status = domain_status(domain)
    message = MESSAGES.get(status, "").format(domain=domain)
    return status, message
