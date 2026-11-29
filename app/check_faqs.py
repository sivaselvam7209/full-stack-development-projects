# app/check_faqs.py
"""Dev helper: print every FAQ and the subset the traveler widget shows.

Run from the project root:   python app/check_faqs.py
"""
import os
import sys

# Project root (the folder holding app/) so "import app.*" resolves no matter
# where this is run from.
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import SessionLocal
from app.repositories.faq_repository import get_all_faqs
from app.services.faq_service import list_active_faqs

db = SessionLocal()
try:
    all_faqs = get_all_faqs(db)
    print("All FAQs:")
    for f in all_faqs:
        print(f"- {f.faq_id} | {f.category} | {f.question} | status: '{f.status}' "
              f"| helpful: {f.helpful_yes or 0} yes / {f.helpful_no or 0} no")

    print("\nActive FAQs via list_active_faqs:")
    active = list_active_faqs(db)
    for f in active.faqs:
        print(f"- {f.faq_id} | {f.category} | {f.question} | status: '{f.status}'")
finally:
    db.close()
