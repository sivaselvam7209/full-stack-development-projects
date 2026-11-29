"""
Forgot-password flow using an emailed one-time code (OTP).

    1. /forgot-password/          find the account, either by
                                    - typing the email, or
                                    - searching a username ("siva" -> matching
                                      accounts with masked emails) and picking one
                                  -> 6-digit code is emailed to that account
    2. /forgot-password/verify/   enter code        -> identity confirmed
    3. /forgot-password/new/      set new password  -> back to login

Security notes:
- Codes are random (``secrets``), stored only as an HMAC, expire after
  OTP_TTL and allow MAX_ATTEMPTS guesses.
- The email path shows the same message whether or not the email exists.
- Username search only ever shows masked emails (``sivxxxx@gxxxx.com``),
  needs SEARCH_MIN_CHARS characters, returns at most SEARCH_LIMIT matches and
  is rate-limited per IP.
- Code requests are rate-limited per account (cooldown + hourly cap).
"""

import logging
import secrets
from datetime import datetime, timedelta

from django.conf import settings
from django.contrib import messages
from django.contrib.auth.forms import SetPasswordForm
from django.contrib.auth.models import User
from django.core import signing
from django.core.cache import cache
from django.core.mail import send_mail
from django.db.models import Case, F, IntegerField, Value, When
from django.shortcuts import redirect, render
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.http import require_GET, require_POST

from .forms import ForgotPasswordForm, OTPVerifyForm
from .models import PasswordResetOTP
from .utils import log_activity

logger = logging.getLogger(__name__)

OTP_DIGITS = 6
OTP_TTL = timedelta(minutes=10)
MAX_ATTEMPTS = 5
RESEND_COOLDOWN = timedelta(seconds=60)
MAX_OTPS_PER_HOUR = 5
VERIFIED_TTL = timedelta(minutes=10)  # time allowed to pick a new password after verifying

SEARCH_MIN_CHARS = 3
SEARCH_LIMIT = 5
SEARCH_PER_MINUTE = 30  # per IP
ACCOUNT_TOKEN_SALT = "blog_app.password_reset.account"
ACCOUNT_TOKEN_MAX_AGE = 15 * 60  # seconds a search result's "Send code" button stays valid

SESSION_EMAIL = "pwreset_email"            # last email typed (to prefill the form)
SESSION_TARGET_ID = "pwreset_target_id"    # account the code was sent to (None if unknown email)
SESSION_TARGET_LABEL = "pwreset_target_label"  # masked email shown on the verify page
SESSION_USER_ID = "pwreset_user_id"        # set once the code is verified
SESSION_VERIFIED_AT = "pwreset_verified_at"


# ------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------
def _hash_code(user_id, code):
    return salted_hmac("blog_app.password_reset_otp", f"{user_id}:{code}").hexdigest()


def _resettable_users():
    """Accounts that can receive a reset code: active and with an email."""
    return User.objects.filter(is_active=True).exclude(email="")


def _find_user_by_email(email):
    return _resettable_users().filter(email__iexact=email).order_by("id").first()


def mask_email(email):
    """sivaselvam7209@gmail.com -> sivxxxx@gxxxx.com (fixed length, so it doesn't leak size)."""
    local, _, domain = email.partition("@")
    name, dot, tld = domain.rpartition(".")
    if not dot:  # no TLD, e.g. "localhost"
        name, tld = domain, ""
    shown = local[:3] if len(local) > 3 else local[:1]
    masked_domain = f"{name[:1]}xxxx" + (f".{tld}" if tld else "")
    return f"{shown}xxxx@{masked_domain}"


def search_accounts(query):
    """Accounts whose username contains `query`; prefix matches first."""
    query = (query or "").strip()
    if len(query) < SEARCH_MIN_CHARS:
        return []
    users = (
        _resettable_users()
        .filter(username__icontains=query)
        .annotate(rank=Case(
            When(username__iexact=query, then=Value(0)),
            When(username__istartswith=query, then=Value(1)),
            default=Value(2),
            output_field=IntegerField(),
        ))
        .order_by("rank", "username")[:SEARCH_LIMIT]
    )
    results = []
    for u in users:
        if "@" in u.username:
            # Username is an email address: showing it would defeat the masking.
            before, match, after = mask_email(u.username), "", ""
        else:
            # Split around the match so the template can highlight it.
            start = u.username.lower().find(query.lower())
            end = start + len(query)
            before, match, after = u.username[:start], u.username[start:end], u.username[end:]
        results.append({
            "before": before,
            "match": match,
            "after": after,
            "masked_email": mask_email(u.email),
            "token": account_token(u),
        })
    return results


def account_token(user):
    """Signed, expiring reference to an account, used by the 'Send code' buttons
    so the page never contains raw usernames or ids."""
    return signing.dumps(user.pk, salt=ACCOUNT_TOKEN_SALT)


def _user_from_token(token):
    try:
        pk = signing.loads(token, salt=ACCOUNT_TOKEN_SALT, max_age=ACCOUNT_TOKEN_MAX_AGE)
    except signing.BadSignature:  # includes SignatureExpired
        return None
    return _resettable_users().filter(pk=pk).first()


def _client_ip(request):
    return request.META.get("REMOTE_ADDR", "unknown")


def _search_rate_limited(request):
    key = f"pwreset-search:{_client_ip(request)}"
    if cache.add(key, 1, timeout=60):
        return False
    try:
        count = cache.incr(key)
    except ValueError:  # expired between add() and incr()
        cache.set(key, 1, timeout=60)
        return False
    return count > SEARCH_PER_MINUTE


def _clear_reset_session(request):
    for key in (SESSION_TARGET_ID, SESSION_TARGET_LABEL, SESSION_USER_ID, SESSION_VERIFIED_AT):
        request.session.pop(key, None)


def _start_reset_session(request, user, label):
    _clear_reset_session(request)
    request.session[SESSION_TARGET_ID] = user.id if user else None
    request.session[SESSION_TARGET_LABEL] = label


def _send_otp_email(user, code):
    minutes = int(OTP_TTL.total_seconds() // 60)
    context = {"user": user, "code": code, "minutes": minutes}
    send_mail(
        subject="Your password reset code",
        message=render_to_string("emails/password_reset_otp.txt", context),
        html_message=render_to_string("emails/password_reset_otp.html", context),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )


def _issue_otp(user):
    """Create and email a new code. Returns an error message, or None on success."""
    now = timezone.now()
    recent = PasswordResetOTP.objects.filter(user=user, created_at__gte=now - timedelta(hours=1))
    latest = recent.first()

    if latest and now - latest.created_at < RESEND_COOLDOWN:
        wait = int((RESEND_COOLDOWN - (now - latest.created_at)).total_seconds()) + 1
        return f"Please wait {wait} seconds before requesting another code."
    if recent.count() >= MAX_OTPS_PER_HOUR:
        return "Too many code requests. Please try again in an hour."

    # Only the newest code is ever valid.
    PasswordResetOTP.objects.filter(user=user, is_used=False).update(is_used=True)

    code = f"{secrets.randbelow(10 ** OTP_DIGITS):0{OTP_DIGITS}d}"
    otp = PasswordResetOTP.objects.create(
        user=user, code_hash=_hash_code(user.id, code), expires_at=now + OTP_TTL
    )
    try:
        _send_otp_email(user, code)
    except Exception:
        logger.exception("Failed to send password reset OTP to user %s", user.pk)
        otp.delete()
        return "We couldn't send the email right now. Please try again in a few minutes."
    return None


def _results_context(request, query):
    query = (query or "").strip()
    limited = bool(query) and _search_rate_limited(request)
    return {
        "query": query,
        "results": [] if limited else search_accounts(query),
        "rate_limited": limited,
        "min_chars": SEARCH_MIN_CHARS,
    }


# ------------------------------------------------------------------
# Step 1: find the account and send a code
# ------------------------------------------------------------------
@never_cache
def forgot_password_view(request):
    mode = request.POST.get("mode") or request.GET.get("mode") or "email"
    query = request.GET.get("q", "")
    if query:
        mode = "username"

    form = ForgotPasswordForm(
        request.POST if request.method == "POST" and mode == "email" else None,
        initial={"email": request.session.get(SESSION_EMAIL, "")},
    )

    if request.method == "POST" and mode == "username":
        return _send_code_to_username(request)

    if request.method == "POST" and form.is_valid():
        email = form.cleaned_data["email"]
        request.session[SESSION_EMAIL] = email
        user = _find_user_by_email(email)

        if user:
            error = _issue_otp(user)
            if error:
                messages.error(request, error)
                # A cooldown on a resend still lets them enter the code they already have.
                if request.session.get(SESSION_TARGET_ID) == user.id:
                    return redirect("password_reset_verify")
                return redirect("forgot_password")

        _start_reset_session(request, user, mask_email(email))
        messages.success(request, f"If an account exists for {email}, a {OTP_DIGITS}-digit code has been sent.")
        return redirect("password_reset_verify")

    context = {"form": form, "step": 1, "mode": mode}
    context.update(_results_context(request, query) if query else {"query": "", "min_chars": SEARCH_MIN_CHARS})
    return render(request, "password_reset_request.html", context)


def _send_code_to_username(request):
    user = _user_from_token(request.POST.get("account", ""))
    if user is None:
        messages.error(request, "That search result has expired. Please search again.")
        return redirect(f"{request.path}?mode=username")

    error = _issue_otp(user)
    if error:
        messages.error(request, error)
        if request.session.get(SESSION_TARGET_ID) == user.id:
            return redirect("password_reset_verify")
        return redirect(f"{request.path}?mode=username")

    label = mask_email(user.email)
    _start_reset_session(request, user, label)
    messages.success(request, f"Code sent to {label}.")
    return redirect("password_reset_verify")


@never_cache
@require_GET
def account_search_view(request):
    """Live search results (HTML fragment) for the 'Find by username' box."""
    context = _results_context(request, request.GET.get("q", ""))
    return render(request, "password_reset_account_results.html", context)


@never_cache
@require_POST
def resend_otp_view(request):
    if SESSION_TARGET_LABEL not in request.session:
        return redirect("forgot_password")

    target_id = request.session.get(SESSION_TARGET_ID)
    user = _resettable_users().filter(pk=target_id).first() if target_id else None
    label = request.session[SESSION_TARGET_LABEL]

    error = _issue_otp(user) if user else None
    if error:
        messages.error(request, error)
    else:
        messages.success(request, f"A new code has been sent to {label}.")
    return redirect("password_reset_verify")


# ------------------------------------------------------------------
# Step 2: verify the code
# ------------------------------------------------------------------
@never_cache
@sensitive_post_parameters("otp")
def verify_otp_view(request):
    if SESSION_TARGET_LABEL not in request.session:
        messages.info(request, "Find your account to get a reset code.")
        return redirect("forgot_password")

    target_id = request.session.get(SESSION_TARGET_ID)
    form = OTPVerifyForm(request.POST or None)

    if request.method == "POST" and form.is_valid():
        code = form.cleaned_data["otp"]
        user = _resettable_users().filter(pk=target_id).first() if target_id else None
        otp = PasswordResetOTP.objects.filter(user=user, is_used=False).first() if user else None

        if otp is None or otp.is_expired:
            form.add_error("otp", "This code has expired or is invalid. Please request a new one.")
        elif otp.attempts >= MAX_ATTEMPTS:
            otp.is_used = True
            otp.save(update_fields=["is_used"])
            form.add_error("otp", "Too many incorrect attempts. Please request a new code.")
        elif not constant_time_compare(otp.code_hash, _hash_code(user.id, code)):
            PasswordResetOTP.objects.filter(pk=otp.pk).update(attempts=F("attempts") + 1)
            left = MAX_ATTEMPTS - otp.attempts - 1
            if left > 0:
                form.add_error("otp", f"Incorrect code. {left} attempt{'s' if left != 1 else ''} left.")
            else:
                PasswordResetOTP.objects.filter(pk=otp.pk).update(is_used=True)
                form.add_error("otp", "Too many incorrect attempts. Please request a new code.")
        else:
            otp.is_used = True
            otp.save(update_fields=["is_used"])
            request.session.cycle_key()  # new session id once identity is proven
            request.session[SESSION_USER_ID] = user.id
            request.session[SESSION_VERIFIED_AT] = timezone.now().isoformat()
            messages.success(request, "Code verified. Choose a new password.")
            return redirect("password_reset_new")

    return render(request, "password_reset_verify.html", {
        "step": 2,
        "form": form,
        "masked_email": request.session[SESSION_TARGET_LABEL],
        "minutes": int(OTP_TTL.total_seconds() // 60),
    })


# ------------------------------------------------------------------
# Step 3: set the new password
# ------------------------------------------------------------------
@never_cache
@sensitive_post_parameters("new_password1", "new_password2")
def set_new_password_view(request):
    user_id = request.session.get(SESSION_USER_ID)
    verified_at = request.session.get(SESSION_VERIFIED_AT)
    user = User.objects.filter(pk=user_id, is_active=True).first() if user_id else None

    expired = (
        verified_at is None
        or timezone.now() - datetime.fromisoformat(verified_at) > VERIFIED_TTL
    )
    if user is None or expired:
        _clear_reset_session(request)
        messages.error(request, "Your reset session has expired. Please start again.")
        return redirect("forgot_password")

    form = SetPasswordForm(user, request.POST or None)
    for field in form.fields.values():
        field.widget.attrs.setdefault("autocomplete", "new-password")

    if request.method == "POST" and form.is_valid():
        form.save()  # also logs the user out of every other session
        PasswordResetOTP.objects.filter(user=user, is_used=False).update(is_used=True)
        _clear_reset_session(request)
        log_activity(user, "reset password with OTP", "User", user.id)

        try:
            send_mail(
                subject="Your password was changed",
                message=render_to_string("emails/password_changed.txt", {"user": user}),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )
        except Exception:
            logger.exception("Failed to send password-changed email to user %s", user.pk)

        messages.success(request, "Password reset successfully. Please log in with your new password.")
        return redirect("login")

    return render(request, "password_reset_new.html", {"form": form, "reset_user": user, "step": 3})
