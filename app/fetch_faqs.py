# app/fetch_faqs.py
"""Dev helper: hit the traveler FAQ endpoint and print what it returns.

Run from the project root:   python app/fetch_faqs.py
Needs BACKEND_URL in .env, e.g. BACKEND_URL=http://localhost:8000
"""
import os
import sys
from pathlib import Path

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import requests
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

# Base URL comes from .env only — never hardcoded.
BACKEND_URL = os.getenv("BACKEND_URL", "").strip().rstrip("/")
if not BACKEND_URL:
    raise SystemExit("BACKEND_URL is not set. Add BACKEND_URL=... to the .env file.")

url = f"{BACKEND_URL}/traveler/support/faqs"
try:
    response = requests.get(url)
    print("Status Code:", response.status_code)
    print("Response JSON:")
    data = response.json()
    faqs = data.get("faqs", [])
    print(f"Total FAQs: {len(faqs)}")
    for f in faqs[:5]:
        print(f)
except Exception as e:
    print("Error:", e)
