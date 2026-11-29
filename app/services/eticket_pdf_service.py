"""
The full e-ticket PDF, made on the server the moment a booking is confirmed
and kept in media/etickets/pdf/{ticket_id}.pdf until its sailing is over.

Until now the PDF only reached that folder when the traveler opened the
E-Ticket popup (the browser draws it and uploads it) — a traveler who never
opened it left just the QR image and the ticket number behind. Now:

  store_eticket_pdf   on confirmation (notify_booking_status): the ticket
                      record + QR (eticket_api.ensure_eticket_for_booking) and
                      the whole ticket as a PDF — same sections and values as
                      the popup (header, Cruise | Cabin, passengers, Travel
                      Dates & Ports | QR). An existing PDF is never replaced
                      here; the popup's own upload still refreshes it (same
                      file, in the traveler's language).
  delete_completed_sailing_etickets
                      hourly job (main.py): once a sailing has ended, its
                      tickets' PDF and QR files are deleted; the ticket record
                      stays (booking history). Nothing else deletes them.
"""
import logging
import os
import re
from datetime import date, datetime, timedelta
from typing import Optional

logger = logging.getLogger(__name__)

ETICKET_DIR = "media/etickets"
ETICKET_PDF_DIR = os.path.join(ETICKET_DIR, "pdf")

# The popup's look (eticketCanvas.js): a #1565C0 card, translucent white panels
W = 540.0
PAD, GAP, PANEL_PAD, PANEL_R = 20.0, 12.0, 12.0, 10.0
LINE_H, ROW_GAP = 15.0, 4.0
HEADING_H, HEADING_MB = 16.0, 6.0
TABLE_HEAD_H, TABLE_ROW_H, TABLE_ROW_GAP, CELL_PAD = 20.0, 24.0, 4.0, 6.0
PASSENGER_COLS = (0.08, 0.36, 0.12, 0.26, 0.18)
QR_BOX, QR_IMG = 144.0, 120.0
BLUE = (21 / 255, 101 / 255, 192 / 255)
SEAT_LETTERS = "ABCDEFGHJKLMNPQ"

# A TrueType font covers more names than the built-in Helvetica (Latin-1 only)
_FONT_CANDIDATES = (
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/arialbd.ttf"),
    ("/Library/Fonts/Arial.ttf", "/Library/Fonts/Arial Bold.ttf"),
)
_fonts = None


def _font_names():
    global _fonts
    if _fonts is None:
        _fonts = ("Helvetica", "Helvetica-Bold")
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        for regular, bold in _FONT_CANDIDATES:
            if os.path.isfile(regular) and os.path.isfile(bold):
                try:
                    pdfmetrics.registerFont(TTFont("TicketSans", regular))
                    pdfmetrics.registerFont(TTFont("TicketSans-Bold", bold))
                    _fonts = ("TicketSans", "TicketSans-Bold")
                except Exception:
                    logger.info("Couldn't load %s for e-tickets — using Helvetica", regular)
                break
    return _fonts


def _hash(seed: str) -> int:
    """The popup's (hash * 31 + charCode) >>> 0 — same numbers as the screen."""
    h = 0
    for ch in seed:
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return h


def _day(raw) -> Optional[date]:
    if not raw:
        return None
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    from app.services.booking_refund_service import _parse_departure_date
    try:
        return _parse_departure_date(raw)
    except Exception:
        return None


def _long_date(day: Optional[date], raw) -> str:
    if day:
        return f"{day:%B} {day.day}, {day.year}"   # "October 15, 2026", as the popup
    return str(raw) if raw else "—"


def _sailing_end(booking) -> Optional[date]:
    """The day the booking's sailing returns (None: flexible / unknown dates)."""
    end = _day(booking.return_date)
    if end:
        return end
    start = _day(booking.departure_date)
    cruise = getattr(booking, "cruise", None)
    if start and cruise is not None:
        try:
            from app.services.cruise_schedule import all_sailings
            match = next((e for s, e in all_sailings(cruise) if s == start), None)
            if match:
                return match
        except Exception:
            pass
        days = re.search(r"\d+", str(getattr(cruise, "Duration", "") or ""))
        if days:
            return start + timedelta(days=max(int(days.group()) - 1, 0))
    return start


def format_cruise_duration(raw: Optional[str]) -> str:
    """Format cruise duration from configured DB value or text.
    '1' or '1 Day' -> '1 Day'
    '3' or '3 Days' -> '3 Days'
    '5 Nights / 6 Days' -> '5 Nights / 6 Days'
    """
    if not raw:
        return "—"
    text = str(raw).strip()
    if not text:
        return "—"
    text = re.sub(r"^duration:\s*", "", text, flags=re.IGNORECASE).strip()
    if text.isdigit():
        val = int(text)
        return "1 Day" if val == 1 else f"{val} Days"
    m_day = re.fullmatch(r"(\d+)\s*days?", text, re.IGNORECASE)
    if m_day:
        val = int(m_day.group(1))
        return "1 Day" if val == 1 else f"{val} Days"
    m_night = re.fullmatch(r"(\d+)\s*nights?", text, re.IGNORECASE)
    if m_night:
        val = int(m_night.group(1))
        return "1 Night" if val == 1 else f"{val} Nights"
    m_nd = re.fullmatch(r"(\d+)\s*nights?\s*[/,-]\s*(\d+)\s*days?", text, re.IGNORECASE)
    if m_nd:
        n, d = int(m_nd.group(1)), int(m_nd.group(2))
        n_str = "1 Night" if n == 1 else f"{n} Nights"
        d_str = "1 Day" if d == 1 else f"{d} Days"
        return f"{n_str} / {d_str}"
    return text


def ticket_data(db, booking, eticket) -> dict:
    """The ticket's display strings — the popup's fields (ETicket.jsx), in English."""
    from app.services.email_service import EmailService
    from app.utils.ports import parse_ports

    cruise = getattr(booking, "cruise", None)
    if not cruise and getattr(booking, "cruise_id", None):
        from app.models.cruise import Cruise
        cruise = db.query(Cruise).filter(Cruise.id == booking.cruise_id).first()
    ports = parse_ports(cruise.cruisePort) if cruise else []
    cabin_type = booking.cabin_type or "Standard Cabin"
    try:
        from app.services.inventory_service import InventoryService
        codes = list(InventoryService(db).booking_codes(booking.id))
    except Exception:
        codes = []
    cabin_no = ((", ".join(codes[:3]) + (f" +{len(codes) - 3}" if len(codes) > 3 else "")) if codes
                else EmailService._derive_cabin_number(booking.booking_reference, cabin_type))

    # Snapshot-first: use the duration recorded at booking time (duration_text),
    # only fall back to the live cruise setting if no snapshot exists.
    raw_duration = getattr(booking, "duration_text", None) or (getattr(cruise, "Duration", None) if cruise else None)
    if not raw_duration and booking.departure_date and booking.return_date:
        nights = EmailService._compute_nights(booking.departure_date, booking.return_date, None)
        if nights is not None:
            raw_duration = f"{nights} Nights / {nights + 1} Days"
    duration = format_cruise_duration(raw_duration)

    start = _day(booking.departure_date)
    end = _sailing_end(booking)
    flexible = bool(re.search(r"flexible", str(booking.departure_date or ""), re.I))
    departure = "My Dates are Flexible" if flexible else _long_date(start, booking.departure_date)
    returning = "—" if flexible else _long_date(end, booking.return_date)
    if ports:
        departure += f" – {ports[0]}"
        returning += f" – {ports[-1]}"

    seat_row = _hash(f"{booking.booking_reference}-seats") % 40 + 1
    people = sorted(list(getattr(booking, "passengers", None) or []),
                    key=lambda p: (0 if p.is_primary else 1, p.id or 0))
    passengers = [(p.full_name, p.age, p.passport_id_no) for p in people] or \
        [(booking.traveler_name, booking.traveler_age, booking.traveler_passport)]
    rows = [[str(i + 1), name or "—", str(age) if age not in (None, "") else "—", passport or "—",
             codes[i] if i < len(codes) else f"{seat_row}{SEAT_LETTERS[i % len(SEAT_LETTERS)]}"]
            for i, (name, age, passport) in enumerate(passengers)]

    cabin_rows = [("Cabin Type:", cabin_type), ("Cabin No:", cabin_no)]
    if cruise is not None and cruise.Destination:
        cabin_rows.append(("Destination:", cruise.Destination))
    return {
        "title": "E-Ticket",
        "id_lines": [("Booking ID", booking.booking_reference), ("Ticket ID", eticket.ticket_id)],
        "cruise": [("Cruise:", booking.cruise_name or (cruise.cruiseName if cruise else "Your Cruise")),
                   ("Ship:", (cruise.shipName if cruise else None) or "—"),
                   ("Duration:", duration)],
        "cabin": cabin_rows,
        "passengers": rows,
        "dates": [("Departure:", departure), ("Return:", returning)],
        "ports": ports,
        "qr_ref": booking.booking_reference,
    }


def _wrap(text: str, font: str, size: float, width: float) -> list:
    from reportlab.pdfbase.pdfmetrics import stringWidth
    lines, line = [], ""
    for word in str(text).split(" "):
        candidate = f"{line} {word}".strip()
        if stringWidth(candidate, font, size) <= width or not line:
            line = candidate
        else:
            lines.append(line)
            line = word
        while stringWidth(line, font, size) > width and len(line) > 1:   # one very long word
            cut = len(line) - 1
            while cut > 1 and stringWidth(line[:cut], font, size) > width:
                cut -= 1
            lines.append(line[:cut])
            line = line[cut:]
    lines.append(line)
    return lines


def _ellipsize(text: str, font: str, size: float, width: float) -> str:
    from reportlab.pdfbase.pdfmetrics import stringWidth
    text = str(text)
    if stringWidth(text, font, size) <= width:
        return text
    while text and stringWidth(text + "…", font, size) > width:
        text = text[:-1]
    return text + "…"


def render_pdf(data: dict, qr_png: Optional[bytes], out) -> None:
    """Draw the ticket (the popup's layout) into a one-page PDF (out: a path or
    a file object); qr_png: the QR image's bytes."""
    import io
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfgen import canvas as pdf_canvas

    regular, bold = _font_names()
    col_w = (W - PAD * 2 - GAP) / 2
    content_w = col_w - PANEL_PAD * 2
    full_w = W - PAD * 2

    def panel_lines(rows):
        laid = [(label, _wrap(value, bold, 11, content_w - _label_w(label) - 4)) for label, value in rows]
        height = PANEL_PAD * 2 + sum(len(v) * LINE_H for _, v in laid) + ROW_GAP * (len(laid) - 1)
        return laid, height

    def _label_w(label):
        from reportlab.pdfbase.pdfmetrics import stringWidth
        return stringWidth(label, regular, 11)

    cruise_l, cruise_h = panel_lines(data["cruise"])
    cabin_l, cabin_h = panel_lines(data["cabin"])
    dates_l, dates_h = panel_lines(data["dates"])
    ports = data["ports"]
    ports_extra = (8 + LINE_H + 6 + ((len(ports) + 1) // 2) * 14) if ports else 0
    row1_panel = max(cruise_h, cabin_h)
    table_h = TABLE_HEAD_H + len(data["passengers"]) * (TABLE_ROW_H + TABLE_ROW_GAP)
    qr_min = PANEL_PAD * 2 + QR_BOX + 8 + 12 + 4 + 12
    row2_panel = max(dates_h + ports_extra, qr_min)
    section = HEADING_H + HEADING_MB
    header = 32 + 8 + len(data["id_lines"]) * 18 + 12 + 1 + 12
    total_h = PAD + header + section + row1_panel + GAP + section + table_h + GAP + section + row2_panel + PAD

    c = pdf_canvas.Canvas(out, pagesize=(W, total_h))
    c.setTitle(f"E-Ticket {data['qr_ref']}")

    def Y(top):   # top-down coordinates → the PDF's bottom-up ones
        return total_h - top

    def white(alpha=1.0):
        c.setFillColorRGB(1, 1, 1, alpha=alpha)

    def box(x, top, w, h, r, alpha):
        white(alpha)
        c.roundRect(x, Y(top + h), w, h, r, stroke=0, fill=1)

    def heading(x, top, text):
        white()
        c.setFont(bold, 12)
        c.drawString(x, Y(top + 12), text)

    def panel(x, top, h, laid):
        box(x, top, col_w, h, PANEL_R, 0.12)
        y = top + PANEL_PAD
        for label, value_lines in laid:
            white(0.8)
            c.setFont(regular, 11)
            c.drawString(x + PANEL_PAD, Y(y + 11), label)
            white()
            c.setFont(bold, 11)
            for line in value_lines:
                c.drawString(x + PANEL_PAD + _label_w(label) + 4, Y(y + 11), line)
                y += LINE_H
            y += ROW_GAP
        return y

    c.setFillColorRGB(*BLUE)
    c.rect(0, 0, W, total_h, stroke=0, fill=1)

    # header: tile + title, then the IDs centred, a divider
    top = PAD
    box(PAD, top, 32, 32, 8, 0.2)
    c.setStrokeColorRGB(1, 1, 1)   # a small ticket: outline + perforation
    c.setLineWidth(1.4)
    c.roundRect(PAD + 7, Y(top + 22), 18, 12, 2, stroke=1, fill=0)
    c.setDash(1.5, 1.5)
    c.line(PAD + 19, Y(top + 11), PAD + 19, Y(top + 21))
    c.setDash()
    white()
    c.setFont(bold, 22)
    c.drawString(PAD + 40, Y(top + 24), data["title"])
    top += 32 + 8
    for label, value in data["id_lines"]:
        from reportlab.pdfbase.pdfmetrics import stringWidth
        text_l, text_v = f"{label}: ", str(value)
        width = stringWidth(text_l, regular, 13) + stringWidth(text_v, bold, 13)
        x = (W - width) / 2
        white(0.9)
        c.setFont(regular, 13)
        c.drawString(x, Y(top + 13), text_l)
        white()
        c.setFont(bold, 13)
        c.drawString(x + stringWidth(text_l, regular, 13), Y(top + 13), text_v)
        top += 18
    top += 12
    c.setStrokeColorRGB(1, 1, 1, alpha=0.25)
    c.setLineWidth(1)
    c.line(PAD, Y(top), W - PAD, Y(top))
    top += 1 + 12

    left_x, right_x = PAD, PAD + col_w + GAP

    # row 1: Cruise | Cabin
    heading(left_x, top, "Cruise Details")
    panel(left_x, top + section, row1_panel, cruise_l)
    heading(right_x, top, "Cabin Details")
    panel(right_x, top + section, row1_panel, cabin_l)
    top += section + row1_panel + GAP

    # passengers, full width
    heading(PAD, top, "Passenger Details")
    widths = [full_w * f for f in PASSENGER_COLS]
    xs = [PAD + sum(widths[:i]) for i in range(len(widths))]
    head_top = top + section
    white(0.8)
    c.setFont(bold, 10)
    for i, label in enumerate(["", "Name", "Age", "Passport ID", "Seat"]):
        c.drawString(xs[i] + CELL_PAD, Y(head_top + 13), label)
    c.setStrokeColorRGB(1, 1, 1, alpha=0.25)
    c.line(PAD, Y(head_top + TABLE_HEAD_H - 2), PAD + full_w, Y(head_top + TABLE_HEAD_H - 2))
    row_top = head_top + TABLE_HEAD_H + TABLE_ROW_GAP
    for cells in data["passengers"]:
        box(PAD, row_top, full_w, TABLE_ROW_H, 6, 0.08)
        white()
        for i, cell in enumerate(cells):
            font = bold if i == 1 else regular
            c.setFont(font, 11)
            c.drawString(xs[i] + CELL_PAD, Y(row_top + 16), _ellipsize(cell, font, 11, widths[i] - CELL_PAD * 2))
        row_top += TABLE_ROW_H + TABLE_ROW_GAP
    top += section + table_h + GAP

    # row 2: Travel Dates & Ports | QR
    heading(left_x, top, "Travel Dates & Ports")
    panel_top = top + section
    panel(left_x, panel_top, row2_panel, dates_l)
    if ports:
        py = panel_top + dates_h - PANEL_PAD + 8
        white(0.8)
        c.setFont(bold, 11)
        c.drawCentredString(left_x + col_w / 2, Y(py + 11), "Ports Covered:")
        py += LINE_H + 6
        half = (content_w - 12) / 2
        for i, port in enumerate(ports):
            x = left_x + PANEL_PAD + (i % 2) * (half + 12)
            y = py + (i // 2) * 14
            white(0.7)
            c.circle(x + 3, Y(y + 7), 2.2, stroke=0, fill=1)
            white(0.9)
            c.setFont(regular, 10)
            c.drawString(x + 10, Y(y + 10.5), _ellipsize(port, regular, 10, half - 12))

    heading(right_x, top, "QR Code")
    box(right_x, panel_top, col_w, row2_panel, PANEL_R, 0.12)
    qy = panel_top + max(PANEL_PAD, (row2_panel - (QR_BOX + 8 + 12 + 4 + 12)) / 2)
    bx = right_x + (col_w - QR_BOX) / 2
    box(bx, qy, QR_BOX, QR_BOX, 10, 1.0)
    if qr_png:
        off = (QR_BOX - QR_IMG) / 2
        c.drawImage(ImageReader(io.BytesIO(qr_png)), bx + off, Y(qy + off + QR_IMG), QR_IMG, QR_IMG, mask="auto")
    qy += QR_BOX + 8
    white(0.7)
    c.setFont(regular, 10)
    c.drawCentredString(right_x + col_w / 2, Y(qy + 10), "Scan at boarding")
    qy += 12 + 4
    white(0.85)
    c.setFont("Courier-Bold", 10)
    c.drawCentredString(right_x + col_w / 2, Y(qy + 10), str(data["qr_ref"]))

    c.showPage()
    c.save()


def store_eticket_pdf(db, booking) -> Optional[str]:
    """The booking's whole e-ticket as a PDF in media/etickets/pdf/ — made once,
    when it's confirmed; an existing file is kept. Best-effort: never raises."""
    try:
        import io
        from app.api.eticket_api import ensure_eticket_for_booking
        from app.services import storage

        eticket = ensure_eticket_for_booking(db, booking)
        path = os.path.join(ETICKET_PDF_DIR, f"{eticket.ticket_id}.pdf")
        pdf = io.BytesIO()
        from app.api.eticket_api import qr_png
        render_pdf(ticket_data(db, booking, eticket), qr_png(eticket.ticket_id), pdf)   # QR drawn, not stored
        storage.save(path, pdf.getvalue(), "application/pdf")   # disk or S3, never half-written
        logger.info("E-ticket PDF stored for %s: %s", booking.booking_reference, path)
        if eticket.pdf_path != path:
            eticket.pdf_path = path
            db.commit()
        return path
    except Exception:
        logger.exception("Couldn't store the e-ticket PDF for %s", getattr(booking, "booking_reference", "?"))
        try:
            db.rollback()
        except Exception:
            pass
        return None


def remove_stored_qr_images() -> int:
    """QR images are drawn when shown now — delete the *_qr.png files saved
    under media/etickets/ before (disk or bucket); the PDFs stay."""
    from app.services import storage
    removed = 0
    for key in storage.list_keys("media/etickets/"):
        if key.endswith("_qr.png") and storage.delete(key):
            removed += 1
    return removed


def delete_completed_sailing_etickets(db, today: Optional[date] = None) -> int:
    """Delete the PDF and QR files of tickets whose sailing has ended — from the
    day after it returns (and never on the day a ticket was made, so a test
    booking on past dates is still there to look at). The ticket record stays."""
    from app.models.eticket import ETicket
    from app.services import storage

    today = today or date.today()
    removed = 0
    tickets = db.query(ETicket).filter((ETicket.pdf_path.isnot(None)) | (ETicket.qr_code_path.isnot(None))).all()
    for ticket in tickets:
        booking = ticket.booking
        end = _sailing_end(booking) if booking else None
        made = _day(ticket.created_at)
        if not end or end >= today or (made and made >= today):
            continue
        for path in (ticket.pdf_path, ticket.qr_code_path):
            if path:
                try:
                    storage.delete(path)   # disk or S3
                except Exception:
                    logger.warning("Couldn't delete e-ticket file %s", path)
                    continue
        ticket.pdf_path = None
        ticket.qr_code_path = None
        removed += 1
    if removed:
        db.commit()
    return removed
