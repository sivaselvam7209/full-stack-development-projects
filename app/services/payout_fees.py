"""
Payout fees deducted from a partner's share before it is sent — the
provider's own published charges, not iCruise's (iCruise pays them to the
provider, so the partner receives the share minus them).

  Stripe (Connect, US platform)
    payout fee        0.25% + $0.25 per payout
    cross-border fee  by the partner's country (CROSS_BORDER, e.g. India 0.75%)
    conversion        1% when paid out in another currency (0.5% for EUR / GBP)
  Manual Pay          nothing deducted (the admin's own bank transfer)

Sources: stripe.com/connect/pricing, docs.stripe.com/global-payouts/pricing.
Stripe changes prices — update here.
"""
from typing import Optional

STRIPE_PAYOUT_PERCENT = 0.25
STRIPE_PAYOUT_FIXED = 0.25
# Stripe cross-border fee (% of the payout) by the partner's country; others 1%
CROSS_BORDER = {
    "US": 0.0, "CA": 0.25, "GB": 0.25, "MX": 0.25, "CH": 0.25, "NO": 0.25, "SE": 0.25, "IS": 0.25, "LI": 0.25,
    "CZ": 0.25, "HU": 0.25, "AT": 0.25, "BE": 0.25, "BG": 0.25, "HR": 0.25, "CY": 0.25, "EE": 0.25, "FI": 0.25,
    "FR": 0.25, "DE": 0.25, "GR": 0.25, "IE": 0.25, "IT": 0.25, "LV": 0.25, "LT": 0.25, "LU": 0.25, "MT": 0.25,
    "NL": 0.25, "PT": 0.25, "SK": 0.25, "SI": 0.25, "ES": 0.25,
    "DK": 0.5, "PL": 0.5, "HK": 0.5, "ID": 0.5, "IL": 0.5, "JM": 0.5, "MA": 0.5, "NZ": 0.5, "SG": 0.5,
    "ZA": 0.5, "TH": 0.5, "TT": 0.5, "TN": 0.5,
    "IN": 0.75, "KE": 0.75, "RO": 0.75, "TR": 0.75,
    "PE": 1.25,
}
DEFAULT_CROSS_BORDER = 1.0
LOW_FX = {"USD", "EUR", "GBP"}


def _money(value: float) -> float:
    return round(value + 1e-9, 2)


def estimate(provider: Optional[str], country: Optional[str], currency: Optional[str], amount: float) -> dict:
    """The fees a payout of `amount` USD would carry, and what the partner receives."""
    amount = _money(max(float(amount or 0), 0))
    country = (country or "").upper()
    currency = (currency or "USD").upper()
    lines = []
    if provider == "stripe" and amount > 0:
        lines.append({"label": f"Stripe payout fee ({STRIPE_PAYOUT_PERCENT:g}% + ${STRIPE_PAYOUT_FIXED:.2f})",
                      "amount": _money(amount * STRIPE_PAYOUT_PERCENT / 100 + STRIPE_PAYOUT_FIXED)})
        cross = CROSS_BORDER.get(country, DEFAULT_CROSS_BORDER)
        if cross:
            lines.append({"label": f"Stripe cross-border fee — {country or 'abroad'} ({cross:g}%)",
                          "amount": _money(amount * cross / 100)})
        if currency != "USD":
            fx = 0.5 if currency in LOW_FX else 1.0
            lines.append({"label": f"Stripe currency conversion USD → {currency} ({fx:g}%)",
                          "amount": _money(amount * fx / 100)})
    total = _money(sum(line["amount"] for line in lines))
    total = min(total, amount)
    return {
        "provider": provider or "manual",
        "lines": lines,
        "total": total,
        "net": _money(amount - total),
    }
