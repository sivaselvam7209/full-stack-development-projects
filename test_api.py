import os
import requests
import json
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

# Backend base URL comes from .env only, e.g. BACKEND_URL=http://localhost:8000
BACKEND_URL = os.getenv("BACKEND_URL", "").strip().rstrip("/")
if not BACKEND_URL:
    raise SystemExit("BACKEND_URL is not set. Add BACKEND_URL=... to the .env file.")


def test_api():
    # Login to get session cookie
    print("Logging in...")
    res = requests.post(
        f"{BACKEND_URL}/api/auth/login",
        json={"email": "test@example.com", "password": "your-test-password"}
    )
    if not res.ok:
        print("Login failed:", res.text)
        return
    
    cookies = res.cookies
    print("Login ok")
    
    # Try verify-topup
    print("Verifying topup...")
    payload = {
        "session_id": "cs_test_a1mU7my4hbUjDtHLcy03ebKY81k9Bgly2U7Gwk3sMijqtZNIIfR29c9hjx",
        "booking_reference": "TOPUP-1D9D8450"
    }
    res = requests.post(
        f"{BACKEND_URL}/api/payments/stripe/verify-topup",
        json=payload,
        cookies=cookies
    )
    print("Status code:", res.status_code)
    print("Response:", res.text)

if __name__ == "__main__":
    test_api()
