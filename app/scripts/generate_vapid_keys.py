"""
One-time setup: generates a VAPID keypair for Web Push and prints the two
.env lines to paste in.

Run once per environment (local, AWS, etc.) — the SAME keypair must stay in
.env forever after that. If it ever changes, every browser that already
subscribed becomes permanently undeliverable (the push service ties each
subscription to the public key it was created with) and every traveler would
need to grant notification permission again.

Usage:
    python app/scripts/generate_vapid_keys.py
"""
import base64
import os
import sys

# Run from anywhere — make sure the app package is importable.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid02


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def generate():
    v = Vapid02()
    v.generate_keys()

    # Raw 32-byte EC private scalar — the same compact format the
    # `web-push` CLI and every Web Push tutorial's VAPID_PRIVATE_KEY uses.
    # pywebpush accepts this directly via Vapid.from_string().
    private_raw = v.private_key.private_numbers().private_value.to_bytes(32, "big")
    private_b64 = _b64url(private_raw)

    # Raw 65-byte uncompressed EC point — exactly what the browser's
    # PushManager.subscribe({ applicationServerKey }) expects.
    public_raw = v.public_key.public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )
    public_b64 = _b64url(public_raw)

    return private_b64, public_b64


if __name__ == "__main__":
    priv, pub = generate()
    print("Generated a new VAPID keypair. Add these two lines to your .env:\n")
    print(f"VAPID_PUBLIC_KEY={pub}")
    print(f"VAPID_PRIVATE_KEY={priv}")
    print(f"VAPID_CLAIM_EMAIL=support@icruiseegypt.com   # or leave unset to reuse EMAIL_USERNAME")
    print("\nThen restart the backend. Do NOT regenerate these later — see the")
    print("module docstring for why that would break every existing subscriber.")
