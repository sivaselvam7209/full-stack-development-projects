import os
import sys

# Add project root to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.session import SessionLocal
from app.models.booking import Booking
from app.models.eticket import ETicket
from app.services.pdf_service import generate_eticket_pdf
from app.api.eticket_api import ETICKET_DIR

def backfill():
    db = SessionLocal()
    tickets = db.query(ETicket).all()
    pdf_dir = os.path.join(ETICKET_DIR, "pdf")
    os.makedirs(pdf_dir, exist_ok=True)

    print(f"Found {len(tickets)} tickets missing PDFs. Generating...")
    for et in tickets:
        booking = db.query(Booking).filter(Booking.id == et.booking_id).first()
        if booking:
            pdf_filename = f"{et.ticket_id}.pdf"
            pdf_path = os.path.join(pdf_dir, pdf_filename)
            try:
                generate_eticket_pdf(booking, et.ticket_id, et.qr_code_path, pdf_path)
                et.pdf_path = pdf_path
                db.commit()
                print(f"Generated PDF for {et.ticket_id}")
            except Exception as e:
                print(f"Failed for {et.ticket_id}: {e}")
                db.rollback()

if __name__ == "__main__":
    backfill()
