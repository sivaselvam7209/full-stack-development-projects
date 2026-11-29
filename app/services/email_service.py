import os
import smtplib
import random
import re
import logging
from email.message import EmailMessage
from datetime import datetime, timedelta
from fastapi import HTTPException, status, Response, Request
from sqlalchemy.orm import Session
from app.core.config import settings
from app.models.user import User
from app.models.password_history import UserPasswordHistory
from app.core.security import security
logger = logging.getLogger(__name__)

otp_storage = {}            # kept for signup flow only (single-request, no worker issue)
_pending_signups = {}       # email -> {user_data_dict, expiry}
_verified_reset_emails = set()  # fallback for local dev; AWS uses DB (see verify_otp)

SMTP_TIMEOUT = 20   # seconds — never let a slow / blocked mail server freeze a request


def smtp_connection():
    """A logged-in connection to the mail server (SSL on 465, else STARTTLS).
    Every email goes through this, so they all share the timeout and the
    error explanation below."""
    if settings.EMAIL_PORT == 465:
        server = smtplib.SMTP_SSL(settings.EMAIL_HOST, settings.EMAIL_PORT, timeout=SMTP_TIMEOUT)
    else:
        server = smtplib.SMTP(settings.EMAIL_HOST, settings.EMAIL_PORT, timeout=SMTP_TIMEOUT)
        server.starttls()
    server.ehlo()
    # Gmail answers a wrong password on AUTH PLAIN with 535, then hangs up on
    # smtplib's AUTH LOGIN retry — so the 535 was lost behind "connection
    # unexpectedly closed". Use PLAIN alone when offered: the real reason shows.
    features = getattr(server, "esmtp_features", None)
    if isinstance(features, dict) and "PLAIN" in features.get("auth", "").split():
        features["auth"] = "PLAIN"
    server.login(settings.EMAIL_USERNAME, settings.EMAIL_PASSWORD)
    return server


def email_problem(error: Exception) -> str:
    """Why an email couldn't be sent, in words that say what to fix."""
    if isinstance(error, smtplib.SMTPAuthenticationError):
        return (f"the mail server refused the login ({error.smtp_code}) — EMAIL_USERNAME / EMAIL_PASSWORD "
                "(for Gmail: an App Password, which Google revokes when the account password changes) "
                "is wrong or no longer valid")
    if isinstance(error, smtplib.SMTPServerDisconnected):
        return ("the mail server closed the connection — usually after refusing the login: check "
                "EMAIL_USERNAME / EMAIL_PASSWORD (Gmail App Password)")
    if isinstance(error, (TimeoutError, OSError)):
        return f"couldn't reach {settings.EMAIL_HOST}:{settings.EMAIL_PORT} ({error!r}) — network or firewall"
    return repr(error)


def check_email_login() -> str | None:
    """Startup check (app/main.py): None when the mail server accepts the
    login, else why not. Sends nothing."""
    if not (settings.EMAIL_USERNAME and settings.EMAIL_PASSWORD):
        return "EMAIL_USERNAME / EMAIL_PASSWORD aren't set"
    try:
        smtp_connection().quit()
        return None
    except Exception as e:
        return email_problem(e)


class EmailService:
    def __init__(self, db):
       self.db = db


    def _send_email(self, to_email: str, subject: str, body: str) -> bool:
        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"]    = settings.EMAIL_USERNAME
            msg["To"]      = to_email

            # Plain-text fallback (for email clients that don't support HTML)
            plain_text = body.replace("<br>", "\n").replace("<br/>", "\n")
            import re as _re
            plain_text = _re.sub(r"<[^>]+>", "", plain_text).strip()
            msg.set_content(plain_text)

            # HTML version — this is what the user actually sees
            msg.add_alternative(body, subtype="html")

            server = smtp_connection()
            server.send_message(msg)
            server.quit()

            print("EMAIL SENT SUCCESSFULLY")
            return True

        except Exception as e:
            # Keep this print() ASCII-only. A crash here (e.g. Windows console's
            # cp1252 stdout rejecting a non-ASCII character) would escape this
            # except block entirely and surface as an unrelated 500, masking
            # the real error.
            print("EMAIL ERROR:", repr(e))
            logger.error("Email %r to %s not sent: %s", subject, to_email, email_problem(e))
            return False

    # -------------------------------
    # SEND OTP for foreget password
    # -------------------------------
    def _save_otp_db(self, email: str, otp: str, expiry: datetime):
        from app.models.temp_otp import TempOtp
        # Delete previous OTPs for this email
        self.db.query(TempOtp).filter(TempOtp.email == email).delete()
        self.db.add(TempOtp(email=email, otp_code=otp, expires_at=expiry, used=False))
        self.db.commit()

    def send_password_expiry_reminder_email(self, email: str, frontend_url: str = None,
                                            unused_for: str = "40 days", expires_in: str = "5 days") -> bool:
        """Warning before expiry — timings come from password_expiry_service
        (TEST: sent at 16 hours, expires 8 hours later)."""
        login_url = f"{frontend_url or settings.FRONTEND_URL}/login"
        body = f"""
        <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;">
            <h2 style="color:#f59e0b;">iCruise Egypt — Password Expiry Warning</h2>
            <p>Hi,</p>
            <p>Your iCruise Egypt account password has <strong>not been used for {unused_for}</strong>.</p>
            <p>Your password will <strong>expire in {expires_in}</strong> if you do not log in.</p>
            <p>To keep your account active, please log in now:</p>
            <div style="text-align:center;margin:28px 0;">
                <a href="{login_url}"
                   style="background:#f59e0b;color:#fff;text-decoration:none;
                          padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;
                          display:inline-block;">
                    Login Now
                </a>
            </div>
            <p style="color:#6b7280;font-size:13px;">
                If you do not log in within {expires_in}, you will need to reset your password.<br/>
                &mdash; The iCruise Egypt Team
            </p>
        </div>
        """
        return self._send_email(email, "iCruise Egypt — Your Password Will Expire Soon", body)

    def send_password_expiry_email(self, email: str, frontend_url: str = None, unused_for: str = "45 days") -> bool:
        reset_url = f"{frontend_url or settings.FRONTEND_URL}/forgot-password"
        body = f"""
        <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;">
            <h2 style="color:#2563eb;">iCruise Egypt — Password Expired</h2>
            <p>Hi,</p>
            <p>Your iCruise Egypt account password has <strong>expired</strong> because you have not logged in for <strong>{unused_for}</strong>.</p>
            <p>To continue using your account, please reset your password by clicking the button below:</p>
            <div style="text-align:center;margin:28px 0;">
                <a href="{reset_url}"
                   style="background:#2563eb;color:#fff;text-decoration:none;
                          padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;
                          display:inline-block;">
                    Reset My Password
                </a>
            </div>
            <p style="color:#6b7280;font-size:13px;">
                If the button above doesn't work, copy and paste this link into your browser:<br/>
                <a href="{reset_url}" style="color:#2563eb;">{reset_url}</a>
            </p>
            <p style="color:#6b7280;font-size:12px;margin-top:24px;">
                If you did not request this, you can safely ignore this email.<br/>
                &mdash; The iCruise Egypt Team
            </p>
        </div>
        """
        return self._send_email(email, "iCruise Egypt — Your Password Has Expired", body)

    def send_otp(self, email: str, db: Session):

        normalized = email.lower().strip()

        user = db.query(User).filter(User.email == normalized).first()

        if not user:
            raise HTTPException(status_code=400, detail="Email not exists")

        otp = str(random.randint(100000, 999999))
        expiry = datetime.utcnow() + timedelta(minutes=10)
        self._save_otp_db(normalized, otp, expiry)

        email_sent = self._send_email(
            normalized,
            "Your iCruise Password Reset OTP",
            f"""
            <div style="font-family:sans-serif;max-width:500px;margin:auto;padding:24px;">
                <h2 style="color:#2563eb;">Password Reset OTP</h2>
                <p>Your one-time password (OTP) is:</p>
                <div style="font-size:32px;font-weight:bold;letter-spacing:8px;
                            background:#eff6ff;color:#1d4ed8;text-align:center;
                            padding:16px;border-radius:8px;margin:16px 0;">
                    {otp}
                </div>
                <p style="color:#6b7280;font-size:13px;">
                    This OTP expires in <strong>10 minutes</strong>.<br>
                    If you did not request a password reset, please ignore this email.
                </p>
                <p>Thank you,<br><strong>iCruise Team</strong></p>
            </div>
            """
        )

        if not email_sent:
            raise HTTPException(status_code=500, detail="Email sending failed")

        return {"message": "OTP sent successfully"}
    
    # -------------------------------
    # SEND OTP without User table check (for admin/partner forgot password)
    # The caller is responsible for verifying the email exists first
    # -------------------------------
    def send_otp_direct(self, email: str):
        normalized = email.lower().strip()
        otp = str(random.randint(100000, 999999))
        expiry = datetime.utcnow() + timedelta(minutes=10)
        self._save_otp_db(normalized, otp, expiry)

        email_sent = self._send_email(
            normalized,
            "Your iCruise Password Reset OTP",
            f"""
            <div style="font-family:sans-serif;max-width:500px;margin:auto;padding:24px;">
                <h2 style="color:#2563eb;">Password Reset OTP</h2>
                <p>Your one-time password (OTP) is:</p>
                <div style="font-size:32px;font-weight:bold;letter-spacing:8px;
                            background:#eff6ff;color:#1d4ed8;text-align:center;
                            padding:16px;border-radius:8px;margin:16px 0;">
                    {otp}
                </div>
                <p style="color:#6b7280;font-size:13px;">
                    This OTP expires in <strong>10 minutes</strong>.<br>
                    If you did not request a password reset, please ignore this email.
                </p>
                <p>Thank you,<br><strong>iCruise Team</strong></p>
            </div>
            """
        )

        if not email_sent:
            raise HTTPException(status_code=500, detail="Email sending failed")

        return {"message": "OTP sent successfully"}

    #this is for email verfictaion otp
    def signup_send_otp(self, email: str, pending_data: dict = None):
        normalized = email.lower().strip()
        otp = str(random.randint(100000, 999999))
        expiry = datetime.utcnow() + timedelta(minutes=10)
        otp_storage[normalized] = {"otp": otp, "expiry": expiry, "attempts": 0}

        # Store pending signup data (user not yet in DB)
        if pending_data:
            _pending_signups[normalized] = {"data": pending_data, "expiry": expiry}

        email_sent = self._send_email(
            normalized,
            "Your iCruise Verification OTP",
            f"""
            <div style="font-family:sans-serif;max-width:500px;margin:auto;padding:24px;">
                <h2 style="color:#2563eb;">Verify Your Email</h2>
                <p>Welcome to <strong>iCruise</strong>! Use the OTP below to verify your email address:</p>
                <div style="font-size:32px;font-weight:bold;letter-spacing:8px;
                            background:#eff6ff;color:#1d4ed8;text-align:center;
                            padding:16px;border-radius:8px;margin:16px 0;">
                    {otp}
                </div>
                <p style="color:#6b7280;font-size:13px;">
                    This OTP expires in <strong>10 minutes</strong>.<br>
                    If you did not sign up for iCruise, please ignore this email.
                </p>
                <p>Thank you,<br><strong>iCruise Team</strong></p>
            </div>
            """
        )

        if not email_sent:
            return False

        return True

    #this is for wallet payment verification otp
    def send_wallet_payment_otp(self, to_email: str, otp: str) -> bool:
        return self._send_email(
            to_email,
            "Your iCruise Payment Verification OTP",
            f"""
            <div style="font-family:sans-serif;max-width:500px;margin:auto;padding:24px;">
                <h2 style="color:#2563eb;">Confirm Your Payment</h2>
                <p>Use the OTP below to verify and complete your wallet payment:</p>
                <div style="font-size:32px;font-weight:bold;letter-spacing:8px;
                            background:#eff6ff;color:#1d4ed8;text-align:center;
                            padding:16px;border-radius:8px;margin:16px 0;">
                    {otp}
                </div>
                <p style="color:#6b7280;font-size:13px;">
                    This OTP expires in <strong>3 minutes</strong>.<br>
                    If you did not initiate this payment, please contact support immediately.
                </p>
                <p>Thank you,<br><strong>iCruise Team</strong></p>
            </div>
            """
        )

    #this is verify signup time email otp
    def verify_signup_otp(self, email: str, otp: str):
        normalized = email.lower().strip()

        # Check if already a verified user
        existing_user = self.db.query(User).filter(User.email == normalized).first()
        if existing_user and existing_user.is_active:
            return {"message": "Email already verified", "is_active": True}

        # verify_otp raises HTTPException (400 wrong / 429 locked) or returns True
        is_valid = self.verify_otp(normalized, otp)
        if not is_valid:
            raise HTTPException(status_code=400, detail="Invalid or expired OTP")

        # Create user in DB now that OTP is verified
        pending = _pending_signups.pop(normalized, None)
        if not pending:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Signup session expired. Please sign up again."
            )

        d = pending["data"]
        # Name is stored in English regardless of the script the user typed it in
        # (matching the site-wide policy), with an Arabic version cached alongside
        # for display when Arabic is the selected UI language.
        from app.utils.arabic_translator import translate_name_to_english, translate_name_to_arabic
        english_name = translate_name_to_english(d["full_name"]) or d["full_name"]
        user = User(
            full_name=english_name,
            full_name_ar=translate_name_to_arabic(english_name),
            email=normalized,
            password_hash=d["password_hash"],
            mobile_number=d["mobile_number"],
            role="traveler",
            preferred_language=d.get("preferred_language", "en"),
            security_question=d.get("security_question"),
            security_answer=d.get("security_answer"),
            is_active=True,
        )
        self.db.add(user)
        self.db.commit()

        return {"message": "Email verified successfully", "is_active": True}
    #========================================
    #forget_password_verfiy
    #========================================   
    def verfiy_restpassword_otp(self, inputs, db: Session):
        normalized = inputs.email.lower().strip()

        # Require that the email completed OTP verification first
        if normalized not in _verified_reset_emails:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="OTP verification required before resetting password."
            )

        user = db.query(User).filter(User.email == normalized).first()
        if not user:
            raise HTTPException(status_code=400, detail="User not found.")

        if inputs.new_password != inputs.conform_password:
            raise HTTPException(status_code=400, detail="Passwords do not match.")

        password_pattern = r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$"
        if not re.match(password_pattern, inputs.new_password):
            raise HTTPException(
                status_code=400,
                detail="Password must be at least 8 characters and include uppercase, lowercase, number, and special character (@$!%*?&)."
            )

        # Reject if new password matches the current password
        if security.verify_password(inputs.new_password, user.password_hash):
            raise HTTPException(
                status_code=400,
                detail="New password cannot be the same as your current password."
            )

        # Reject if new password matches any of the last 5 previously used passwords
        history = (
            db.query(UserPasswordHistory)
            .filter(UserPasswordHistory.user_id == user.id)
            .order_by(UserPasswordHistory.created_at.desc())
            .limit(3)
            .all()
        )
        for record in history:
            if security.verify_password(inputs.new_password, record.password_hash):
                raise HTTPException(
                    status_code=400,
                    detail="This password was used recently. Please choose a different password."
                )

        # Save current password to history before overwriting
        db.add(UserPasswordHistory(user_id=user.id, password_hash=user.password_hash))

        # Update to new password and reset expiry timer so user can log in immediately
        user.password_hash = security.hash_password(inputs.new_password)
        user.last_login_at = datetime.utcnow()          # restart expiry clock from now
        user.password_expiry_notified = False            # clear expiry notification flag
        user.password_expiry_reminder_sent = False       # clear reminder flag
        user.password_expiry_last_prompted = None
        db.commit()

        _verified_reset_emails.discard(normalized)
        return {"message": "Password reset successfully"}
    # -------------------------------
    # VERIFY OTP — DB-backed (works across multiple workers on AWS)
    # -------------------------------
    def verify_otp(self, email: str, otp: str) -> bool:
        from app.models.temp_otp import TempOtp
        normalized = email.lower().strip()

        # ── 1. Check DB (shared across ALL workers) ──────────────
        record = (
            self.db.query(TempOtp)
            .filter(TempOtp.email == normalized, TempOtp.used == False)
            .order_by(TempOtp.created_at.desc())
            .first()
        )
        if record:
            # Expired — delete and reject
            if record.expires_at < datetime.utcnow():
                self.db.delete(record)
                self.db.commit()
                return False

            # Wrong OTP — increment attempt counter, keep record alive
            if str(record.otp_code) != str(otp):
                record.attempts += 1
                self.db.commit()
                return False

            # ✅ Correct OTP — mark as verified and clean up
            record.used = True
            self.db.commit()
            _verified_reset_emails.add(normalized)
            return True

        # ── 2. Fallback: signup OTPs stored in-memory ────────────
        if normalized not in otp_storage:
            return False
        stored = otp_storage[normalized]
        if stored["expiry"] < datetime.utcnow():
            del otp_storage[normalized]
            return False
        if str(stored["otp"]) != str(otp):
            stored["attempts"] = stored.get("attempts", 0) + 1
            # Signup max 5 wrong attempts → lock
            if stored["attempts"] >= 5:
                del otp_storage[normalized]
                _pending_signups.pop(normalized, None)
                raise HTTPException(
                    status_code=429,
                    detail="Account temporarily locked due to too many wrong OTP attempts. Please sign up again."
                )
            remaining = 5 - stored["attempts"]
            raise HTTPException(
                status_code=400,
                detail=f"Invalid OTP. You have {remaining} attempt(s) remaining."
            )
        del otp_storage[normalized]
        _verified_reset_emails.add(normalized)
        return True

    def is_otp_verified(self, email: str) -> bool:
        """Check if email completed OTP verification — works across workers via DB."""
        from app.models.temp_otp import TempOtp
        normalized = email.lower().strip()
        if normalized in _verified_reset_emails:
            return True
        record = (
            self.db.query(TempOtp)
            .filter(TempOtp.email == normalized, TempOtp.used == True)
            .order_by(TempOtp.created_at.desc())
            .first()
        )
        return record is not None
    # ─────────────────────────────────────────────────────────────────
    # BOOKING CONFIRMATION EMAIL
    # ─────────────────────────────────────────────────────────────────
    def send_booking_confirmation(
        self,
        to_email: str,
        traveler_name: str,
        booking_reference: str,
        cruise_name: str,
        travel_dates: str,
        cabin_type: str,
        cruise_id: int = None,
        locale: str = None,
        passenger_count: int = 1,
        passenger_names: list = None,
    ) -> bool:
        # locale="en" → English version only.
        # locale="ar" → Arabic + English (both language versions in the same email).
        # locale=None  → fallback: Arabic + English (legacy behaviour).
        display_name = traveler_name
        display_name_ar = traveler_name
        display_cruise = cruise_name
        display_cruise_ar = cruise_name
        try:
            from app.utils.arabic_translator import translate_name_to_arabic
            display_name_ar = translate_name_to_arabic(traveler_name) or traveler_name
        except Exception:
            pass
        if cruise_id:
            try:
                from app.models.cruise import Cruise
                c = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
                if c and c.cruiseName_ar:
                    display_cruise_ar = c.cruiseName_ar
            except Exception:
                pass

        # travel_dates is usually a plain date range (language-neutral), but the
        # SeShat "flexible dates" option stores its label as literal Arabic text
        # (e.g. "مواعيدي مرنة") — left as-is that leaks Arabic into the English
        # section. Translate each direction explicitly so both sections stay in
        # their own language regardless of which script the source value is in.
        from app.utils.arabic_translator import translate_to_english, translate_to_arabic
        display_dates = translate_to_english(travel_dates)
        display_dates_ar = translate_to_arabic(travel_dates)

        # Passenger count reflects however many travelers were actually filled in
        # on this booking (1 for a single-traveler booking, up to however many
        # the multi-traveler flow was given) — never hardcoded, so this line
        # always matches what the traveler entered.
        count = max(1, int(passenger_count or 1))
        names = [n for n in (passenger_names or []) if n]
        passengers_display = f"{count} ({', '.join(names)})" if names and count > 1 else str(count)

        subject = f"Booking Confirmed / تم تأكيد الحجز {booking_reference}"

        # Arabic section (rendered second, below the English section)
        html_body_ar = f"""
            <div dir="rtl" style="font-family: 'Segoe UI', Tahoma, Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; color: #1e293b; text-align: right;">
                <!-- Header Area -->
                <div style="background-color: #1a56db; text-align: center; padding: 40px 20px 60px 20px; border-bottom-left-radius: 50% 20px; border-bottom-right-radius: 50% 20px;">
                    <div style="background-color: #ffffff; border-radius: 12px; display: inline-block; padding: 12px; margin-bottom: 10px;">
                        <img src="https://img.icons8.com/ios-filled/50/1a56db/cruise-ship.png" alt="آي كروز إيجيبت" width="40" style="display: block;">
                    </div>
                    <div style="color: #ffffff; font-size: 24px; font-weight: bold;">آي كروز إيجيبت</div>
                </div>

                <!-- Anchor Icon overlapping -->
                <div style="text-align: center; margin-top: -20px;">
                    <div style="display: inline-block; background: #ffffff; border-radius: 50%; padding: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                        <img src="https://img.icons8.com/ios-filled/50/1a56db/anchor.png" alt="مرساة" style="width: 20px; height: 20px; vertical-align: middle;">
                    </div>
                </div>

                <div style="padding: 20px 40px;">
                    <!-- Subject Row -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 20px;">
                        <tr>
                            <td width="60" valign="top">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios-filled/50/1a56db/new-post.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 18px; font-weight: bold; color: #0f172a;">الموضوع: تم تأكيد الحجز</div>
                                <div style="font-size: 20px; font-weight: bold; color: #1a56db; margin-top: 4px;">{booking_reference}</div>
                            </td>
                        </tr>
                    </table>

                    <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 25px 0;">

                    <!-- Dear User Row -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 30px;">
                        <tr>
                            <td width="60" valign="top">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios-filled/50/1a56db/user.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 18px; font-weight: bold; color: #0f172a; margin-bottom: 4px;">عزيزي {display_name_ar}،</div>
                                <div style="font-size: 16px; color: #334155;">تم تأكيد حجز رحلتك البحرية.</div>
                            </td>
                        </tr>
                    </table>

                    <!-- Booking Details Box -->
                    <div style="background-color: #f8fafc; border-right: 4px solid #1a56db; border-radius: 8px; padding: 25px 20px;">
                        <!-- Cruise -->
                        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 15px;">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios-filled/50/1a56db/cruise-ship.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">الرحلة: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{display_cruise_ar}</span>
                                </td>
                            </tr>
                        </table>

                        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 0 0 15px 0;">

                        <!-- Dates -->
                        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 15px;">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios/50/1a56db/calendar.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">التواريخ: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{display_dates_ar}</span>
                                </td>
                            </tr>
                        </table>

                        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 0 0 15px 0;">

                        <!-- Passengers -->
                        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 15px;">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios-filled/50/1a56db/user-group-man-man.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">عدد المسافرين: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{passengers_display}</span>
                                </td>
                            </tr>
                        </table>

                        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 0 0 15px 0;">

                        <!-- Booking ID -->
                        <table width="100%" cellpadding="0" cellspacing="0">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios/50/1a56db/ticket.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">رقم الحجز: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{booking_reference}</span>
                                </td>
                            </tr>
                        </table>
                    </div>

                    <!-- Phone text -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-top: 30px; margin-bottom: 20px;">
                        <tr>
                            <td width="60" valign="middle">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios/50/1a56db/smartphone.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 16px; color: #334155;">يمكنك تحميل تذكرتك من التطبيق</div>
                            </td>
                        </tr>
                    </table>

                    <!-- Heart text -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 30px;">
                        <tr>
                            <td width="60" valign="middle">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios-filled/50/1a56db/like.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 16px; color: #334155;">شكراً لاختيارك خدماتنا!</div>
                            </td>
                        </tr>
                    </table>
                </div>

                <!-- Footer -->
                <div style="background-color: #f8fafc; text-align: center; padding: 20px;">
                    <div style="background-color: #1a56db; display: inline-block; padding: 4px; border-radius: 6px; vertical-align: middle;">
                        <img src="https://img.icons8.com/ios-filled/50/ffffff/cruise-ship.png" alt="آي كروز إيجيبت" width="20" style="display: block;">
                    </div>
                    <span style="font-size: 16px; font-weight: bold; color: #1a56db; margin-right: 8px; vertical-align: middle;">آي كروز إيجيبت</span>
                </div>
            </div>
            """

        # English section (rendered first, above the Arabic section)
        html_body_en = f"""
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; color: #1e293b;">
                <!-- Header Area -->
                <div style="background-color: #1a56db; text-align: center; padding: 40px 20px 60px 20px; border-bottom-left-radius: 50% 20px; border-bottom-right-radius: 50% 20px;">
                    <div style="background-color: #ffffff; border-radius: 12px; display: inline-block; padding: 12px; margin-bottom: 10px;">
                        <img src="https://img.icons8.com/ios-filled/50/1a56db/cruise-ship.png" alt="iCruise Egypt Logo" width="40" style="display: block;">
                    </div>
                    <div style="color: #ffffff; font-size: 24px; font-weight: bold;">iCruise Egypt</div>
                </div>

                <!-- Anchor Icon overlapping -->
                <div style="text-align: center; margin-top: -20px;">
                    <div style="display: inline-block; background: #ffffff; border-radius: 50%; padding: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                        <img src="https://img.icons8.com/ios-filled/50/1a56db/anchor.png" alt="Anchor" style="width: 20px; height: 20px; vertical-align: middle;">
                    </div>
                </div>

                <div style="padding: 20px 40px;">
                    <!-- Subject Row -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 20px;">
                        <tr>
                            <td width="60" valign="top">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios-filled/50/1a56db/new-post.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 18px; font-weight: bold; color: #0f172a;">Subject: Booking Confirmed</div>
                                <div style="font-size: 20px; font-weight: bold; color: #1a56db; margin-top: 4px;">{booking_reference}</div>
                            </td>
                        </tr>
                    </table>

                    <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 25px 0;">

                    <!-- Dear User Row -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 30px;">
                        <tr>
                            <td width="60" valign="top">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios-filled/50/1a56db/user.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 18px; font-weight: bold; color: #0f172a; margin-bottom: 4px;">Dear {display_name},</div>
                                <div style="font-size: 16px; color: #334155;">Your cruise booking has been confirmed.</div>
                            </td>
                        </tr>
                    </table>

                    <!-- Booking Details Box -->
                    <div style="background-color: #f8fafc; border-left: 4px solid #1a56db; border-radius: 8px; padding: 25px 20px;">
                        <!-- Cruise -->
                        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 15px;">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios-filled/50/1a56db/cruise-ship.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">Cruise: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{display_cruise}</span>
                                </td>
                            </tr>
                        </table>

                        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 0 0 15px 0;">

                        <!-- Dates -->
                        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 15px;">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios/50/1a56db/calendar.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">Dates: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{display_dates}</span>
                                </td>
                            </tr>
                        </table>

                        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 0 0 15px 0;">

                        <!-- Passengers -->
                        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 15px;">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios-filled/50/1a56db/user-group-man-man.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">Passengers: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{passengers_display}</span>
                                </td>
                            </tr>
                        </table>

                        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 0 0 15px 0;">

                        <!-- Booking ID -->
                        <table width="100%" cellpadding="0" cellspacing="0">
                            <tr>
                                <td width="50" valign="middle">
                                    <div style="background-color: #eff6ff; border-radius: 50%; width: 36px; height: 36px; text-align: center; line-height: 36px;">
                                        <img src="https://img.icons8.com/ios/50/1a56db/ticket.png" width="18" style="vertical-align: middle;">
                                    </div>
                                </td>
                                <td valign="middle">
                                    <span style="font-size: 15px; font-weight: bold; color: #0f172a;">Booking ID: </span>
                                    <span style="font-size: 15px; font-weight: bold; color: #1a56db;">{booking_reference}</span>
                                </td>
                            </tr>
                        </table>
                    </div>

                    <!-- Phone text -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-top: 30px; margin-bottom: 20px;">
                        <tr>
                            <td width="60" valign="middle">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios/50/1a56db/smartphone.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 16px; color: #334155;">You can download your ticket from the app</div>
                            </td>
                        </tr>
                    </table>

                    <!-- Heart text -->
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 30px;">
                        <tr>
                            <td width="60" valign="middle">
                                <div style="background-color: #eff6ff; border-radius: 50%; width: 44px; height: 44px; text-align: center; line-height: 44px;">
                                    <img src="https://img.icons8.com/ios-filled/50/1a56db/like.png" width="22" style="vertical-align: middle;">
                                </div>
                            </td>
                            <td valign="middle">
                                <div style="font-size: 16px; color: #334155;">Thank you for choosing us!</div>
                            </td>
                        </tr>
                    </table>
                </div>

                <!-- Footer -->
                <div style="background-color: #f8fafc; text-align: center; padding: 20px;">
                    <div style="background-color: #1a56db; display: inline-block; padding: 4px; border-radius: 6px; vertical-align: middle;">
                        <img src="https://img.icons8.com/ios-filled/50/ffffff/cruise-ship.png" alt="iCruise Egypt Logo" width="20" style="display: block;">
                    </div>
                    <span style="font-size: 16px; font-weight: bold; color: #1a56db; margin-left: 8px; vertical-align: middle;">iCruise Egypt</span>
                </div>
            </div>
            """

        # Assemble based on the traveller's booking locale
        if locale == "en":
            html_body = html_body_en
            subject = f"Booking Confirmed — {booking_reference}"
        else:
            divider = '<div style="max-width: 600px; margin: 0 auto; padding: 0 40px;"><hr style="border: 0; border-top: 3px solid #e2e8f0; margin: 10px 0;"></div>'
            html_body = html_body_en + divider + html_body_ar

        return self._send_email(to_email, subject, html_body)

    # ─────────────────────────────────────────────────────────────────
    # E-TICKET EMAIL  (mirrors the on-screen E-Ticket modal, with QR)
    # ─────────────────────────────────────────────────────────────────
    @staticmethod
    def _derive_cabin_number(booking_reference: str, cabin_type: str) -> str:
        """Same deterministic cabin number the E-Ticket modal shows (ETicket.jsx),
        so the email matches the screen exactly."""
        t = (cabin_type or "").lower()
        prefix = "SU" if "suite" in t else "DE" if "deluxe" in t else "ST" if "standard" in t else "CB"
        seed = f"{booking_reference}-{cabin_type}"
        h = 0
        for ch in seed:
            h = (h * 31 + ord(ch)) & 0xFFFFFFFF
        deck = "ABCD"[h % 4]
        number = (h % 100) + 1
        return f"{prefix}-{deck}-{number:03d}"

    @staticmethod
    def _compute_nights(departure, return_date, duration_text):
        """Number of nights for the Duration line. Prefer the actual date span;
        fall back to the leading number in the stored duration text."""
        fmts = ("%Y-%m-%d", "%B %d, %Y", "%b %d, %Y", "%d %B %Y", "%m/%d/%Y")

        def _parse(s):
            s = (s or "").strip()
            for f in fmts:
                try:
                    return datetime.strptime(s, f).date()
                except ValueError:
                    continue
            return None

        d1, d2 = _parse(departure), _parse(return_date)
        if d1 and d2 and d2 > d1:
            return (d2 - d1).days
        m = re.search(r"\d+", duration_text or "")
        return int(m.group()) if m else None

    def send_eticket_email(self, to_email: str, booking_reference: str) -> bool:
        """Send the traveler their e-ticket (same details as the E-Ticket modal),
        with the QR code embedded inline. Returns True on success."""
        from sqlalchemy import func
        from app.models.booking import Booking
        from app.api.eticket_api import ensure_eticket_for_booking
        from app.utils.ports import parse_ports

        booking = self.db.query(Booking).filter(
            func.upper(Booking.booking_reference) == booking_reference.upper().strip()
        ).first()
        if not booking:
            logger.error("E-ticket email: booking %s not found", booking_reference)
            return False

        recipient = (to_email or booking.traveler_email or "").strip()
        if not recipient:
            logger.error("E-ticket email: no recipient for %s", booking_reference)
            return False

        eticket = ensure_eticket_for_booking(self.db, booking)

        cruise      = booking.cruise
        cruise_name = booking.cruise_name or (cruise.cruiseName if cruise else "Your Cruise")
        ship        = (cruise.shipName if cruise else None) or "—"
        ports       = parse_ports(cruise.cruisePort) if cruise else []
        destination = (cruise.Destination if cruise else None) or ""
        cabin_type  = booking.cabin_type or "Standard Cabin"
        cabin_no    = self._derive_cabin_number(booking.booking_reference, cabin_type)
        passenger   = booking.traveler_name or "—"
        age         = booking.traveler_age or "—"
        passport    = booking.traveler_passport or "—"

        # Duration = actual cruise duration from DB
        from app.services.eticket_pdf_service import format_cruise_duration
        raw_dur = getattr(booking, "duration_text", None) or (getattr(cruise, "Duration", None) if cruise else None)
        if not raw_dur and booking.departure_date and booking.return_date:
            nights = self._compute_nights(booking.departure_date, booking.return_date, None)
            if nights is not None:
                raw_dur = f"{nights} Nights / {nights + 1} Days"
        duration = format_cruise_duration(raw_dur) if raw_dur else "—"

        # Departure/Return shown with their ports inline (matches the modal).
        dep_port = ports[0]  if ports else ""
        ret_port = ports[-1] if ports else ""
        departure_str = (booking.departure_date or "—") + (f" – {dep_port}" if dep_port else "")
        return_str    = (booking.return_date or "—") + (f" – {ret_port}" if ret_port else "")

        # Ports Covered — 2-per-row grid, like the modal.
        ports_rows = ""
        for i in range(0, len(ports), 2):
            left  = f'<span style="color:#f97316;">📍</span> {ports[i]}'
            right = f'<span style="color:#f97316;">📍</span> {ports[i+1]}' if i + 1 < len(ports) else ""
            ports_rows += (
                f'<tr>'
                f'<td style="padding:2px 6px;font-size:11px;color:#eaf2fd;">{left}</td>'
                f'<td style="padding:2px 6px;font-size:11px;color:#eaf2fd;">{right}</td>'
                f'</tr>'
            )
        ports_block = (
            '<p style="font-size:11px;color:#cfe0f5;margin:8px 0 4px;">Ports Covered:</p>'
            f'<table width="100%" cellpadding="0" cellspacing="0"><tbody>{ports_rows}</tbody></table>'
            if ports else ""
        )

        # Shared inline styles (email clients need solid colors + tables).
        H3   = "font-size:12px;font-weight:700;color:#ffffff;margin:0 0 6px;"
        CARD = "background:#3178C8;border-radius:12px;padding:14px;"

        def row(label, value):
            return (f'<p style="margin:4px 0;font-size:12px;color:#cfe0f5;">'
                    f'{label}: <strong style="color:#ffffff;">{value}</strong></p>')

        dest_row = row("Destination", destination) if destination else ""

        html_body = f"""
        <div style="font-family:Poppins,'Segoe UI',Arial,sans-serif;max-width:620px;margin:0 auto;background:#1565C0;padding:20px;border-radius:16px;">

            <!-- Header -->
            <div style="text-align:center;color:#ffffff;">
                <div style="font-size:22px;font-weight:700;">🎫 E-Ticket</div>
                <p style="font-size:13px;margin:8px 0 0;">Booking ID: <strong>{booking.booking_reference}</strong></p>
                <p style="font-size:13px;margin:2px 0 0;">Ticket ID: <strong>{eticket.ticket_id}</strong></p>
            </div>
            <div style="border-top:1px solid rgba(255,255,255,0.25);margin:14px 0;"></div>

            <!-- Row 1: Cruise | Passenger -->
            <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;"><tbody><tr>
                <td width="50%" valign="top" style="padding-right:6px;">
                    <div style="{H3}">🚢 Cruise Details</div>
                    <div style="{CARD}">
                        {row("Cruise", cruise_name)}{row("Ship", ship)}{row("Duration", duration)}
                    </div>
                </td>
                <td width="50%" valign="top" style="padding-left:6px;">
                    <div style="{H3}">👤 Passenger Details</div>
                    <div style="{CARD}">
                        {row("Name", passenger)}{row("Age", age)}{row("Passport ID", passport)}
                    </div>
                </td>
            </tr></tbody></table>

            <!-- Row 2: Travel Dates + Cabin | QR -->
            <table width="100%" cellpadding="0" cellspacing="0"><tbody><tr>
                <td width="50%" valign="top" style="padding-right:6px;">
                    <div style="{H3}">📅 Travel Dates &amp; Ports</div>
                    <div style="{CARD}margin-bottom:12px;">
                        {row("Departure", departure_str)}{row("Return", return_str)}
                        {ports_block}
                    </div>
                    <div style="{H3}">🏠 Cabin Details</div>
                    <div style="{CARD}">
                        {row("Cabin Type", cabin_type)}{row("Cabin No", cabin_no)}{dest_row}
                    </div>
                </td>
                <td width="50%" valign="top" style="padding-left:6px;">
                    <div style="{H3}">🔳 QR Code / Barcode</div>
                    <div style="{CARD}text-align:center;">
                        <div style="background:#ffffff;border-radius:10px;padding:12px;display:inline-block;">
                            <img src="cid:eticketqr" alt="QR Code" width="140" height="140" style="display:block;"/>
                        </div>
                        <p style="font-size:10px;color:#cfe0f5;margin:8px 0 0;font-style:italic;">(Scan at boarding)</p>
                        <p style="font-size:11px;color:#ffffff;font-weight:700;margin:4px 0 0;font-family:monospace;">{booking.booking_reference}</p>
                    </div>
                </td>
            </tr></tbody></table>

            <p style="color:#dbeafe;font-size:11px;text-align:center;margin-top:16px;">
                This e-ticket was sent from iCruise Egypt Help &amp; Support. Please carry it (printed or on your phone) at boarding.
            </p>
        </div>
        """

        try:
            msg = EmailMessage()
            msg["Subject"] = f"Your iCruise E-Ticket — {booking.booking_reference}"
            msg["From"]    = settings.EMAIL_USERNAME
            msg["To"]      = recipient

            plain = (f"Your iCruise E-Ticket\n"
                     f"Booking ID: {booking.booking_reference}\nTicket ID: {eticket.ticket_id}\n"
                     f"Cruise: {cruise_name} | Ship: {ship} | Duration: {duration}\n"
                     f"Passenger: {passenger} (Age {age}, Passport ID {passport})\n"
                     f"Departure: {departure_str} | Return: {return_str}\n"
                     f"Cabin: {cabin_type} ({cabin_no})\n"
                     f"Please carry this e-ticket at boarding.")
            msg.set_content(plain)
            msg.add_alternative(html_body, subtype="html")

            # Embed the QR PNG inline (cid:eticketqr) so it renders in the email body.
            from app.api.eticket_api import qr_png
            qr_bytes = qr_png(eticket.ticket_id)   # drawn now — QR images aren't stored
            if qr_bytes:
                html_part = msg.get_payload()[-1]  # the text/html alternative
                html_part.add_related(qr_bytes, maintype="image", subtype="png", cid="eticketqr")

            server = smtp_connection()
            server.send_message(msg)
            server.quit()

            logger.info("E-ticket email sent to %s for %s", recipient, booking.booking_reference)
            return True
        except Exception as e:
            logger.error("E-ticket email failed for %s: %s", booking_reference, email_problem(e))
            return False
