import re
import time
from datetime import timedelta
from unittest import mock

from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from .models import PasswordResetOTP
from .views_password_reset import (
    ACCOUNT_TOKEN_MAX_AGE,
    MAX_ATTEMPTS,
    SEARCH_LIMIT,
    SEARCH_PER_MINUTE,
    account_token,
    mask_email,
)

STRONG_PASSWORD = "Gr33n-Lantern-2026!"


def last_code():
    """The 6-digit code from the most recent email."""
    return re.search(r"\b(\d{6})\b", mail.outbox[-1].body).group(1)


class ForgotPasswordOTPTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("siva", "siva@example.com", "OldPassw0rd!x")
        self.forgot_url = reverse("forgot_password")
        self.verify_url = reverse("password_reset_verify")
        self.new_url = reverse("password_reset_new")

    # ---------------- helpers ----------------
    def request_code(self, email="siva@example.com"):
        return self.client.post(self.forgot_url, {"email": email})

    def code_from_last_email(self):
        return re.search(r"\b(\d{6})\b", mail.outbox[-1].body).group(1)

    def verify(self, code):
        return self.client.post(self.verify_url, {"otp": code})

    # ---------------- tests ----------------
    def test_login_page_links_to_forgot_password(self):
        response = self.client.get(reverse("login"))
        self.assertContains(response, self.forgot_url)

    def test_known_email_gets_code_and_only_hash_is_stored(self):
        response = self.request_code("SIVA@example.com")  # case-insensitive
        self.assertRedirects(response, self.verify_url)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["siva@example.com"])
        code = self.code_from_last_email()
        otp = PasswordResetOTP.objects.get(user=self.user)
        self.assertNotIn(code, otp.code_hash)
        self.assertFalse(otp.is_used)

    def test_unknown_email_looks_the_same_but_sends_nothing(self):
        known = self.request_code("siva@example.com")
        self.client = self.client_class()
        unknown = self.request_code("nobody@example.com")
        self.assertRedirects(unknown, self.verify_url)
        self.assertEqual(known.status_code, unknown.status_code)
        self.assertEqual(len(mail.outbox), 1)  # only the real one
        # Any code fails for the unknown email.
        response = self.verify("123456")
        self.assertContains(response, "expired or is invalid")

    def test_full_flow_resets_password(self):
        self.request_code()
        response = self.verify(self.code_from_last_email())
        self.assertRedirects(response, self.new_url)

        response = self.client.post(self.new_url, {
            "new_password1": STRONG_PASSWORD, "new_password2": STRONG_PASSWORD,
        })
        self.assertRedirects(response, reverse("login"))
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(STRONG_PASSWORD))
        self.assertEqual(mail.outbox[-1].subject, "Your password was changed")
        # The reset session is gone: the new-password page can't be reused.
        self.assertRedirects(self.client.get(self.new_url), self.forgot_url)

    def test_code_cannot_be_used_twice(self):
        self.request_code()
        code = self.code_from_last_email()
        self.verify(code)
        self.client = self.client_class()
        session = self.client.session
        session["pwreset_target_id"] = self.user.id
        session["pwreset_target_label"] = "sivxxxx@exxxx.com"
        session.save()
        response = self.verify(code)
        self.assertContains(response, "expired or is invalid")

    def test_weak_password_is_rejected(self):
        self.request_code()
        self.verify(self.code_from_last_email())
        response = self.client.post(self.new_url, {"new_password1": "12345678", "new_password2": "12345678"})
        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("OldPassw0rd!x"))

    def test_wrong_code_counts_attempts_then_locks(self):
        self.request_code()
        real = self.code_from_last_email()
        wrong = "000000" if real != "000000" else "111111"
        response = self.verify(wrong)
        self.assertContains(response, f"{MAX_ATTEMPTS - 1} attempts left")
        for _ in range(MAX_ATTEMPTS - 1):
            self.verify(wrong)
        response = self.verify(real)  # correct code no longer works
        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("OldPassw0rd!x"))

    def test_expired_code_is_rejected(self):
        self.request_code()
        PasswordResetOTP.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        response = self.verify(self.code_from_last_email())
        self.assertContains(response, "expired or is invalid")

    def test_resend_cooldown_then_new_code_replaces_old(self):
        self.request_code()
        old_code = self.code_from_last_email()
        response = self.request_code()  # within 60s: no new email
        self.assertEqual(len(mail.outbox), 1)
        self.assertRedirects(response, self.verify_url)

        PasswordResetOTP.objects.update(created_at=timezone.now() - timedelta(minutes=2))
        self.request_code()
        self.assertEqual(len(mail.outbox), 2)
        new_code = self.code_from_last_email()
        if old_code != new_code:
            self.assertContains(self.verify(old_code), "Incorrect code")
        self.assertRedirects(self.verify(new_code), self.new_url)

    def test_steps_cannot_be_skipped(self):
        self.assertRedirects(self.client.get(self.verify_url), self.forgot_url)
        self.assertRedirects(self.client.get(self.new_url), self.forgot_url)
        self.request_code()
        self.assertRedirects(self.client.get(self.new_url), self.forgot_url)

    def test_verified_session_expires(self):
        self.request_code()
        self.verify(self.code_from_last_email())
        session = self.client.session
        session["pwreset_verified_at"] = (timezone.now() - timedelta(minutes=11)).isoformat()
        session.save()
        self.assertRedirects(self.client.get(self.new_url), self.forgot_url)


class FindAccountByUsernameTests(TestCase):
    def setUp(self):
        cache.clear()
        self.siva = User.objects.create_user("siva", "sivaselvam7209@gmail.com", "OldPassw0rd!x")
        self.sivakumar = User.objects.create_user("sivakumar", "kumar.s@yahoo.com", "OldPassw0rd!x")
        self.asivan = User.objects.create_user("asivan", "asivan@example.com", "OldPassw0rd!x")
        User.objects.create_user("bob", "bob@example.com", "OldPassw0rd!x")
        User.objects.create_user("sivaold", "old@example.com", "OldPassw0rd!x", is_active=False)
        User.objects.create_user("sivanomail", "", "OldPassw0rd!x")
        self.search_url = reverse("password_reset_search")
        self.forgot_url = reverse("forgot_password")
        self.verify_url = reverse("password_reset_verify")

    def search(self, q):
        return self.client.get(self.search_url, {"q": q}).content.decode()

    def send_to(self, username):
        """Press 'Send code' for an account, as the search result button does."""
        user = User.objects.filter(username=username).first()
        token = account_token(user) if user else "forged-token"
        return self.client.post(self.forgot_url, {"mode": "username", "account": token})

    def test_mask_email(self):
        self.assertEqual(mask_email("sivaselvam7209@gmail.com"), "sivxxxx@gxxxx.com")
        self.assertEqual(mask_email("ab@mail.co.in"), "axxxx@mxxxx.in")

    def test_search_lists_related_usernames_with_masked_emails_only(self):
        html = self.search("siva")
        exact, prefix, middle = "👤 <mark>siva</mark></strong>", "<mark>siva</mark>kumar", "a<mark>siva</mark>n"
        for shown in (exact, prefix, middle):
            self.assertIn(shown, html)  # match is highlighted
        self.assertIn("sivxxxx@gxxxx.com", html)
        self.assertIn("kumxxxx@yxxxx.com", html)
        for hidden in ("sivaselvam7209@gmail.com", "kumar.s@yahoo.com", "bob", "sivaold", "sivanomail"):
            self.assertNotIn(hidden, html)
        # Exact match first, then prefix matches, then the rest.
        self.assertLess(html.index(exact), html.index(prefix))
        self.assertLess(html.index(prefix), html.index(middle))

    def test_username_that_is_an_email_is_masked_too(self):
        User.objects.create_user("siva.mail@example.com", "siva.mail@example.com", "OldPassw0rd!x")
        html = self.search("siva")
        self.assertNotIn("siva.mail@example.com", html)
        self.assertIn("sivxxxx@exxxx.com", html)

    def test_page_contains_no_raw_usernames_in_forms(self):
        html = self.search("siva")
        self.assertNotIn('name="username"', html)
        self.assertNotIn('value="siva"', html)

    def test_tampered_or_expired_token_sends_nothing(self):
        token = account_token(self.siva)
        self.client.post(self.forgot_url, {"mode": "username", "account": token + "x"})
        with mock.patch("django.core.signing.time.time", return_value=time.time() + ACCOUNT_TOKEN_MAX_AGE + 5):
            self.client.post(self.forgot_url, {"mode": "username", "account": token})
        self.assertEqual(len(mail.outbox), 0)

    def test_search_needs_three_characters(self):
        html = self.search("si")
        self.assertIn("at least 3 characters", html)
        self.assertNotIn("<mark>", html)

    def test_search_is_case_insensitive_and_capped(self):
        for i in range(SEARCH_LIMIT + 3):
            User.objects.create_user(f"sivafan{i}", f"fan{i}@example.com", "OldPassw0rd!x")
        html = self.search("SIVA")
        self.assertEqual(html.count('class="account-item"'), SEARCH_LIMIT)

    def test_no_match_message(self):
        self.assertIn("No accounts found", self.search("zzzz"))

    def test_search_is_rate_limited(self):
        for _ in range(SEARCH_PER_MINUTE):
            self.search("siva")
        self.assertIn("Too many searches", self.search("siva"))

    def test_page_works_without_javascript(self):
        response = self.client.get(self.forgot_url, {"q": "siva"})
        self.assertContains(response, "sivxxxx@gxxxx.com")

    def test_send_code_to_chosen_account_and_reset(self):
        response = self.send_to("sivakumar")
        self.assertRedirects(response, self.verify_url, fetch_redirect_response=False)
        self.assertEqual(mail.outbox[-1].to, ["kumar.s@yahoo.com"])
        page = self.client.get(self.verify_url)
        self.assertContains(page, "kumxxxx@yxxxx.com")
        self.assertNotContains(page, "kumar.s@yahoo.com")

        code = last_code()
        self.assertRedirects(self.client.post(self.verify_url, {"otp": code}), reverse("password_reset_new"))
        self.client.post(reverse("password_reset_new"), {
            "new_password1": STRONG_PASSWORD, "new_password2": STRONG_PASSWORD,
        })
        self.sivakumar.refresh_from_db()
        self.assertTrue(self.sivakumar.check_password(STRONG_PASSWORD))

    def test_accounts_sharing_an_email_reset_the_chosen_one(self):
        twin = User.objects.create_user("sivatwin", "sivaselvam7209@gmail.com", "OldPassw0rd!x")
        self.send_to("sivatwin")
        code = last_code()
        self.client.post(self.verify_url, {"otp": code})
        self.client.post(reverse("password_reset_new"), {
            "new_password1": STRONG_PASSWORD, "new_password2": STRONG_PASSWORD,
        })
        twin.refresh_from_db()
        self.siva.refresh_from_db()
        self.assertTrue(twin.check_password(STRONG_PASSWORD))
        self.assertTrue(self.siva.check_password("OldPassw0rd!x"))

    def test_inactive_or_unknown_username_gets_no_code(self):
        for name in ("sivaold", "sivanomail", "ghost"):
            self.send_to(name)
        self.assertEqual(len(mail.outbox), 0)

    def test_resend_button(self):
        self.send_to("siva")
        self.client.post(reverse("password_reset_resend"))  # inside cooldown: nothing sent
        self.assertEqual(len(mail.outbox), 1)
        PasswordResetOTP.objects.update(created_at=timezone.now() - timedelta(minutes=2))
        response = self.client.post(reverse("password_reset_resend"))
        self.assertRedirects(response, self.verify_url, fetch_redirect_response=False)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(mail.outbox[-1].to, ["sivaselvam7209@gmail.com"])
