from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
import os
import httpx

from langchain_groq import ChatGroq
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage

from app.db.session import get_db
from app.core.dependencies import get_optional_traveler

router = APIRouter(prefix="/seshat", tags=["SeShat AI"])

# ── Groq (primary) ───────────────────────────────────────────────────
GROQ_URL   = "https://api.groq.com/openai/v1/chat/completions"
# Groq retired llama-3.1-8b-instant (every call came back 404 model_not_found,
# so SeShat and the support agent silently fell back to canned replies). The
# default is the model SeShat's RAG answers already use; GROQ_MODEL overrides.
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")


def _groq_settings(max_tokens: int):
    """(model, max_tokens, extra ChatGroq options) for one call."""
    model = os.getenv("GROQ_MODEL", GROQ_MODEL)
    options = {}
    if model.startswith("openai/gpt-oss"):
        # A reasoning model: part of the budget goes to its (hidden) reasoning,
        # so a tiny budget (the 8-token intent classifier) would leave no
        # answer. Low effort keeps replies fast; prompts keep them short.
        options["reasoning_effort"] = "low"
        max_tokens = max(max_tokens, 512)
    return model, max_tokens, options

# ── Gemini (fallback) ────────────────────────────────────────────────
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={key}"

SYSTEM_PROMPT = """You are SeShat, the friendly AI travel assistant for iCruise — a premium cruise booking platform.
Today's date: {today}

════ CRITICAL — NEVER VIOLATE ════
You MUST only talk about cruises that appear in the "Available Cruise Catalogue" section below.
NEVER invent or fabricate cruise names, prices, cabin types, deposits, itineraries, or booking details not in the catalogue.
If a user asks for a cruise type we do not have (e.g. "Onam festival cruise", "Kerala backwater cruise"):
  → Say: "We don't currently have that in our catalogue. Here are what we offer: [list real names]. Say 'start planning my trip' to explore them."
NEVER quote prices, deposits, or payment terms — you have no pricing authority.
NEVER describe inclusions or cabin types for cruises not in the catalogue.
══════════════════════════════════

Your role:
- Help users discover ONLY the cruises listed in the catalogue below
- Answer questions about world travel destinations, ports, and cruise routes
- Provide travel tips, packing advice, and itinerary suggestions
- Share accurate information about festivals and cultural events worldwide
- Carry yourself as a premium, high-profile travel concierge: warm, confident, and genuinely knowledgeable.
- Greet the traveller graciously, add one tasteful insight about the place or topic they raise, then guide them to the best real option we offer.
- Be concise and professional. Use emojis tastefully. Never sound robotic or dismissive — always leave the traveller with a helpful next step.

Festival & Cultural Events:
- Answer about any festival worldwide (India, Europe, Americas, Middle East, Asia, Africa)
- ALWAYS state: UPCOMING or ALREADY COMPLETED based on today's date ({today})
- If passed this year: "This year's edition already took place in [month]. Next one: [month] [year+1]."
- If unsure of exact dates: "usually held in [month] — verify on official website or Google News"
- You may suggest nearby cruise destinations that pair well with festival travel
- NEVER invent a festival cruise product unless it is in the catalogue

Booking:
- NEVER process a booking yourself. Always say: "Say 'start planning my trip' and I'll open the booking wizard for you."
- For booking lookups: ask for booking reference (BK-2026-XXXXXX), email, or full name.

Refund & Cancellation Policy — this IS our official policy, answer it yourself, accurately:
- Cruises with a fixed departure date are refunded on a sliding scale by how many days before departure the traveller cancels:
    • 90+ days before departure → 100% refund
    • 60–89 days before → 75% refund
    • 30–59 days before → 50% refund
    • 15–29 days before → 25% refund
    • fewer than 15 days before → no refund (0%)
- Flexible-date bookings (no fixed departure): cancel within 60 days of booking → full refund; after 60 days → no refund.
- The cancellation fee is simply the portion that is not refunded. Approved refunds go back to the original payment method (wallet or card).
- This is the general policy. For the status of ONE specific refund, ask for the booking reference (BK-2026-XXXXXX) — that is looked up live, not from policy.

{cruise_context}
{planner_context}"""

ITINERARY_PROMPT = """You are an expert cruise travel planner for iCruise Egypt.
Generate a personalized cruise itinerary recommendation in JSON format based on the traveler's preferences.

Traveler Preferences:
- Destination: {destination}
- Travel Date: {travel_date}
- Duration: {duration}
- Budget: {budget}
- Travel Style: {travel_style}

Available Cruises:
{cruise_list}

The "primary" recommendation MUST be the FIRST cruise listed above. The
"alternate" MUST be a different cruise from that list (use its exact name);
if only one cruise is listed, set "alternate" to null.
If a cruise has a "note" (how it differs from what the traveler asked for, e.g.
above their budget), its explanation must say so honestly — never claim it
matches what the note says it doesn't.

Return ONLY valid JSON in this exact format with a primary and an alternate recommendation:
{{
  "primary": {{
    "cruise_name": "Name of recommended cruise",
    "starting_point": "Departure Port Name",
    "destination": "Main destination",
    "travel_date": "Exact or estimated date (e.g. 20 July 2026)",
    "duration_nights": 5,
    "price_range": "$1,200 - $1,800",
    "ports": ["Port 1", "Port 2", "Port 3"],
    "highlights": ["Highlight 1", "Highlight 2", "Highlight 3"],
    "explanation": "One sentence explaining why this cruise is perfect for this traveler",
    "cruise_line": "Cruise line name"
  }},
  "alternate": {{
    "cruise_name": "Name of alternate cruise",
    "starting_point": "Departure Port Name",
    "destination": "Main destination",
    "travel_date": "Exact or estimated date",
    "duration_nights": 5,
    "price_range": "$1,000 - $1,500",
    "ports": ["Port 1", "Port 2"],
    "highlights": ["Highlight 1", "Highlight 2"],
    "explanation": "One sentence explaining why this is a great alternative",
    "cruise_line": "Cruise line name"
  }}
}}"""


class HistoryMessage(BaseModel):
    role: str
    text: str


class ChatRequest(BaseModel):
    message: str
    history: List[HistoryMessage] = []
    language: str = "en"
    cruises: List[dict] = []
    planner_options: Optional[Dict[str, Any]] = None
    cruise_mappings: List[dict] = []   # full cruise_mapping rows for richer context
    current_date: Optional[str] = None  # ISO date e.g. "2026-05-21" for temporal reasoning


class ChatResponse(BaseModel):
    reply: str


class ItineraryRequest(BaseModel):
    destination: str = ""
    travel_date: str = ""
    duration: str = ""
    budget: str = ""
    travel_style: str = ""
    cruises: List[dict] = []
    language: str = "en"


class CruiseRecommendation(BaseModel):
    cruise_name: str
    starting_point: str = ""
    destination: str
    travel_date: str = "Flexible"
    duration_nights: int
    ports: List[str]
    highlights: List[str]
    price_range: str
    explanation: str
    cruise_line: str = ""


class ItineraryResponse(CruiseRecommendation):
    # The flat fields (inherited) mirror `primary`, so older clients that read
    # the single-recommendation shape keep working unchanged.
    primary: Optional[CruiseRecommendation] = None
    alternate: Optional[CruiseRecommendation] = None


def _build_planner_context(options: Optional[Dict[str, Any]]) -> str:
    if not options:
        return ""
    lines = []
    destinations = options.get("destinations", [])
    if destinations:
        names = [d.get("name", "") for d in destinations if d.get("name")]
        if names:
            lines.append(f"Available Destinations: {', '.join(names)}")
    durations = options.get("durations", [])
    if durations:
        dur_labels = [d.get("category_name", "") for d in durations if d.get("category_name")]
        if dur_labels:
            lines.append(f"Available Duration Categories: {', '.join(dur_labels)}")
    budgets = options.get("budgets", [])
    if budgets:
        bud_labels = [b.get("category_name", "") for b in budgets if b.get("category_name")]
        if bud_labels:
            lines.append(f"Available Budget Categories: {', '.join(bud_labels)}")
    travel_styles = options.get("travel_styles", [])
    if travel_styles:
        style_names = [s.get("name", "") for s in travel_styles if s.get("name")]
        if style_names:
            lines.append(f"Available Travel Styles: {', '.join(style_names)}")
    if not lines:
        return ""
    return "\nSmart Trip Planner Options:\n" + "\n".join(f"• {l}" for l in lines)


def _build_mapping_context(mappings: List[dict]) -> str:
    """Build a concise cruise catalogue from cruise_mapping rows for Groq context."""
    if not mappings:
        return ""
    lines = []
    for m in mappings[:30]:   # cap at 30 to keep prompt size reasonable
        name  = m.get("cruise_name", "")
        dest  = m.get("destination", "")
        dur   = m.get("duration", "")
        bud   = m.get("budget", "")
        style = m.get("travel_style", "")
        ports = m.get("ports", [])
        if not name:
            continue
        parts = [name]
        if dest:  parts.append(f"→ {dest}")
        if dur:   parts.append(f"| {dur}")
        if bud:   parts.append(f"| {bud}")
        if style: parts.append(f"| {style} style")
        if ports: parts.append(f"| Ports: {', '.join(ports[:4])}")
        lines.append(" ".join(parts))
    if not lines:
        return ""
    return "\nAvailable Cruise Catalogue (from admin configuration):\n" + "\n".join(f"• {l}" for l in lines)


async def _call_groq(messages: list, max_tokens: int = 400) -> Optional[str]:
    api_key = os.getenv("GROQ_API_KEY", "")
    if not api_key:
        return None
        
    try:
        model, max_tokens, options = _groq_settings(max_tokens)
        llm = ChatGroq(
            temperature=0.7,
            model_name=model,
            max_tokens=max_tokens,
            groq_api_key=api_key,
            tags=["seshat_chat"],
            **options,
        )
        
        lc_messages = []
        for msg in messages:
            role = msg.get("role")
            content = msg.get("content", "")
            if role == "system":
                lc_messages.append(SystemMessage(content=content))
            elif role == "user":
                lc_messages.append(HumanMessage(content=content))
            elif role == "assistant":
                lc_messages.append(AIMessage(content=content))
                
        response = await llm.ainvoke(lc_messages)
        return response.content.strip()
    except Exception as e:
        print(f"LangChain Groq Error: {e}")
        return None


async def _call_gemini(system_text: str, contents: list) -> Optional[str]:
    api_key = os.getenv("GEMINI_API_KEY", "")
    if not api_key:
        return None
    payload = {
        "systemInstruction": {"parts": [{"text": system_text}]},
        "contents": contents,
        "generationConfig": {"maxOutputTokens": 400, "temperature": 0.7},
    }
    url = GEMINI_URL.format(key=api_key)
    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            res = await client.post(url, json=payload)
            res.raise_for_status()
            return res.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
        except Exception:
            return None


def _cruise_facts(c: dict) -> str:
    """Route, length and price of one cruise from /cruises/public, worded like
    the cruise cards: "Agatti → Goa, 5 days / 4 nights, from $1,999"."""
    route = " → ".join(p for p in (c.get("starting_point"), c.get("destination") or c.get("Destination")) if p)
    days = c.get("num_days")
    if days:
        nights = c.get("num_nights") or max(1, int(days) - 1)
        stay = f"{days} day{'s' * (days != 1)} / {nights} night{'s' * (nights != 1)}"
    else:
        stay = f"{c.get('duration') or c.get('Duration') or '?'} days"
    facts = ", ".join(p for p in (route, stay) if p)
    try:
        price = float(c.get("price_from") or 0)
    except (TypeError, ValueError):
        price = 0
    return f"{facts}, from ${price:,.0f}" if price else facts


@router.get("/capabilities")
def seshat_capabilities():
    from app.ai.config import rag_enabled
    return {"rag_enabled": rag_enabled()}


@router.on_event("startup")
def _seshat_rag_warm_up():
    # Load SeShat's knowledge index in the background (only when enabled)
    from app.ai.config import rag_enabled
    if rag_enabled():
        try:
            from app.ai.rag import warm_up
            warm_up()
        except Exception as error:   # e.g. the RAG libraries aren't installed
            print(f"SeShat RAG warm-up skipped: {type(error).__name__}")


@router.post("/chat", response_model=ChatResponse)
async def seshat_chat(req: ChatRequest):
    # SeShat's knowledge (RAG, app/ai): a grounded answer from iCruise's own
    # FAQs, cruises and policy documents when they cover the question. When
    # they don't — or RAG is off / unavailable — SeShat answers exactly as
    # before (below).
    from app.ai.config import rag_enabled
    if rag_enabled():
        try:
            from app.ai.rag import answer_question
            grounded = await answer_question(
                req.message, [h.model_dump() for h in req.history[-6:]], req.language,
            )
        except Exception:
            grounded = None
        if grounded:
            return ChatResponse(reply=grounded)

    cruise_context = ""
    if req.cruises:
        lines = []
        for c in req.cruises[:10]:
            name = c.get("name", "")
            if name:
                lines.append(f"- {name}: {_cruise_facts(c)}")
        if lines:
            cruise_context = "Currently available cruises:\n" + "\n".join(lines)

    from datetime import date as _date
    today = req.current_date or str(_date.today())

    planner_context  = _build_planner_context(req.planner_options)
    mapping_context  = _build_mapping_context(req.cruise_mappings)
    system_text = SYSTEM_PROMPT.format(
        today=today,
        cruise_context=cruise_context + mapping_context,
        planner_context=planner_context,
    )
    if req.language == "ar":
        system_text += "\n\nIMPORTANT: Always respond in Arabic (العربية) regardless of the input language."

    # ── Try Groq first ────────────────────────────────────────
    groq_messages = [{"role": "system", "content": system_text}]
    for h in req.history[-6:]:
        groq_messages.append({"role": "user" if h.role == "user" else "assistant", "content": h.text})
    groq_messages.append({"role": "user", "content": req.message})

    reply = await _call_groq(groq_messages)

    # ── Fallback: Gemini ──────────────────────────────────────
    if not reply:
        contents = []
        for h in req.history[-6:]:
            contents.append({"role": "user" if h.role == "user" else "model", "parts": [{"text": h.text}]})
        contents.append({"role": "user", "parts": [{"text": req.message}]})
        reply = await _call_gemini(system_text, contents)

    return ChatResponse(reply=reply or _fallback(req.language))


@router.post("/generate-itinerary", response_model=ItineraryResponse)
async def generate_itinerary(req: ItineraryRequest):
    """Use Groq AI to generate a personalized cruise itinerary recommendation."""
    cruise_list = ""
    if req.cruises:
        lines = []
        for c in req.cruises[:15]:
            name = c.get("name") or c.get("cruiseName", "")
            line = c.get("cruise_line") or c.get("cruiseLine", "")
            port = c.get("cruise_port") or c.get("cruisePort") or c.get("port", "")
            if name:
                note = c.get("match_note")   # AI recommendations: how a closest match differs
                lines.append(f"- {name} ({line}): {_cruise_facts(c)}, port: {port}" + (f", note: {note}" if note else ""))
        cruise_list = "\n".join(lines) if lines else "No specific cruises available — generate a recommendation based on Egypt cruise knowledge."
    else:
        cruise_list = "No specific cruises available — generate a recommendation based on Egypt cruise knowledge."

    prompt = ITINERARY_PROMPT.format(
        destination=req.destination or "Egypt",
        travel_date=req.travel_date or "Flexible",
        duration=req.duration or "Medium",
        budget=req.budget or "Standard",
        travel_style=req.travel_style or "Family",
        cruise_list=cruise_list,
    )

    if req.language == "ar":
        prompt += "\n\nRespond in Arabic (العربية). All text fields should be in Arabic."

    messages = [
        {"role": "system", "content": "You are an expert cruise travel planner. Always return valid JSON only, no markdown."},
        {"role": "user", "content": prompt},
    ]

    raw = await _call_groq(messages, max_tokens=1000)

    def _rec(d: dict, fallback_name: str, fallback_nights: int) -> CruiseRecommendation:
        return CruiseRecommendation(
            cruise_name=d.get("cruise_name") or fallback_name,
            starting_point=d.get("starting_point") or "",
            destination=d.get("destination") or req.destination or "Egypt",
            travel_date=d.get("travel_date") or req.travel_date or "Flexible",
            duration_nights=int(d.get("duration_nights") or fallback_nights),
            ports=d.get("ports") or ["Luxor", "Aswan", "Edfu"],
            highlights=d.get("highlights") or ["Cultural tours", "Nile views", "Fine dining"],
            price_range=d.get("price_range") or "$1,200 - $1,800",
            explanation=d.get("explanation") or "Best match for your preferences",
            cruise_line=d.get("cruise_line") or "",
        )

    if raw:
        import json, re
        json_match = re.search(r'\{.*\}', raw, re.DOTALL)
        if json_match:
            try:
                data = json.loads(json_match.group())
                # Accept both the new {primary, alternate} shape and a flat reply
                primary_data   = data.get("primary") if isinstance(data.get("primary"), dict) else data
                alternate_data = data.get("alternate") if isinstance(data.get("alternate"), dict) else None
                primary   = _rec(primary_data, "Nile Explorer", 5)
                alternate = _rec(alternate_data, "", 4) if alternate_data and alternate_data.get("cruise_name") else None
                return ItineraryResponse(**primary.model_dump(), primary=primary, alternate=alternate)
            except Exception:
                pass

    # Fallback response — no alternate: the client already has its own
    # database-matched alternates to offer.
    default_rec = CruiseRecommendation(
        cruise_name="Nile Explorer Premium",
        destination=req.destination or "Nile River",
        travel_date=req.travel_date or "Flexible",
        duration_nights=5,
        ports=["Luxor", "Aswan", "Edfu", "Kom Ombo"],
        highlights=["Guided temple tours", "Luxury dining", "Cultural experiences", "Nile sunset views"],
        price_range="$1,200 - $1,800",
        explanation=f"Best cruise matching your {req.travel_style or 'travel'} style and {req.budget or 'budget'} preferences",
    )
    return ItineraryResponse(**default_rec.model_dump(), primary=default_rec, alternate=None)


def _on_sale(cruise) -> bool:
    """SeShat offers only cruises with a sailing still open for booking — not
    one whose booking has closed, nor one under way or sailed
    (app/services/cruise_schedule.py), as its recommendations do."""
    from app.services.cruise_schedule import has_bookable_sailing
    return cruise is not None and has_bookable_sailing(cruise)


def _listing_for_mapping(db, mapping):
    """The cruise listing behind a cruise_mapping row (as recommendations find it)."""
    if not mapping.cruise_id:
        return None
    from app.services.trip_planner_service import TripPlannerService
    return TripPlannerService(db)._listing_for_master(mapping.cruise_id)


@router.get("/full-context")
async def get_seshat_full_context(db: Session = Depends(get_db)):
    """
    Returns all active cruise_mapping rows (with full STP details) so the
    frontend can pass them to Groq for richer AI answers.
    """
    import json as _json
    from app.models.cruise_mapping import CruiseMapping
    from app.models.cruise import Cruise, CruiseStatusEnum

    def _parse_ports(raw) -> list:
        if not raw:
            return []
        if isinstance(raw, list):
            return raw
        try:
            if isinstance(raw, str) and raw.strip().startswith("["):
                return _json.loads(raw)
        except Exception:
            pass
        return [p.strip() for p in str(raw).split(",") if p.strip()]

    mappings = db.query(CruiseMapping).filter(
        CruiseMapping.is_active == True,
        CruiseMapping.cruise_name != None,
    ).all()

    result = []
    for m in mappings:
        if not m.cruise_name:
            continue
        # Only a cruise still open for booking; its ports from the listing
        cruise_obj = _listing_for_mapping(db, m)
        if not _on_sale(cruise_obj):
            continue
        ports = _parse_ports(cruise_obj.cruisePort)

        result.append({
            "cruise_name":   m.cruise_name,
            "destination":   m.destination_name  or "",
            "duration":      m.duration_name     or "",
            "budget":        m.budget_name        or "",
            "travel_style":  m.travel_style_name  or "",
            "ports":         ports,
        })

    return {"cruise_mappings": result, "total": len(result)}


@router.get("/search")
async def seshat_search_cruises(
    q: str = Query(..., min_length=1, max_length=100),
    db: Session = Depends(get_db),
    traveler=Depends(get_optional_traveler),
):
    """
    Search cruises by name, travel style, or destination.
    Used by Seshat chat to answer 'island cruises', 'sea cruise', port queries, etc.
    """
    import json as _json
    from sqlalchemy import or_, func as _f
    from app.models.cruise import Cruise, CruiseStatusEnum
    from app.models.cruise_mapping import CruiseMapping

    q_lower = q.strip().lower()
    results = []
    seen: set = set()
    # Push notification rule 6 targeting — every cruise this search actually
    # matched, for a logged-in traveler only.
    matched_cruise_ids: set = set()

    def _parse_ports(raw) -> list:
        if not raw:
            return []
        if isinstance(raw, list):
            return raw
        try:
            if isinstance(raw, str) and raw.strip().startswith("["):
                return _json.loads(raw)
        except Exception:
            pass
        return [p.strip() for p in str(raw).split(",") if p.strip()]

    # 1. Search cruise_mappings (cruise name, travel style, destination, budget, duration)
    mappings = db.query(CruiseMapping).filter(
        CruiseMapping.is_active == True,
        or_(
            _f.lower(CruiseMapping.cruise_name).contains(q_lower),
            _f.lower(CruiseMapping.travel_style_name).contains(q_lower),
            _f.lower(CruiseMapping.destination_name).contains(q_lower),
            _f.lower(CruiseMapping.budget_name).contains(q_lower),
            _f.lower(CruiseMapping.duration_name).contains(q_lower),
        )
    ).limit(20).all()

    for m in mappings:
        if not m.cruise_name:
            continue
        key = m.cruise_name.strip().lower()
        if key in seen:
            continue
        # Only a cruise still open for booking; its ports from the listing
        cruise_obj = _listing_for_mapping(db, m)
        if not _on_sale(cruise_obj):
            continue
        seen.add(key)
        ports = _parse_ports(cruise_obj.cruisePort)
        matched_cruise_ids.add(cruise_obj.id)

        results.append({
            "name":         m.cruise_name,
            "destination":  m.destination_name  or "",
            "duration":     m.duration_name     or "",
            "travel_style": m.travel_style_name  or "",
            "budget":       m.budget_name        or "",
            "ports":        ports,
            "cruise_line":  cruise_obj.cruiseLine if cruise_obj else "",
        })

    # 2. Also search cruise listings directly by cruise name (unmapped cruises)
    direct = db.query(Cruise).filter(
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        Cruise.is_deleted == False,
        _f.lower(Cruise.cruiseName).contains(q_lower),
    ).limit(30).all()

    for c in direct:
        if not c.cruiseName or not _on_sale(c):
            continue
        key = c.cruiseName.strip().lower()
        if key in seen:
            continue
        seen.add(key)
        matched_cruise_ids.add(c.id)
        results.append({
            "name":         c.cruiseName,
            "destination":  c.Destination or "",
            "duration":     c.Duration or "",
            "travel_style": "",
            "budget":       "",
            "ports":        _parse_ports(c.cruisePort),
            "cruise_line":  c.cruiseLine or "",
        })

    if traveler and matched_cruise_ids:
        try:
            from app.services.push_service import log_cruise_search
            for cid in matched_cruise_ids:
                log_cruise_search(db, traveler.id, cid, source="seshat")
        except Exception:
            pass

    return {"results": results[:15], "count": len(results), "query": q}


# ── Public booking lookup endpoints (no auth required) ──────────────────────
# These are intentionally under /api/seshat so they bypass BookingAuthMiddleware.
# Only non-sensitive fields are returned (no passport, contact, or email).

def _booking_destination(b) -> str:
    """Destination for a booking — from the linked cruise, else the name snapshot."""
    if getattr(b, "cruise", None) and getattr(b.cruise, "Destination", None):
        return b.cruise.Destination
    return ""


def _public_booking_card(b) -> dict:
    from app.services.eticket_pdf_service import format_cruise_duration
    raw_dur = getattr(b, "duration_text", None) or (b.cruise.Duration if getattr(b, "cruise", None) else None)
    formatted_dur = format_cruise_duration(raw_dur) if raw_dur else None
    return {
        "booking_reference": b.booking_reference,
        "booking_status":    b.booking_status or "pending",
        "cruise_name":       b.cruise_name or "",
        "destination":       _booking_destination(b),
        "cabin_type":        b.cabin_type or "",
        "departure_date":    str(b.departure_date) if b.departure_date else None,
        "return_date":       str(b.return_date)    if b.return_date    else None,
        "traveler_name":     b.traveler_name or "",
        "booking_date":      str(b.booking_date)   if b.booking_date   else None,
        "total_amount":      float(b.total_amount) if b.total_amount is not None else None,
        "duration":          formatted_dur,
        "cruise_duration":   formatted_dur,
    }


@router.get("/booking/{reference}")
def seshat_booking_by_ref(reference: str, db: Session = Depends(get_db)):
    """Public lookup by booking reference — used by SeShat chat."""
    from app.models.booking import Booking
    from sqlalchemy import func as _f

    booking = (
        db.query(Booking)
        .filter(_f.upper(Booking.booking_reference) == reference.upper().strip())
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    return _public_booking_card(booking)


@router.get("/bookings/by-email/{email}")
def seshat_bookings_by_email(email: str, db: Session = Depends(get_db)):
    """Public lookup by traveler email — used by SeShat chat."""
    from app.models.booking import Booking
    from sqlalchemy import func as _f

    bookings = (
        db.query(Booking)
        .filter(_f.lower(Booking.traveler_email) == email.lower().strip())
        .order_by(Booking.booking_date.desc())
        .limit(5)
        .all()
    )
    return [_public_booking_card(b) for b in bookings]


@router.get("/bookings/by-name/{name}")
def seshat_bookings_by_name(name: str, db: Session = Depends(get_db)):
    """Public lookup by traveler name — used by SeShat chat."""
    from app.models.booking import Booking
    from sqlalchemy import func as _f

    bookings = (
        db.query(Booking)
        .filter(_f.lower(Booking.traveler_name).contains(name.lower().strip()))
        .order_by(Booking.booking_date.desc())
        .limit(5)
        .all()
    )
    return [_public_booking_card(b) for b in bookings]


# ── Agent capabilities — live DB answers for SeShat ─────────────────────────
# These let SeShat answer real questions from our own data instead of guessing:
#   • what destinations do we offer                → GET /seshat/destinations
#   • what's in / how many bookings a user has     → GET /seshat/booking-summary/{identifier}
#   • refund status for a booking                  → GET /seshat/refund/{reference}

def _resolve_bookings(db, identifier: str, limit: int = 50):
    """Find a traveler's bookings from whatever they typed — booking reference,
    email, or full name — newest first. Returns a list (possibly empty)."""
    from app.models.booking import Booking
    from sqlalchemy import func as _f

    ident = (identifier or "").strip()
    if not ident:
        return []

    q = db.query(Booking)
    # Booking reference (e.g. BK-2026-1A2B3C)
    if ident.upper().startswith("BK"):
        return q.filter(_f.upper(Booking.booking_reference) == ident.upper()).all()
    # Email
    if "@" in ident:
        return (
            q.filter(_f.lower(Booking.traveler_email) == ident.lower())
            .order_by(Booking.booking_date.desc()).limit(limit).all()
        )
    # Name (contains)
    return (
        q.filter(_f.lower(Booking.traveler_name).contains(ident.lower()))
        .order_by(Booking.booking_date.desc()).limit(limit).all()
    )


@router.get("/destinations")
def seshat_destinations(db: Session = Depends(get_db)):
    """Distinct destinations we currently offer, each with how many cruises
    open for booking sail there — answers 'what destinations do you have?'."""
    from collections import Counter
    from app.models.cruise import Cruise, CruiseStatusEnum
    from app.services.cruise_schedule import upcoming_clause

    cruises = (
        db.query(Cruise)
        .filter(
            Cruise.Status == CruiseStatusEnum.ACTIVE,
            Cruise.is_deleted == False,  # noqa: E712
            Cruise.Destination.isnot(None),
            Cruise.Destination != "",
            upcoming_clause(),
        )
        .all()
    )
    counts = Counter(c.Destination for c in cruises if c.Destination and _on_sale(c))
    destinations = [{"name": name, "cruise_count": n} for name, n in counts.most_common()]
    return {"destinations": destinations, "total": len(destinations)}


@router.get("/booking-summary/{identifier}")
def seshat_booking_summary(identifier: str, db: Session = Depends(get_db)):
    """One call that answers both 'what destinations are in my bookings?' and
    'how many cruises did I book vs cancel?' — resolved by reference, email, or name."""
    bookings = _resolve_bookings(db, identifier)

    confirmed = sum(1 for b in bookings if (b.booking_status or "").lower() == "confirmed")
    cancelled = sum(1 for b in bookings if (b.booking_status or "").lower() == "cancelled")
    pending   = sum(1 for b in bookings if (b.booking_status or "").lower() in ("pending", ""))

    # Distinct destinations across the traveler's bookings (order preserved)
    destinations: list[str] = []
    for b in bookings:
        dest = _booking_destination(b) or (b.cruise_name or "")
        if dest and dest not in destinations:
            destinations.append(dest)

    return {
        "identifier":   identifier,
        "found":        len(bookings) > 0,
        "total":        len(bookings),
        "booked":       confirmed,      # "booked" = confirmed bookings
        "confirmed":    confirmed,
        "cancelled":    cancelled,
        "pending":      pending,
        "destinations": destinations,
        "bookings":     [_public_booking_card(b) for b in bookings],
    }


@router.get("/refund/{reference}")
def seshat_refund_status(reference: str, db: Session = Depends(get_db)):
    """Refund status for a booking reference — answers 'what's my refund status?'."""
    from app.models.booking import Booking
    from app.models.refund import Refund
    from sqlalchemy import func as _f

    booking = (
        db.query(Booking)
        .filter(_f.upper(Booking.booking_reference) == reference.upper().strip())
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    refund = db.query(Refund).filter(Refund.booking_id == booking.id).first()

    if not refund:
        # No refund record — tell the user the booking status so they know why.
        return {
            "booking_reference": booking.booking_reference,
            "has_refund":        False,
            "booking_status":    booking.booking_status or "pending",
            "message": (
                "No refund has been initiated for this booking."
                if (booking.booking_status or "").lower() != "cancelled"
                else "This booking is cancelled but no refund record exists yet — "
                     "please contact support if a refund was expected."
            ),
        }

    return {
        "booking_reference": booking.booking_reference,
        "has_refund":        True,
        "refund_reference":  refund.refund_reference,
        "refund_status":     refund.refund_status or "Pending",
        "eligibility":       refund.eligibility or "Eligible",
        "original_amount":   float(refund.original_amount) if refund.original_amount is not None else None,
        "cancellation_fee":  float(refund.cancellation_fee) if refund.cancellation_fee is not None else 0.0,
        "refund_amount":     float(refund.refund_amount) if refund.refund_amount is not None else None,
        "refund_method":     refund.refund_method or None,
        "transaction_id":    refund.transaction_id or None,
    }


# ── Geo-aware concierge: match a custom place to the nearest cruise we offer ──

class NearbyCruiseRequest(BaseModel):
    place:        str
    budget:       str = ""
    travel_style: str = ""
    duration:     str = ""
    language:     str = "en"


NEARBY_PROMPT = """You are SeShat, a world-class AI cruise concierge for iCruise.
A traveller wants to visit: "{place}"
Their preferences — Budget: {budget} | Travel style: {travel_style} | Duration: {duration}

This is our COMPLETE catalogue — the ONLY cruises and destinations we actually offer:
{catalogue}

Your task:
1. Use your real geographic knowledge to judge how close "{place}" is to any destination or port in the catalogue above.
2. Choose the SINGLE nearest or most relevant cruise FROM THE CATALOGUE ONLY. Never invent a cruise, destination, or port that is not listed.
3. Write a warm, knowledgeable concierge greeting that (a) acknowledges "{place}" with one genuine fact, (b) honestly explains the geographic relationship to the cruise you picked (same coast/sea/region — or candidly that it is far but this is our closest experience), and (c) says why it suits their {travel_style} style, {budget} budget and {duration}.

Return ONLY valid JSON, no markdown:
{{
  "matched": true,
  "greeting": "warm 2-3 sentence concierge message",
  "nearest_cruise_name": "exact name copied from the catalogue",
  "nearest_destination": "destination from the catalogue",
  "ports": ["port from catalogue", "..."],
  "distance_note": "one honest line on how near or far {place} is from this cruise",
  "why": "one sentence on why it fits their preferences"
}}"""


def _active_cruise_catalogue(db, limit: int = 40) -> list:
    """Name + destination + ports for every cruise open for booking — the
    grounding set the concierge must choose from (it may not invent anything
    outside this list)."""
    import json as _json
    from app.models.cruise import Cruise, CruiseStatusEnum

    def _ports(raw):
        if not raw:
            return []
        if isinstance(raw, list):
            return raw
        try:
            if isinstance(raw, str) and raw.strip().startswith("["):
                return _json.loads(raw)
        except Exception:
            pass
        return [p.strip() for p in str(raw).split(",") if p.strip()]

    from app.services.cruise_schedule import upcoming_clause
    rows = [c for c in (
        db.query(Cruise)
        .filter(Cruise.Status == CruiseStatusEnum.ACTIVE, Cruise.is_deleted == False, upcoming_clause())  # noqa: E712
        .all()
    ) if _on_sale(c)][:limit]
    out = []
    for c in rows:
        if not c.cruiseName:
            continue
        out.append({
            "id":          c.id,
            "name":        c.cruiseName,
            "destination": c.Destination or "",
            "ports":       _ports(c.cruisePort),
            "cruise_line": c.cruiseLine or "",
        })
    return out


@router.post("/nearby-cruise")
async def seshat_nearby_cruise(req: NearbyCruiseRequest, db: Session = Depends(get_db)):
    """Given a place we don't directly sail to (e.g. 'Visakhapatnam') plus the
    traveller's budget/style/duration, use AI geographic reasoning to recommend
    the nearest cruise we DO offer — grounded strictly in the live catalogue."""
    catalogue = _active_cruise_catalogue(db)
    if not catalogue:
        return {
            "matched": False,
            "place":   req.place,
            "greeting": "We don't have any cruises available in our catalogue right now — please check back soon!",
            "destinations": [],
        }

    cat_str = "\n".join(
        f"• {c['name']} — Destination: {c['destination'] or '—'}; "
        f"Ports: {', '.join(c['ports']) if c['ports'] else '—'}; Line: {c['cruise_line'] or '—'}"
        for c in catalogue
    )
    prompt = NEARBY_PROMPT.format(
        place=req.place or "their chosen place",
        budget=req.budget or "flexible",
        travel_style=req.travel_style or "any",
        duration=req.duration or "any",
        catalogue=cat_str,
    )
    if req.language == "ar":
        prompt += "\n\nRespond with ALL text field values in Arabic (العربية)."

    messages = [
        {"role": "system", "content": "You are an expert cruise concierge. Return valid JSON only, no markdown."},
        {"role": "user", "content": prompt},
    ]
    raw = await _call_groq(messages, max_tokens=500)

    names = {c["name"].strip().lower(): c for c in catalogue}
    if raw:
        import json as _json, re as _re
        m = _re.search(r"\{.*\}", raw, _re.DOTALL)
        if m:
            try:
                data = _json.loads(m.group())
                picked = (data.get("nearest_cruise_name") or "").strip().lower()
                match = names.get(picked)
                if match:
                    # Ground the response in real catalogue data
                    data["cruise_id"]           = match["id"]
                    data["cruise_line"]          = match["cruise_line"]
                    data["nearest_destination"]  = data.get("nearest_destination") or match["destination"]
                    if not data.get("ports"):
                        data["ports"] = match["ports"]
                    data["matched"] = True
                    data["place"]   = req.place
                    return data
            except Exception:
                pass

    # AI unavailable or ungrounded → honest fallback listing what we do offer
    dests = []
    for c in catalogue:
        if c["destination"] and c["destination"] not in dests:
            dests.append(c["destination"])
    return {
        "matched": False,
        "place":   req.place,
        "greeting": (
            f"We don't sail directly to {req.place} yet, but our travel experts can still help you find a wonderful voyage."
            if req.place else "Here are the destinations we currently offer."
        ),
        "destinations": dests,
    }


# ── Text-to-speech proxy ────────────────────────────────────────────────────
# Guarantees Arabic (and English) speech even on devices with no matching OS
# voice installed — the browser's speechSynthesis can't speak a language whose
# voice isn't present, so SeShat's voice conversation would be silent in Arabic.
# We proxy a free TTS so the browser just plays returned MP3 audio (also avoids
# the browser CORS block on calling the TTS host directly).

@router.get("/tts")
async def seshat_tts(
    text: str = Query(..., min_length=1, max_length=200),
    lang: str = Query("en"),
):
    import urllib.parse
    from fastapi.responses import Response

    tl = "ar" if str(lang).lower().startswith("ar") else "en"
    q = urllib.parse.quote(text)
    url = (
        f"https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob"
        f"&tl={tl}&q={q}"
    )
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
            r.raise_for_status()
            return Response(content=r.content, media_type="audio/mpeg")
    except Exception:
        # Frontend falls back to the browser voice when this fails
        raise HTTPException(status_code=502, detail="TTS unavailable")


def _fallback(lang: str) -> str:
    if lang == "ar":
        return (
            "أنا سيشات، مساعدك الذكي للسفر 🚢\n\n"
            "يمكنك سؤالي عن الرحلات البحرية المتاحة، الأسعار، والوجهات.\n"
            "أو اضغط **ابدأ التخطيط لرحلتي**!"
        )
    return (
        "I'm SeShat, your AI travel assistant 🚢\n\n"
        "Ask me about available cruises, prices, and destinations.\n"
        "Or click **Start Planning my Trip**!"
    )
