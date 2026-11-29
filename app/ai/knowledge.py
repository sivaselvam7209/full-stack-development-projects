"""Allowlisted, read-only public knowledge. Never import application startup.

Sources: active FAQs (English / Arabic), the cruises travelers can see on
Explore (active, not deleted, with a sailing to book or one under way), and the
administrator-managed policy files in rag_documents/. Bookings, payments,
travelers and sessions are never read.
"""
import hashlib
import json
import re
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path
from types import SimpleNamespace
from sqlalchemy import text, bindparam, create_engine
from sqlalchemy.engine import make_url


@lru_cache(maxsize=1)
def source_engine(url):
    """A dedicated read-only PostgreSQL pool with bounded connection/query time."""
    if make_url(url).get_backend_name() != "postgresql":
        raise ValueError("RAG source connection must use PostgreSQL")
    return create_engine(
        url, pool_size=1, max_overflow=0, pool_timeout=5, pool_pre_ping=True,
        connect_args={"connect_timeout": 5,
                      "options": "-c statement_timeout=5000 -c default_transaction_read_only=on"},
    )


@dataclass(frozen=True)
class Document:
    key: str
    title: str
    language: str
    text: str

    @property
    def digest(self):
        content = json.dumps([self.key, self.title, self.language, self.text], ensure_ascii=False)
        return hashlib.sha256(content.encode("utf-8")).hexdigest()


def _rows(db, sql, ids=None):
    statement = text(sql)
    if ids is not None:
        statement = statement.bindparams(bindparam("ids", expanding=True))
    return db.execute(statement, {"ids": ids} if ids is not None else {}).mappings()


def _as_date(value):
    if isinstance(value, date) or value is None:
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _names(raw):
    """A stored ports list (JSON array, or older comma-separated text)."""
    try:
        value = json.loads(raw) if isinstance(raw, str) else raw
    except ValueError:
        value = None
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    return [part.strip() for part in str(raw or "").split(",") if part.strip()]


def _itinerary(raw):
    """'Port: programme, programme' per stop — current stops or older legs."""
    try:
        items = json.loads(raw) if raw else []
    except ValueError:
        return []
    lines = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        if "port" in item:
            stops = [(item.get("port"), item.get("programs") or item.get("programmes"))]
        else:
            stops = [(item.get("start_port") or item.get("startingPort"), item.get("start_programs") or item.get("program1")),
                     (item.get("dest_port") or item.get("destinationPort"), item.get("dest_programs") or item.get("program2"))]
        for port, programs in stops:
            port = str(port or "").strip()
            if isinstance(programs, str):
                programs = re.split(r"[,\n]", programs)
            programs = [str(p).strip() for p in (programs or []) if str(p).strip()]
            if port:
                lines.append(f"{port}: {', '.join(programs)}" if programs else port)
    return lines


def _cruise_documents(row):
    """The cruise as travelers see it — or nothing when no sailing is open for
    booking (SeShat never offers one whose booking has closed)."""
    from app.services.cruise_schedule import all_sailings, booking_closes_on, has_bookable_sailing

    schedule = SimpleNamespace(
        sailing_start_date=_as_date(row["sailing_start_date"]),
        sailing_end_date=_as_date(row["sailing_end_date"]),
        next_sailings=row["next_sailings"],
        booking_close_days=row["booking_close_days"],
    )
    if not has_bookable_sailing(schedule):
        return []
    # Each sailing with its own last booking day (one that has left has none)
    today = date.today()

    def _sailing(sailing, closes_label):
        text = f"{sailing[0].isoformat()} to {sailing[1].isoformat()}"
        if sailing[0] > today:
            text += f" ({closes_label} {booking_closes_on(schedule, sailing).isoformat()})"
        return text

    sailings = "; ".join(_sailing(s, "booking closes") for s in all_sailings(schedule))
    sailings_ar = "؛ ".join(_sailing(s, "يغلق الحجز") for s in all_sailings(schedule))
    days = str(row["duration"] or "").strip()
    name = row["cruise_name"] or ""
    ports = _names(row["cruise_port"])
    stops = _itinerary(row["itinerary"])
    route = " → ".join(part for part in (row["starting_point"], row["destination"]) if part)
    lines = [f"Cruise: {name}"]
    if route:
        lines.append(f"Route: {route}")
    if days:
        lines.append(f"Duration: {days} days" if days.isdigit() else f"Duration: {days}")
    if ports:
        lines.append(f"Ports: {', '.join(ports)}")
    if stops:
        lines.append("Itinerary:\n" + "\n".join(f"- {stop}" for stop in stops))
    if sailings:
        lines.append(f"Sailings (start to return): {sailings}")
    lines.append(f"Description: {row['description'] or ''}")
    documents = [Document(f"cruise:{row['id']}:en", name, "en", "\n".join(lines))]
    if row["description_ar"] or row["cruise_name_ar"]:
        name_ar = row["cruise_name_ar"] or name
        ports_ar = _names(row["cruise_port_names_ar"]) or ports
        destination_ar = row["destination_ar"] or row["destination"] or ""
        lines_ar = [f"الرحلة: {name_ar}"]
        if row["starting_point"] or destination_ar:
            lines_ar.append(f"المسار: من {row['starting_point'] or ''} إلى {destination_ar}".strip())
        if days:
            lines_ar.append(f"المدة: {days} أيام" if days.isdigit() else f"المدة: {days}")
        if ports_ar:
            lines_ar.append(f"الموانئ: {'، '.join(ports_ar)}")
        if stops:
            lines_ar.append("البرنامج:\n" + "\n".join(f"- {stop}" for stop in stops))
        if sailings:
            lines_ar.append(f"مواعيد الإبحار (الانطلاق إلى العودة): {sailings_ar}")
        lines_ar.append(f"الوصف: {row['description_ar'] or row['description'] or ''}")
        documents.append(Document(f"cruise:{row['id']}:ar", name_ar, "ar", "\n".join(lines_ar)))
    return documents


def load_documents(db, keys=None):
    """Load all sources for indexing, or just retrieved source IDs for validation.

    Raw SELECTs intentionally avoid the application's model registry; they do
    not perform auto-links, backfills or commits.
    """
    selected = None if keys is None else set(keys)
    documents = []
    for kind in ("faq", "cruise"):
        ids = None
        if selected is not None:
            ids = sorted({int(k.split(":")[1]) for k in selected
                          if k.startswith(kind + ":") and len(k.split(":")) == 3
                          and k.split(":")[1].isdigit()})
            if not ids:
                continue
        if kind == "faq":
            sql = """SELECT id, faq_id, question, answer, question_ar, answer_ar
                     FROM faqs WHERE status = 'Active'"""
            if ids is not None:
                sql += " AND id IN :ids"
            for row in _rows(db, sql, ids):
                for language, suffix in (("en", ""), ("ar", "_ar")):
                    question = (row["question" + suffix] or "").strip()
                    answer = (row["answer" + suffix] or "").strip()
                    if question and answer:
                        documents.append(Document(
                            f"faq:{row['id']}:{language}",
                            f"{row['faq_id']}: {question}", language,
                            f"{question}\n{answer}",
                        ))
        else:
            # The cruises SeShat offers: active and not deleted here, with a
            # sailing still open for booking (checked in _cruise_documents)
            sql = """SELECT c.id, c.cruise_name, c.cruise_name_ar,
                            c.description, c.description_ar, c.destination,
                            c.destination_ar, c.duration, c.cruise_port,
                            c.cruise_port_names_ar, c.starting_point, c.itinerary,
                            c.sailing_start_date, c.sailing_end_date, c.next_sailings,
                            c.booking_close_days
                     FROM cruises c
                     WHERE lower(CAST(c.status AS VARCHAR)) = 'active'
                     AND c.is_deleted = false"""
            if ids is not None:
                sql += " AND c.id IN :ids"
            for row in _rows(db, sql, ids):
                documents.extend(_cruise_documents(row))
    return [d for d in documents if selected is None or d.key in selected]


def load_file_documents(directory, keys=None):
    """Load small, administrator-managed text, PDF and DOCX policy files."""
    root = Path(directory).resolve()
    if not root.is_dir():
        return []
    selected = None if keys is None else set(keys)
    documents = []
    candidates = sorted(path for path in root.rglob("*")
                        if path.is_file() and not path.is_symlink()
                        and path.suffix.lower() in {".txt", ".md", ".pdf", ".docx"})
    if len(candidates) > 100:
        raise ValueError("RAG document directory may contain at most 100 supported files")
    for path in candidates:
        if path.stat().st_size > 20 * 1024 * 1024:
            raise ValueError(f"RAG document exceeds 20 MB: {path.name}")
        relative = path.relative_to(root).as_posix()
        key = f"file:{relative}"
        if selected is not None and key not in selected:
            continue
        if path.suffix.lower() == ".pdf":
            from pypdf import PdfReader
            text_value = "\n\n".join((page.extract_text() or "").strip()
                                      for page in PdfReader(str(path)).pages)
        elif path.suffix.lower() == ".docx":
            # DOCX is a ZIP/XML document, not executable code. Extract only
            # visible body paragraphs and table cell text; ignore images,
            # embedded objects, macros, comments and document metadata.
            from docx import Document as WordDocument
            word_document = WordDocument(str(path))
            parts = [paragraph.text.strip() for paragraph in word_document.paragraphs
                     if paragraph.text.strip()]
            for table in word_document.tables:
                for row in table.rows:
                    cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                    if cells:
                        parts.append("\t".join(cells))
            text_value = "\n\n".join(parts)
        else:
            text_value = path.read_text(encoding="utf-8-sig")
        text_value = text_value.replace("\x00", "").strip()
        if not text_value:
            continue
        language = "ar" if re.search(r"[؀-ۿ]", text_value) else "en"
        documents.append(Document(key, path.stem[:200], language, text_value))
    return documents


def chunks(document, token_count, max_tokens=450, max_chars=1400, overlap=120):
    """Exact character spans, bounded by the actual model tokenizer, not words."""
    start = 0
    while start < len(document.text):
        end = min(start + max_chars, len(document.text))
        while token_count("passage: " + document.text[start:end]) > max_tokens:
            end = start + (end - start) // 2
            if end <= start:
                raise ValueError("Tokenizer cannot fit a source character")
        yield start, end, document.text[start:end]
        if end == len(document.text):
            break
        start = max(start + 1, end - min(overlap, (end - start) // 4))
