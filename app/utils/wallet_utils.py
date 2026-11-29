"""
Wallet utility helpers for iCruise Egypt.
"""

import random
from datetime import datetime


def format_wallet_number(user_id: int) -> str:
    """Format a stable wallet display number from user_id (one wallet per user)."""
    return f"WLT-{user_id:06d}"


def generate_wallet_transaction_reference() -> str:
    """Generate a unique wallet transaction reference. Format: TXN-202606040001."""
    datestamp = datetime.utcnow().strftime("%Y%m%d")
    suffix = f"{random.randint(0, 999999):06d}"
    return f"TXN-{datestamp}{suffix}"


def generate_refund_reference() -> str:
    """Generate a unique refund reference. Format: REF-202606040001."""
    datestamp = datetime.utcnow().strftime("%Y%m%d")
    suffix = f"{random.randint(0, 999999):06d}"
    return f"REF-{datestamp}{suffix}"
