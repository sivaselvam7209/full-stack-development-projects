"""Rules for names typed into admin / partner forms — the same ones the forms
check live (iCruise-Frontend/src/utils/textRules.js)."""
import re
from typing import Optional

LETTERS_ONLY = re.compile(r"^[A-Za-z؀-ۿ]+(?: [A-Za-z؀-ۿ]+)*$")


def repeated_run(value: str, times: int = 3) -> bool:
    """The same letter or digit `times` or more times in a row ("kkk", "2222")."""
    return bool(re.search(r"([A-Za-z0-9؀-ۿ])\1{%d,}" % (times - 1), (value or "").lower()))


def sequence_run(value: str, length: int = 4) -> bool:
    """`length` letters or digits counting up or down ("abcd", "1234", "dcba")."""
    text = (value or "").lower()
    for start in range(len(text) - length + 1):
        chunk = text[start:start + length]
        if not chunk.isalnum():
            continue
        steps = {ord(b) - ord(a) for a, b in zip(chunk, chunk[1:])}
        if steps in ({1}, {-1}):
            return True
    return False


def name_error(value: str, label: str, min_len: int = 3, max_len: int = 50) -> Optional[str]:
    """None when `value` is a good name: letters and single spaces, min–max long,
    no "kkk"-style repeats and no "abcd"-style sequences."""
    text = (value or "").strip()
    if not text:
        return f"{label} is required."
    if not LETTERS_ONLY.match(text):
        return f"{label} can contain letters only (with single spaces between words)."
    if len(text) < min_len:
        return f"{label} must be at least {min_len} letters."
    if len(text) > max_len:
        return f"{label} must be {max_len} characters or fewer."
    if repeated_run(text):
        return f"{label} can't repeat the same letter 3 or more times in a row."
    if sequence_run(text):
        return f"{label} can't contain a sequence like “abcd”."
    return None


PHONE_RE = re.compile(r"^\+\d{1,4}[ -]?\d[\d -]{5,16}$")


def phone_error(value: str) -> Optional[str]:
    text = (value or "").strip()
    digits = re.sub(r"\D", "", text)
    if not PHONE_RE.match(text) or not 8 <= len(digits) <= 15:
        return "Enter the contact number with its country code, e.g. +20 1001234567."
    if repeated_run(digits[-10:], times=6):
        return "Enter a real contact number."
    return None
