import io
import os
import re
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.booking import Booking
from app.models.eticket import ETicket
from app.core.dependencies import require_login
from app.core.config import settings

router = APIRouter(prefix="/etickets", tags=["E-Tickets"])

ETICKET_DIR     = "media/etickets"
ETICKET_PDF_DIR = os.path.join(ETICKET_DIR, "pdf")

# Create the folder structure once at startup — avoids race conditions on
# the first upload after a fresh deployment.
os.makedirs(ETICKET_PDF_DIR, exist_ok=True)


def _eticket_pdf_url(ticket_id: str) -> str:
    """Public, phone-scannable URL of the ticket's stored PDF.

    Built on FRONTEND_URL because that is the address reachable from outside
    (nginx forwards /api/ to the backend unstripped in both local compose and
    the AWS deployment). The filename is deterministic ({ticket_id}.pdf), so
    the URL is valid the moment the frontend's auto-upload lands the PDF —
    which happens seconds after the ticket is first shown, long before anyone
    can physically scan it at boarding.
    """
    base = settings.FRONTEND_URL.rstrip("/")
    return f"{base}/api/media/etickets/pdf/{ticket_id}.pdf"


def qr_png(ticket_id: str) -> Optional[bytes]:
    """The ticket's QR as PNG bytes, drawn when asked — never stored: only the
    PDF is kept in media/etickets/. The QR encodes the stored PDF's public URL,
    so scanning it opens the exact same e-ticket the traveler downloaded. None
    when the QR library is missing."""
    try:
        import qrcode as _qrcode
        qr = _qrcode.QRCode(box_size=10, border=4)
        qr.add_data(_eticket_pdf_url(ticket_id))
        qr.make(fit=True)
        png = io.BytesIO()
        qr.make_image(fill_color="black", back_color="white").save(png, format="PNG")
        return png.getvalue()
    except Exception:
        return None


def _qr_path(ticket_id: str) -> str:
    """Where the ticket's QR is served from (/api/media/etickets/<id>_qr.png —
    drawn on request by eticket_qr_image); no file is written there."""
    return os.path.join(ETICKET_DIR, f"{ticket_id}_qr.png")


# The QR image's URL, answered by drawing it (registered in main.py ahead of
# the /api/media files, so it takes the URL the stored PNGs used to have)
qr_router = APIRouter()


@qr_router.get("/api/media/etickets/{filename}", include_in_schema=False)
def eticket_qr_image(filename: str, db: Session = Depends(get_db)):
    match = re.fullmatch(r"(ET-[A-Za-z0-9]{1,40})_qr\.png", filename)
    if not match or not db.query(ETicket.id).filter(ETicket.ticket_id == match.group(1)).first():
        raise HTTPException(status_code=404, detail="Not Found")
    png = qr_png(match.group(1))
    if png is None:
        raise HTTPException(status_code=404, detail="Not Found")
    return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


def ensure_eticket_for_booking(db: Session, booking: Booking) -> ETicket:
    """Return the booking's e-ticket, creating the record if it doesn't exist
    yet. Shared by the generate endpoint and the e-ticket email so both use the
    same ticket_id / QR code (the QR is drawn when shown — no file)."""
    existing = db.query(ETicket).filter(ETicket.booking_id == booking.id).first()
    if existing:
        # Tickets whose QR was never set (the QR lib failed) or was cleared heal here
        qr_path = _qr_path(existing.ticket_id) if qr_png(existing.ticket_id) else None
        if qr_path and existing.qr_code_path != qr_path:
            existing.qr_code_path = qr_path
            db.commit()
            db.refresh(existing)
        return existing

    ticket_id = f"ET-{uuid.uuid4().hex[:8].upper()}"
    qr_path = _qr_path(ticket_id) if qr_png(ticket_id) else None

    eticket = ETicket(
        ticket_id    = ticket_id,
        qr_code_path = qr_path,
        pdf_path     = None,
        booking_id   = booking.id,
    )
    db.add(eticket)
    db.commit()
    db.refresh(eticket)
    return eticket


@router.post("/generate/{booking_reference}")
def generate_eticket(
    booking_reference: str,
    db: Session = Depends(get_db),
    _user=Depends(require_login),
):
    """Generate an e-ticket for a confirmed booking (idempotent — returns existing if already created)."""
    booking = db.query(Booking).filter(
        func.upper(Booking.booking_reference) == booking_reference.upper().strip()
    ).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    eticket = ensure_eticket_for_booking(db, booking)
    qr_url = (
        f"/api/media/etickets/{os.path.basename(eticket.qr_code_path)}"
        if eticket.qr_code_path else None
    )
    pdf_url = (
        f"/api/media/etickets/pdf/{os.path.basename(eticket.pdf_path)}"
        if eticket.pdf_path else None
    )
    cruise = booking.cruise
    if not cruise and booking.cruise_id:
        from app.models.cruise import Cruise
        cruise = db.query(Cruise).filter(Cruise.id == booking.cruise_id).first()
    from app.services.eticket_pdf_service import format_cruise_duration
    raw_dur = getattr(booking, "duration_text", None) or (cruise.Duration if cruise else None)
    formatted_dur = format_cruise_duration(raw_dur) if raw_dur else None

    return {
        "ticket_id":         eticket.ticket_id,
        "qr_code_url":       qr_url,
        "pdf_url":           pdf_url,
        "booking_reference": booking_reference.upper().strip(),
        "duration":          formatted_dur,
        "cruise_duration":   formatted_dur,
    }


@router.post("/upload-pdf/{booking_reference}")
async def upload_eticket_pdf(
    booking_reference: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _user=Depends(require_login),
):
    """Auto-save the client-rendered E-Ticket PDF to media/etickets/pdf/.

    Called automatically by the frontend 1 second after the E-Ticket modal
    opens (regardless of HTTP/HTTPS context), so every confirmed booking's
    PDF is persisted without the user needing to click Download.
    Also used as the URL-fallback source for WhatsApp/Teams sharing.
    Idempotent — safe to call multiple times for the same booking.
    """
    if file.content_type not in ("application/pdf", "application/octet-stream"):
        raise HTTPException(status_code=400, detail="File must be a PDF")

    booking = db.query(Booking).filter(
        func.upper(Booking.booking_reference) == booking_reference.upper().strip()
    ).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    eticket = db.query(ETicket).filter(ETicket.booking_id == booking.id).first()
    if not eticket:
        raise HTTPException(status_code=404, detail="E-ticket not found. Generate one first via POST /etickets/generate/{ref}")

    contents = await file.read()
    if len(contents) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="PDF too large (max 5 MB)")

    # ETICKET_PDF_DIR is pre-created at module load — no makedirs needed here
    pdf_filename = f"{eticket.ticket_id}.pdf"
    pdf_path     = os.path.join(ETICKET_PDF_DIR, pdf_filename)

    from app.services import storage
    storage.save(pdf_path, contents, "application/pdf")   # disk or S3 (the same file the server made)

    eticket.pdf_path = pdf_path
    db.commit()

    return {"pdf_url": f"/api/media/etickets/pdf/{pdf_filename}"}


@router.get("/by-booking/{booking_reference}")
def get_eticket_by_booking(
    booking_reference: str,
    db: Session = Depends(get_db),
    _user=Depends(require_login),
):
    """Fetch e-ticket details for a given booking reference."""
    booking = db.query(Booking).filter(
        func.upper(Booking.booking_reference) == booking_reference.upper().strip()
    ).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    eticket = db.query(ETicket).filter(ETicket.booking_id == booking.id).first()
    if not eticket:
        raise HTTPException(
            status_code=404,
            detail="E-ticket not found. Please generate one first.",
        )

    qr_url = (
        f"/api/media/etickets/{os.path.basename(eticket.qr_code_path)}"
        if eticket.qr_code_path else None
    )
    pdf_url = (
        f"/api/media/etickets/pdf/{os.path.basename(eticket.pdf_path)}"
        if eticket.pdf_path else None
    )
    cruise = booking.cruise
    if not cruise and booking.cruise_id:
        from app.models.cruise import Cruise
        cruise = db.query(Cruise).filter(Cruise.id == booking.cruise_id).first()
    from app.services.eticket_pdf_service import format_cruise_duration
    raw_dur = getattr(booking, "duration_text", None) or (cruise.Duration if cruise else None)
    formatted_dur = format_cruise_duration(raw_dur) if raw_dur else None

    return {
        "ticket_id":         eticket.ticket_id,
        "qr_code_url":       qr_url,
        "pdf_url":           pdf_url,
        "booking_reference": booking_reference.upper().strip(),
        "created_at":        str(eticket.created_at),
        "duration":          formatted_dur,
        "cruise_duration":   formatted_dur,
    }
