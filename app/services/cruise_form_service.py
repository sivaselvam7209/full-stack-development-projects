"""Add/Edit Cruise form — the parts shared by every way a cruise gets saved.

Admin create, admin update and "admin accepts a partner's add/edit request"
all go through here for: starting point, the itinerary (ports in sailing
order, each with a short description and its programmes), cabin types with
their amenities, and the seat inventory (one CabinUnit per seat of a cabin
type).

Itinerary shape (cruises.itinerary, JSON):
    [{"port": "Luxor", "description": "…", "programs": ["Karnak tour", …]}, …]
Port 1 is the departure port and the last port the destination port; a
single port means the cruise departs from and returns to the same port.
Cruises saved before this shape stored "legs"
({start_port, start_programs, dest_port, dest_programs}); every reader below
converts those on the fly.
"""
import json
import re
from typing import Optional

from fastapi import HTTPException
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.models.amenity import Amenity
from app.models.cabin import Cabin
from app.models.cabin_amenities import CabinAmenity
from app.models.cabin_inventory import CabinUnit
from app.models.cruise import Cruise
from app.models.deck import Deck
from app.utils.ports import parse_ports, ports_to_json

VIEW_LABELS = {
    "interior":   "Interior",
    "ocean_view": "Ocean View",
    "balcony":    "Balcony",
    "suite":      "Suite",
}
DEFAULT_DECKS = ("Lower Deck", "Main Deck", "Upper Deck")
# A cabin type's View / Location choices (the form adds its own as well)
DEFAULT_VIEW_LOCATIONS = ("Interior", "Window View", "Ocean View", "River View", "Balcony", "Forward", "Midship", "Aft")
MAX_VIEW_LOCATIONS = 6
# Amenity names stay short, as cruise lines write them ("In-room safe",
# "Mini-bar refrigerator", "40-inch flat-screen TV")
AMENITY_NAME_MAX = 30
# Each cruise image (JPG / PNG / WEBP / GIF)
CRUISE_IMAGE_MAX_BYTES = 10 * 1024 * 1024
CRUISE_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
VIEW_LOCATION_MAX = 40
_VIEW_LOCATION_CHARS = re.compile(r"^[^\W\d_](?:[^\W\d_]|[\s'&/().\-])*$")
DEFAULT_AMENITIES = ("TV", "Wi-Fi", "Air Conditioning", "Sea Balcony View", "Room Service")

MAX_PORTS = 15
MAX_PROGRAMS_PER_PORT = 12
PORT_DESCRIPTION_MAX = 300
PROGRAM_MAX = 80
MAX_CABIN_TYPES = 12
MAX_SEATS_PER_CABIN = 3000
MAX_AMENITIES = 30
# A cabin type's description (optional): letters, spaces and . , ' " - ( ) ! ? : ; & /
CABIN_DESCRIPTION_MAX = 300
_CABIN_DESCRIPTION_CHARS = re.compile(
    "^(?:[^\\W\\d_]|[\\s.,'\"()!?:;&/\\-\u0300-\u036f\u064b-\u065f\u2018\u2019\u201c\u201d\u2013\u2014])*$"
)


# ── small parsers ──────────────────────────────────────────────────────────

def _load_list(raw) -> Optional[list]:
    """A JSON array arrives either already parsed (JSON body) or as a string
    (multipart form field). None / "" means "not sent"."""
    if raw is None:
        return None
    if isinstance(raw, list):
        return raw
    text = str(raw).strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid list format in cruise form")
    if not isinstance(parsed, list):
        raise HTTPException(status_code=400, detail="Invalid list format in cruise form")
    return parsed


def _clean(value, limit: int) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()[:limit]


def cabin_description_error(text: str, name: str) -> Optional[str]:
    """Why a cabin description can't be saved, or None (the form's rules)."""
    if not text:
        return None
    if not _CABIN_DESCRIPTION_CHARS.match(text):
        return f"The description for cabin '{name}' can contain letters, spaces and . , ' \" - ( ) ! ? : ; & / only"
    if len(text) > CABIN_DESCRIPTION_MAX:
        return f"The description for cabin '{name}' must be {CABIN_DESCRIPTION_MAX} characters or fewer"
    if not re.search(r"[^\W\d_]", text):
        return f"The description for cabin '{name}' must contain letters"
    if re.search(r"(.)\1{3,}", text):
        return f"The description for cabin '{name}' can't repeat the same character 4 or more times in a row"
    if re.search(r"[.,'\"()!?:;&/\-]{4,}", text):
        return f"The description for cabin '{name}' has too many symbols in a row"
    return None


def normalize_view_type(value, cabin_name: str = "") -> str:
    """'Ocean View' / 'ocean_view' / 'OCEAN VIEW' → 'ocean_view'. When the form
    sent nothing, infer it from the cabin type's name."""
    key = re.sub(r"[^a-z]+", "_", str(value or "").lower()).strip("_")
    if key in VIEW_LABELS:
        return key
    if key in ("oceanview", "sea_view", "seaview", "ocean"):
        return "ocean_view"
    name = (cabin_name or "").lower()
    if "suite" in name:
        return "suite"
    if "balcony" in name:
        return "balcony"
    if "ocean" in name or "sea" in name:
        return "ocean_view"
    return "interior"


def view_location_error(name: str) -> Optional[str]:
    """Why a View / Location name can't be used, or None (the form's rules)."""
    if len(name) < 2:
        return f"View / Location '{name}' must be at least 2 characters"
    if len(name) > VIEW_LOCATION_MAX:
        return f"View / Location '{name[:20]}…' cannot exceed {VIEW_LOCATION_MAX} characters"
    if not _VIEW_LOCATION_CHARS.match(name):
        return f"View / Location '{name}' can contain letters, spaces and - ' & / ( ) . only"
    if re.search(r"(.)\1{2,}", name.lower()):
        return f"View / Location '{name}' can't repeat the same character 3 times in a row"
    return None


def view_type_from_locations(locations: list) -> Optional[str]:
    """The seat-map colour zone for a cabin type from its View / Location
    choices — the first one that says interior / balcony / suite / a view.
    None when none does (only "Midship", "Forward"…): the cabin then keeps
    its colour, and a new one is guessed from its name."""
    for location in locations:
        text = location.lower()
        if "suite" in text:
            return "suite"
        if "balcony" in text:
            return "balcony"
        if "interior" in text or "inside" in text:
            return "interior"
        if "view" in text or "window" in text or "ocean" in text or "sea" in text:
            return "ocean_view"
    return None


def deck_key(deck_name: Optional[str]) -> str:
    """Deck name → the seat map's deck slot (lower / main / upper)."""
    name = (deck_name or "").lower()
    if "lower" in name:
        return "lower"
    if "upper" in name or "top" in name or "sun" in name:
        return "upper"
    return "main"


# A ship has as many decks as its cabin types name ("Lower Deck", "Deck 3",
# "Sun Deck"…). Bottom → top: numbered decks follow their number, named ones
# the usual level words; any other name keeps the order the cabin types were
# listed in.
_DECK_LEVEL_WORDS = (
    ("bottom", 0), ("lower", 1), ("main", 3), ("middle", 3), ("promenade", 4), ("upper", 5),
    ("lido", 6), ("pool", 6), ("sun", 7), ("sky", 8), ("top", 8), ("observation", 9),
)


def deck_level(deck_name: Optional[str]) -> tuple:
    text = (deck_name or "").lower()
    number = re.search(r"\d+", text)
    if number:
        return (0, int(number.group()))
    for word, level in _DECK_LEVEL_WORDS:
        if re.search(rf"\b{word}\b", text):
            return (1, level)
    return (2, 0)


def deck_slug(deck_name: Optional[str]) -> str:
    """Stable key for a deck ("Upper Deck" / "upper  deck" → "upper-deck")."""
    return re.sub(r"[^a-z0-9]+", "-", (deck_name or "").lower()).strip("-") or "deck"


def cabin_deck_name(cabin) -> str:
    """The deck a cabin type is on, as shown to travelers ("lower deck" →
    "Lower Deck"; a name typed with capitals is kept as typed)."""
    name = _clean(cabin.deck.name if getattr(cabin, "deck", None) else "", 100) or "Main Deck"
    return name.title() if name == name.lower() else name


def ship_decks(cabins) -> dict:
    """{deck slug: (display name, order)} for one cruise's cabin types; order 0
    is the lowest deck."""
    first_seen: dict = {}
    for cabin in cabins:
        name = cabin_deck_name(cabin)
        first_seen.setdefault(deck_slug(name), (name, len(first_seen)))
    ordered = sorted(first_seen.items(), key=lambda item: (deck_level(item[1][0]), item[1][1]))
    return {slug: (name, index) for index, (slug, (name, _)) in enumerate(ordered)}


# ── itinerary ──────────────────────────────────────────────────────────────

_PLACE_NAME = re.compile(r"^[\w\s\-',.&/()]+$", re.UNICODE)


def _split_programs(value) -> list:
    """Programmes arrive as a list (current form) or as one comma/semicolon
    separated string (older itinerary legs). Blank and repeated ones dropped."""
    if isinstance(value, (list, tuple)):
        items = value
    else:
        items = re.split(r"[,;\n>]", str(value or ""))
    programs, seen = [], set()
    for item in items:
        if isinstance(item, dict):
            item = item.get("name") or item.get("title") or ""
        label = _clean(item, 120)
        if label and label.lower() not in seen:
            seen.add(label.lower())
            programs.append(label)
    return programs


# Keys of the older itinerary "legs" ({start_port, start_programs, dest_port, dest_programs})
_LEGACY_LEG_KEYS = (
    "start_port", "dest_port", "start_programs", "dest_programs",
    "startingPort", "destinationPort", "program1", "program2",
)


def _raw_stops(items) -> list:
    """Whatever the form or the database holds → [{port, description, programs}],
    without validating. Older "legs" are flattened into stops; the hand-over
    port they repeat (leg 1's destination = leg 2's start) becomes one stop."""
    stops = []
    for item in items or []:
        if not isinstance(item, dict):
            continue
        if any(key in item for key in _LEGACY_LEG_KEYS):
            for port, programs in (
                (item.get("start_port") or item.get("startingPort"), item.get("start_programs") or item.get("program1")),
                (item.get("dest_port") or item.get("destinationPort"), item.get("dest_programs") or item.get("program2")),
            ):
                port = _clean(port, 120)
                programs = _split_programs(programs)
                if not port and not programs:
                    continue
                if stops and port and stops[-1]["port"].lower() == port.lower():
                    known = {p.lower() for p in stops[-1]["programs"]}
                    stops[-1]["programs"].extend(p for p in programs if p.lower() not in known)
                    continue
                stops.append({"port": port, "description": "", "programs": programs})
            continue
        programs = item.get("programs")
        if programs is None:
            programs = item.get("programmes")
        stops.append({
            "port": _clean(item.get("port") or item.get("name"), 120),
            "description": _clean(item.get("description"), 400),
            "programs": _split_programs(programs),
        })
    return stops


def _port_name_error(label: str, name: str) -> str:
    if len(name) < 2:
        return f"{label}: enter the port name."
    if len(name) > 100:
        return f"{label}: the port name cannot exceed 100 characters."
    if not re.search(r"[^\W\d_]", name):
        return f"{label}: the port name must contain letters."
    if not _PLACE_NAME.match(name):
        return f"{label}: the port name can only contain letters, numbers, spaces and - ' , . & / ( )"
    return ""


def port_label(index: int, total: int) -> str:
    """'Port 1 (Departure Port)' … 'Port N (Destination Port)'."""
    if total <= 1:
        return "Port 1 (Departure & Destination Port)"
    if index == 0:
        return "Port 1 (Departure Port)"
    if index == total - 1:
        return f"Port {index + 1} (Destination Port)"
    return f"Port {index + 1}"


def normalize_itinerary(raw, require_programs: bool = False) -> Optional[list]:
    """Validate the itinerary sent by the form. Returns None when the field
    wasn't sent at all (leave the cruise's itinerary untouched).
    require_programs: the Add / Edit Cruise form — every port needs at least
    one programme (approving an older partner request doesn't re-ask)."""
    items = _load_list(raw)
    if items is None:
        return None
    stops = [
        stop for stop in _raw_stops(items)
        if stop["port"] or stop["description"] or stop["programs"]   # skip untouched blocks
    ]
    if len(stops) > MAX_PORTS:
        raise HTTPException(status_code=400, detail=f"A cruise can have at most {MAX_PORTS} ports in its itinerary.")
    for index, stop in enumerate(stops):
        label = port_label(index, len(stops))
        error = _port_name_error(label, stop["port"])
        if error:
            raise HTTPException(status_code=400, detail=error)
        if index > 0 and stop["port"].lower() == stops[index - 1]["port"].lower():
            raise HTTPException(status_code=400, detail=f"{label} is the same as the port before it.")
        if len(stop["description"]) > PORT_DESCRIPTION_MAX:
            raise HTTPException(
                status_code=400,
                detail=f"{label}: the description cannot exceed {PORT_DESCRIPTION_MAX} characters.",
            )
        if require_programs and not stop["programs"]:
            raise HTTPException(status_code=400, detail=f"{label}: add at least one programme.")
        if len(stop["programs"]) > MAX_PROGRAMS_PER_PORT:
            raise HTTPException(
                status_code=400,
                detail=f"{label}: add at most {MAX_PROGRAMS_PER_PORT} programmes.",
            )
        for program in stop["programs"]:
            if len(program) < 2 or len(program) > PROGRAM_MAX:
                raise HTTPException(
                    status_code=400,
                    detail=f"{label}: each programme must be 2 to {PROGRAM_MAX} characters.",
                )
    return stops


def itinerary_ports(stops: list) -> list:
    """Ports of call in sailing order. A port may come back later (a round
    trip ends where it started), only back-to-back repeats are merged."""
    ports = []
    for stop in _raw_stops(stops):
        port = (stop.get("port") or "").strip()
        if port and (not ports or ports[-1].lower() != port.lower()):
            ports.append(port)
    return ports


def load_itinerary(cruise: Cruise) -> list:
    """The cruise's itinerary as stops, whichever shape it was saved in."""
    try:
        raw = json.loads(cruise.itinerary) if cruise.itinerary else []
    except Exception:
        return []
    if not isinstance(raw, list):
        return []
    return [stop for stop in _raw_stops(raw) if stop["port"]]


def itinerary_for_form(cruise: Cruise) -> list:
    """Stops to pre-fill the edit form. A cruise saved before the itinerary
    existed only has its ports list, so each of those becomes a stop."""
    stops = load_itinerary(cruise)
    if stops:
        return stops
    return [{"port": port, "description": "", "programs": []} for port in parse_ports(cruise.cruisePort)]


def itinerary_for_display(raw) -> list:
    """Lenient conversion for showing a stored itinerary (e.g. inside a
    partner's change request, which may predate the current shape)."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except Exception:
            return []
    if not isinstance(raw, list):
        return []
    return [stop for stop in _raw_stops(raw) if stop["port"]]


def port_programs(cruise: Cruise) -> dict:
    """{port name (lowercased): [programme, …]} from the itinerary."""
    result: dict = {}
    for stop in load_itinerary(cruise):
        key = stop["port"].strip().lower()
        if key and stop["programs"]:
            result.setdefault(key, [])
            result[key].extend(p for p in stop["programs"] if p not in result[key])
    return result


# Meals, drinks and daily routine aren't highlights: "Morning tiffin",
# "Lunch on board", "Bar snacks", "Fresh up", "Check-in"…
_MINOR_PROGRAM = re.compile(
    r"\b(?:break\s?fast|brunch|lunch|dinner|supper|tiffin|tifin|diffen|snacks?|tea|coffee|drinks?|"
    r"beverages?|bar|buffet|meals?|dining|refreshments?|welcome|fresh(?:en)?\s?up|check[\s-]?(?:in|out)|"
    r"free\s+time|leisure|rest|overnight|sleep|wake\s?up|boarding|(?:dis)?embark(?:ation)?)\b",
    re.IGNORECASE,
)
# …unless those words describe something worth doing ("dinner cruise",
# "lunch at a Nubian village", "tea plantation tour")
_ACTIVITY = re.compile(
    r"\b(?:tours?|visits?|visuali[sz]ation|sightseeing|excursions?|safari|cruise|ride|walk|trek|hike|"
    r"dive|diving|snorkel+ing|swim(?:ming)?|kayak(?:ing)?|boat|felucca|temples?|museums?|forts?|palaces?|"
    r"monuments?|markets?|bazaars?|shopping|shows?|performances?|dance|ceremony|festival|beach|island|"
    r"parks?|gardens?|lake|waterfalls?|sunset|sunrise|village|heritage|lighthouse|class|lesson|workshop|"
    r"spa|massage|view|cultural)\b",
    re.IGNORECASE,
)
_PROGRAM_PARTS = re.compile(
    r"\s*(?:,|;|&|\+|\band\b|\bwith\b|\bat\b|\bthen\b|\bfollowed by\b|\bplus\b)\s*", re.IGNORECASE,
)
_GENERIC_PORT_WORDS = {"port", "harbour", "harbor", "marina", "dock", "pier", "jetty", "terminal", "city", "the"}


def program_highlight(program: str) -> str:
    """The part of a programme worth a highlight — "" for a meal or routine
    item. "Morning tiffin with Chennai port visualization" → "Chennai port
    visualization"; "Bar snacks" → ""."""
    text = _clean(program, 120)
    if not text or not _MINOR_PROGRAM.search(text):
        return text
    if _ACTIVITY.search(text) and not _PROGRAM_PARTS.search(text):
        return text   # e.g. "Dinner cruise" — the meal is the experience
    keep = []
    for part in _PROGRAM_PARTS.split(text):
        part = part.strip(" -–—.")
        if not part or (_MINOR_PROGRAM.search(part) and not _ACTIVITY.search(part)):
            continue
        # What's left after dropping the meal must still say something
        # ("vizag" alone doesn't)
        if len(part.split()) >= 3 or _ACTIVITY.search(part):
            keep.append(part)
    return " & ".join(keep)


def _names_port(text: str, port: str) -> bool:
    words = [w for w in re.findall(r"[^\W\d_]+", port.lower()) if len(w) >= 4 and w not in _GENERIC_PORT_WORDS]
    low = text.lower()
    return any(re.search(rf"\b{re.escape(w)}\b", low) for w in words)


def route_highlights(cruise: Cruise, limit: int = 8) -> list:
    """Overview highlights, point by point: each important programme with its
    port ("Karnak tour — Luxor"), skipping meals, drinks and daily routine
    (breakfast, lunch, tiffin, bar snacks, fresh up…). A cruise without such
    programmes is summarised by its route instead."""
    stops = load_itinerary(cruise)
    if not stops:
        stops = [{"port": port, "description": "", "programs": []} for port in parse_ports(cruise.cruisePort)]
    lines, seen = [], set()
    for stop in stops:
        for program in stop["programs"]:
            point = program_highlight(program)
            if not point or point.lower() in seen:
                continue
            seen.add(point.lower())
            point = point[0].upper() + point[1:]
            lines.append(point if _names_port(point, stop["port"]) else f"{point} — {stop['port']}")
            if len(lines) >= limit:
                return lines
    if lines or not stops:
        return lines
    ports = [stop["port"] for stop in stops]
    if len(ports) == 1:
        return [f"Departs from and returns to {ports[0]}"]
    lines = [f"Departs from {ports[0]}"]
    if len(ports) > 2:
        middle = ports[1:-1]
        lines.append("Calls at " + ", ".join(middle[:4]) + (f" and {len(middle) - 4} more" if len(middle) > 4 else ""))
    lines.append(f"Ends at {ports[-1]}")
    return lines


def apply_route(cruise: Cruise, starting_point=None, itinerary_raw=None) -> None:
    """Write starting point + itinerary onto the cruise. cruisePort follows the
    itinerary's ports so every reader of the plain ports list stays correct."""
    if starting_point is not None:
        cruise.starting_point = _clean(starting_point, 150) or None
    stops = normalize_itinerary(itinerary_raw)
    if stops is not None:
        cruise.itinerary = json.dumps(stops) if stops else None
        ports = itinerary_ports(stops)
        if ports:
            cruise.cruisePort = ports_to_json(ports)


def check_route_locations(db: Session, starting_point, destination, stops) -> None:
    """Port 1 must be in the starting point and the last port in the
    destination (with one port, that port must be in both). Raises a 400 with
    a readable message; when the map lookup is unavailable the check is
    skipped rather than blocking the save."""
    from app.services.port_route_service import city_port_message, port_location_message

    # The starting point and the destination must be cities / towns with a port
    checked = set()
    for city, role in ((starting_point, "departure"), (destination, "destination")):
        key = (city or "").strip().lower()
        if not key or key in checked:
            continue
        checked.add(key)
        message = city_port_message(db, city, role)
        if message:
            raise HTTPException(status_code=400, detail=message)

    stops = [stop for stop in _raw_stops(stops or []) if stop["port"]]
    if not stops:
        return
    first, last = stops[0]["port"], stops[-1]["port"]
    checks = []
    if (starting_point or "").strip():
        checks.append((first, starting_point.strip(), "departure"))
    if (destination or "").strip():
        checks.append((last, destination.strip(), "destination"))
    for port, location, role in checks:
        message = port_location_message(db, port, location, role, port_label(0 if role == "departure" else len(stops) - 1, len(stops)))
        if message:
            raise HTTPException(status_code=400, detail=message)


# ── amenities catalog ───────────────────────────────────────────────────────

_AMENITY_NAME = re.compile(r"^[\w\s\-&'()/+.,]+$", re.UNICODE)


def amenity_name_error(name: str) -> str:
    value = _clean(name, 80)
    if len(value) < 2:
        return "Amenity name must be at least 2 characters."
    if len(value) > AMENITY_NAME_MAX:
        return f"Amenity name cannot exceed {AMENITY_NAME_MAX} characters."
    if not re.search(r"[^\W\d_]", value):
        return "Amenity name must contain letters."
    if not _AMENITY_NAME.match(value):
        return "Amenity name can only contain letters, numbers, spaces and - & ' ( ) / + . ,"
    if re.search(r"(.)\1{2,}", value.lower()):
        return "Amenity name cannot repeat the same character 3 times in a row."
    return ""


def add_amenity(db: Session, name: str) -> tuple:
    """Store a newly typed amenity in the catalog so it shows up as a checkbox
    for every admin and partner from now on. Returns (amenity, created)."""
    from sqlalchemy import func

    error = amenity_name_error(name)
    if error:
        raise HTTPException(status_code=400, detail=error)
    value = _clean(name, 60)
    amenity = db.query(Amenity).filter(func.lower(Amenity.name) == value.lower()).first()
    created = False
    if amenity:
        if not amenity.is_active:
            amenity.is_active = True
    else:
        amenity = Amenity(name=value, category="CABIN_AMENITY", is_active=True)
        db.add(amenity)
        created = True
    db.commit()
    db.refresh(amenity)
    return amenity, created


# ── cabins ─────────────────────────────────────────────────────────────────

def normalize_cabins(raw, require_choices: bool = False) -> Optional[list]:
    """Validate the cabin types sent by the form. None = field not sent.
    require_choices: the Add / Edit Cruise form — every cabin type needs at
    least one amenity (each at most AMENITY_NAME_MAX characters) and at least
    one View / Location (approving an older partner request doesn't re-ask)."""
    items = _load_list(raw)
    if items is None:
        return None
    if len(items) > MAX_CABIN_TYPES:
        raise HTTPException(status_code=400, detail=f"A cruise can have at most {MAX_CABIN_TYPES} cabin types")

    cleaned, names = [], set()
    for item in items:
        if not isinstance(item, dict):
            continue
        name = _clean(item.get("cabin_type") or item.get("name"), 60)
        if len(name) < 2:
            raise HTTPException(status_code=400, detail="Cabin Type is required for every cabin")
        if name.lower() in names:
            raise HTTPException(status_code=400, detail=f"Cabin type '{name}' is listed twice")
        names.add(name.lower())

        deck = _clean(item.get("deck") or item.get("deck_type"), 100)
        if not deck:
            raise HTTPException(status_code=400, detail=f"Deck Type is required for cabin '{name}'")

        try:
            seats = int(str(item.get("seat_capacity", "")).strip())
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail=f"Seat Capacity must be a whole number for cabin '{name}'")
        if seats < 1 or seats > MAX_SEATS_PER_CABIN:
            raise HTTPException(status_code=400, detail=f"Seat Capacity for cabin '{name}' must be between 1 and {MAX_SEATS_PER_CABIN}")

        try:
            price = float(str(item.get("price", "")).replace("$", "").replace(",", "").strip())
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail=f"Price must be a number for cabin '{name}'")
        if price <= 0 or price > 999999:
            raise HTTPException(status_code=400, detail=f"Price for cabin '{name}' must be between 1 and 999,999")

        amenities, seen = [], set()
        for amenity in (item.get("amenities") or []):
            label = _clean(amenity, 60)
            if label and label.lower() not in seen:
                seen.add(label.lower())
                amenities.append(label)
        if len(amenities) > MAX_AMENITIES:
            raise HTTPException(status_code=400, detail=f"Cabin '{name}' has too many amenities (max {MAX_AMENITIES})")
        if require_choices:
            if not amenities:
                raise HTTPException(status_code=400, detail=f"Cabin '{name}': choose at least one amenity")
            too_long = next((a for a in amenities if len(a) > AMENITY_NAME_MAX), None)
            if too_long:
                raise HTTPException(
                    status_code=400,
                    detail=f"Cabin '{name}': the amenity '{too_long[:40]}' is longer than {AMENITY_NAME_MAX} characters",
                )

        locations, seen_locations = [], set()
        for raw_location in (item.get("view_locations") or []):
            location = _clean(raw_location, 80)
            if not location or location.lower() in seen_locations:
                continue
            problem = view_location_error(location)
            if problem:
                raise HTTPException(status_code=400, detail=f"Cabin '{name}': {problem}")
            seen_locations.add(location.lower())
            locations.append(location)
        if len(locations) > MAX_VIEW_LOCATIONS:
            raise HTTPException(status_code=400, detail=f"Cabin '{name}' has too many views / locations (max {MAX_VIEW_LOCATIONS})")
        if require_choices and not locations:
            raise HTTPException(status_code=400, detail=f"Cabin '{name}': choose at least one view / location")

        description = re.sub(r"\s+", " ", str(item.get("description") or "")).strip()
        problem = cabin_description_error(description, name)
        if problem:
            raise HTTPException(status_code=400, detail=problem)

        cabin_id = item.get("id")
        cleaned.append({
            "id": int(cabin_id) if str(cabin_id or "").isdigit() else None,
            "cabin_type": name,
            "deck": deck,
            # The seat-map colour follows the View / Location choices; older
            # clients may still send a view_type of their own
            "view_type": (view_type_from_locations(locations)
                          or (normalize_view_type(item.get("view_type"), name) if item.get("view_type") else None)),
            "view_locations": locations,
            "view_locations_sent": "view_locations" in item,
            "seat_capacity": seats,
            "price": round(price, 2),
            "amenities": amenities,
            "description": description or None,
            # older clients (and requests saved before descriptions) don't send
            # one — the cabin then keeps the description it has
            "description_sent": "description" in item,
        })
    return cleaned


# ── cruise name / images ────────────────────────────────────────────────────

def _name_key(name) -> str:
    return re.sub(r"\s+", " ", str(name or "")).strip().lower()


def cruise_name_taken(db: Session, name, exclude_cruise_id: Optional[int] = None) -> bool:
    """Is this cruise name already used — by a listed cruise, or by a partner's
    add / edit request still waiting for the admin? exclude_cruise_id: the
    cruise being edited (its own name and its own waiting edit don't count)."""
    from sqlalchemy import func
    from app.models.cruise_change_request import CruiseChangeRequest

    key = _name_key(name)
    if not key:
        return False
    listed = db.query(Cruise.id).filter(
        Cruise.is_deleted == False,  # noqa: E712
        func.lower(func.trim(Cruise.cruiseName)) == key,
    )
    if exclude_cruise_id is not None:
        listed = listed.filter(Cruise.id != exclude_cruise_id)
    if listed.first():
        return True
    waiting = db.query(CruiseChangeRequest).filter(
        CruiseChangeRequest.status == "pending", CruiseChangeRequest.request_type.in_(("add", "edit")),
    )
    for req in waiting:
        if exclude_cruise_id is not None and req.cruise_id == exclude_cruise_id:
            continue
        try:
            data = json.loads(req.cruise_data or "{}")
        except (TypeError, ValueError):
            continue
        if isinstance(data, dict) and _name_key(data.get("cruiseName")) == key:
            return True
    return False


def duplicate_name_message(name) -> str:
    shown = " ".join(str(name or "").split())
    return f'A cruise named "{shown}" already exists. Choose a different name.'


def check_cruise_name(db: Session, name, exclude_cruise_id: Optional[int] = None) -> None:
    """409 when another cruise has the name. On an edit only the cruise itself
    is left out — a name it shares with an older cruise (saved before this
    rule) has to change too."""
    if cruise_name_taken(db, name, exclude_cruise_id):
        raise HTTPException(status_code=409, detail=duplicate_name_message(name))


def check_cruise_image(filename, content_type, size: int) -> None:
    """A cruise image must be JPG / PNG / WEBP / GIF and at most 10 MB."""
    if content_type not in CRUISE_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid file format '{filename}'. Only JPG, PNG, WEBP, GIF are allowed.")
    if size > CRUISE_IMAGE_MAX_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"Image '{filename}' is {size / (1024 * 1024):.1f} MB. Each image can be at most "
                   f"{CRUISE_IMAGE_MAX_BYTES // (1024 * 1024)} MB.",
        )


def check_cruise_images(images) -> None:
    """Check every uploaded cruise image before any of them is saved."""
    for img in images or []:
        if not img or not getattr(img, "filename", None):
            continue
        img.file.seek(0, 2)
        size = img.file.tell()
        img.file.seek(0)
        check_cruise_image(img.filename, img.content_type, size)


def is_active_cabin(cabin: Cabin) -> bool:
    return (cabin.status or "Active").lower() != "inactive"


def _get_or_create_deck(db: Session, name: str) -> Deck:
    deck = db.query(Deck).filter(Deck.name.ilike(name)).first()
    if not deck:
        deck = Deck(name=name, status="Active")
        db.add(deck)
        db.flush()
    return deck


def deck_options(db: Session) -> list:
    """Deck Type choices for the form — the three standard decks are always
    offered, plus any extra deck an admin created."""
    names = list(DEFAULT_DECKS)
    for deck in db.query(Deck).order_by(Deck.id.asc()).all():
        if (deck.status or "Active") == "Active" and deck.name.lower() not in {n.lower() for n in names}:
            names.append(deck.name)
    return names


def _parse_view_locations(raw) -> list:
    try:
        values = json.loads(raw or "[]")
    except (TypeError, ValueError):
        return []
    return [str(v) for v in values if str(v or "").strip()] if isinstance(values, list) else []


def cabin_view_locations(cabin) -> list:
    """A cabin type's View / Location choices (stored as a JSON list)."""
    return _parse_view_locations(getattr(cabin, "view_locations", None))


# The standard View / Location names in Arabic (as the traveler pages show them)
VIEW_LOCATION_AR = {
    "interior": "داخلية", "window view": "إطلالة من نافذة", "ocean view": "إطلالة على البحر",
    "river view": "إطلالة على النهر", "balcony": "شرفة", "forward": "مقدمة السفينة",
    "midship": "وسط السفينة", "aft": "مؤخرة السفينة",
}


def cruise_view_location_names(cruise: Cruise) -> list:
    """Every View / Location on the cruise's active cabin types, once each, in
    cabin order."""
    names, seen = [], set()
    for cabin in sorted(cruise.cabins or [], key=lambda x: x.id or 0):
        if not is_active_cabin(cabin):
            continue
        for name in cabin_view_locations(cabin):
            if name.lower() not in seen:
                seen.add(name.lower())
                names.append(name)
    return names


def view_location_sort_key(name: str) -> tuple:
    """The standard views first, in their usual order, then the rest A–Z."""
    order = [n.lower() for n in DEFAULT_VIEW_LOCATIONS]
    key = name.lower()
    return (order.index(key) if key in order else len(order), key)


def cabin_views_highlight(cruise: Cruise, limit: int = 6, lang: str = "en") -> Optional[str]:
    """One Overview highlight with the View / Location choices of the cruise's
    active cabin types ("Cabin views & locations: Ocean View, Balcony, Aft"),
    or None when no cabin type has any. Arabic (lang="ar") only when every
    name is a standard one — a partner's own name is translated on the page."""
    names = cruise_view_location_names(cruise)
    if not names:
        return None
    more = len(names) - limit
    if lang == "ar":
        if any(name.lower() not in VIEW_LOCATION_AR for name in names):
            return None
        shown = "، ".join(VIEW_LOCATION_AR[name.lower()] for name in names[:limit])
        return f"إطلالات ومواقع الكبائن: {shown}" + (f" و{more} أخرى" if more > 0 else "")
    shown = ", ".join(names[:limit])
    return f"Cabin views & locations: {shown}" + (f" and {more} more" if more > 0 else "")


def view_location_options(db: Session) -> list:
    """View / Location checklist for the form: the defaults first, then every
    one already used on a cabin type (so one added for a cruise is offered again)."""
    names = list(DEFAULT_VIEW_LOCATIONS)
    known = {n.lower() for n in names}
    extra = {}
    for (raw,) in db.query(Cabin.view_locations).filter(Cabin.view_locations.isnot(None)).all():
        for name in _parse_view_locations(raw):
            if name.lower() not in known:
                extra.setdefault(name.lower(), name)
    return names + sorted(extra.values(), key=str.lower)


def amenity_options(db: Session) -> list:
    """Amenity checklist for the form: the defaults first, then everything in
    the amenities catalog."""
    names = list(DEFAULT_AMENITIES)
    known = {n.lower() for n in names}
    for amenity in db.query(Amenity).filter(Amenity.is_active == True).order_by(Amenity.name.asc()).all():  # noqa: E712
        # longer names (from before the limit) aren't offered any more
        if amenity.name and amenity.name.lower() not in known and len(amenity.name) <= AMENITY_NAME_MAX:
            known.add(amenity.name.lower())
            names.append(amenity.name)
    return names


def cabin_amenities(cabin: Cabin) -> list:
    names = [link.amenity.name for link in (cabin.amenity_links or []) if link.amenity]
    if names:
        return names
    # Cabins created before the amenities catalog only have the free-text column
    return [part.strip() for part in (cabin.inclusions or "").split(",") if part.strip()]


def _set_amenities(db: Session, cabin: Cabin, names: list) -> None:
    for link in list(cabin.amenity_links or []):
        db.delete(link)
    db.flush()
    for name in names:
        amenity = db.query(Amenity).filter(Amenity.name.ilike(name)).first()
        if not amenity:
            amenity = Amenity(name=name)
            db.add(amenity)
            db.flush()
        db.add(CabinAmenity(cabin_id=cabin.id, amenity_id=amenity.id))
    # Traveler cards and the amenities filter still read this text column
    cabin.inclusions = ", ".join(names) if names else None


def _unique_prefix(db: Session, cabin: Cabin) -> str:
    """3-letter unit-code prefix that no other cabin type on the cruise uses."""
    taken = {
        (c.code_prefix or "").upper()
        for c in db.query(Cabin).filter(Cabin.cruise_id == cabin.cruise_id, Cabin.id != cabin.id)
    }
    words = re.findall(r"[A-Za-z]+", cabin.cabin_type or "") or ["CAB"]
    letters = "".join(words).upper()
    candidates = [letters[:3].ljust(3, "X")]
    if len(words) > 1:
        candidates.append(("".join(w[0] for w in words).upper() + letters)[:3])
    candidates += [f"{letters[:2].ljust(2, 'X')}{n}" for n in range(2, 10)]
    candidates += [f"C{n:02d}" for n in range(1, 100)]
    for candidate in candidates:
        if candidate not in taken:
            return candidate
    raise HTTPException(status_code=400, detail="Too many cabin types on this cruise")


def ensure_units(db: Session, cabin: Cabin, occupied_unit_ids: Optional[set] = None) -> None:
    """Make the cabin's unit rows match its seat capacity (totalcabins).
    Seats with a live hold or booking are never removed."""
    if cabin.cruise_id is None:
        return   # a cabin type that was never attached to a cruise has no seats
    target = max(0, int(cabin.totalcabins or 0))
    if not cabin.code_prefix:
        cabin.code_prefix = _unique_prefix(db, cabin)
    units = sorted(cabin.units or [], key=lambda u: u.position or 0)

    if len(units) > target:
        if occupied_unit_ids is None:
            from app.services.inventory_service import InventoryService
            occupied_unit_ids = InventoryService(db).occupied_unit_ids(cabin.cruise_id)
        removable = [u for u in reversed(units) if u.id not in occupied_unit_ids]
        surplus = len(units) - target
        if len(removable) < surplus:
            in_use = len(units) - len(removable)
            raise HTTPException(
                status_code=400,
                detail=f"Seat Capacity for cabin '{cabin.cabin_type}' cannot go below {in_use} — those cabins are booked or on hold.",
            )
        for unit in removable[:surplus]:
            cabin.units.remove(unit)   # delete-orphan removes the row
        db.flush()
        return

    used = {u.position for u in units}
    position = 1
    for _ in range(target - len(units)):
        while position in used:
            position += 1
        used.add(position)
        cabin.units.append(CabinUnit(
            cruise_id=cabin.cruise_id,
            cabin_code=f"{cabin.code_prefix}-{position:03d}",
            position=position,
        ))
    db.flush()


def sync_cabins(db: Session, cruise: Cruise, cabins: Optional[list], owner_role: str, owner_id: Optional[int]) -> None:
    """Make the cruise's cabin types match the form. `cabins` is the output of
    normalize_cabins(); None leaves the cruise's cabins untouched."""
    if cabins is None:
        return
    from app.services.inventory_service import InventoryService
    occupied = InventoryService(db).occupied_unit_ids(cruise.id)

    existing = [c for c in db.query(Cabin).filter(Cabin.cruise_id == cruise.id).all()]
    by_id = {c.id: c for c in existing}
    kept = set()

    for item in cabins:
        cabin = by_id.get(item["id"]) if item["id"] else None
        if cabin is None:
            # Same name as an existing cabin → update it instead of duplicating
            cabin = next(
                (c for c in existing if c.id not in kept and (c.cabin_type or "").lower() == item["cabin_type"].lower()),
                None,
            )
        if cabin is None:
            cabin = Cabin(cruise_id=cruise.id, cabin_type=item["cabin_type"], price=item["price"])
            if owner_role == "partner":
                cabin.partner_id = owner_id
            elif owner_role == "admin":
                cabin.admin_id = owner_id
            db.add(cabin)

        cabin.cabin_type  = item["cabin_type"]
        cabin.price       = item["price"]
        cabin.baseprice   = item["price"]
        cabin.totalprice  = item["price"]
        # Keep a cabin's stored view; a new cabin type gets one from its name
        if item["view_type"] or not cabin.view_type:
            cabin.view_type = item["view_type"] or normalize_view_type(None, item["cabin_type"])
        cabin.deck_id     = _get_or_create_deck(db, item["deck"]).id
        cabin.totalcabins = item["seat_capacity"]
        if item.get("description_sent", True):
            cabin.description = item.get("description")
        if item.get("view_locations_sent", True):
            cabin.view_locations = json.dumps(item.get("view_locations") or []) if item.get("view_locations") else None
        cabin.status      = "Active"
        db.flush()

        _set_amenities(db, cabin, item["amenities"])
        ensure_units(db, cabin, occupied)
        kept.add(cabin.id)

    from app.models.booking import Booking
    for cabin in existing:
        if cabin.id in kept:
            continue
        if any(u.id in occupied for u in (cabin.units or [])):
            raise HTTPException(
                status_code=400,
                detail=f"Cabin type '{cabin.cabin_type}' has cabins that are booked or on hold and cannot be removed.",
            )
        if db.query(Booking.id).filter(Booking.cabin_id == cabin.id).first():
            # Old bookings still point at it — retire it instead of deleting
            cabin.status = "Inactive"
            cabin.totalcabins = 0
            for unit in list(cabin.units or []):
                cabin.units.remove(unit)
        else:
            db.delete(cabin)
    db.flush()


def partner_choice(db: Session, raw, current_partner_id: Optional[int] = None) -> Optional[int]:
    """User id of the partner picked in the admin form's "Partner Name", or
    None for the admin's own (iCruise) cruise."""
    from app.models.partner import Partner, PartnerStatus
    from app.models.user import User

    value = str(raw or "").strip().lower()
    if value in ("", "admin", "none", "0"):
        return None
    if not value.isdigit():
        raise HTTPException(status_code=400, detail="Choose a valid partner for this cruise.")
    user = db.query(User).filter(User.id == int(value)).first()
    partner = db.query(Partner).filter(Partner.user_id == int(value)).first() if user else None
    role = str(getattr(user.role, "value", user.role) if user else "").lower()
    if not partner or role != "partner":
        raise HTTPException(status_code=400, detail="The selected partner no longer exists.")
    if partner.status == PartnerStatus.SUSPENDED and user.id != current_partner_id:
        raise HTTPException(
            status_code=400,
            detail=f"{user.full_name or 'This partner'} is suspended and can't be given new cruises.",
        )
    return user.id


class CommissionDetails(BaseModel):
    """The commission the admin enters for a partner's cruise — when approving
    the partner's "add cruise" request, or adding a cruise for a partner."""
    rule_type: str = "Per Booking"   # the only rule type: every booking of the cruise
    commission_type: str = "percentage"          # "percentage" | "flat"
    commission_percentage: Optional[float] = None
    flat_amount: Optional[float] = None
    is_active: bool = True


def check_commission(commission: CommissionDetails, action: str = "approve this cruise") -> None:
    """A flat amount above 0, or a percentage from 1 to 100."""
    if commission.commission_type == "flat":
        if commission.flat_amount is None or commission.flat_amount <= 0:
            raise HTTPException(status_code=422, detail=f"A flat commission amount greater than 0 is required to {action}.")
    elif commission.commission_percentage is None or not 1 <= commission.commission_percentage <= 100:
        raise HTTPException(status_code=422, detail=f"A commission percentage between 1 and 100 is required to {action}.")


def parse_commission(raw, partner_user_id: Optional[int]) -> Optional[CommissionDetails]:
    """Admin Add Cruise: the commission (JSON) for a cruise added for a partner.
    Required, like approving a partner's own cruise, so the cruise is only
    listed once its commission is set. None for the admin's own (iCruise)
    cruise — there's no partner to take a commission from."""
    if not partner_user_id:
        return None
    if not str(raw or "").strip():
        raise HTTPException(status_code=422, detail="Set the commission for this partner's cruise before adding it.")
    try:
        commission = CommissionDetails.model_validate_json(raw)
    except ValidationError:
        raise HTTPException(status_code=422, detail="The commission details aren't valid.")
    if commission.commission_type not in ("percentage", "flat"):
        raise HTTPException(status_code=422, detail="The commission type must be percentage or flat.")
    check_commission(commission, "add this cruise for the partner")
    return commission


def assign_partner(db: Session, cruise: Cruise, partner_user_id: Optional[int]) -> bool:
    """Make the cruise — with its cabins and commission rule — belong to the
    partner (None = the admin's own cruise). Returns True when it changed hands.
    A cruise with confirmed bookings keeps its partner: its revenue and payouts
    are already that partner's."""
    from app.models.booking import Booking
    from app.models.commission_rule import CommissionRule
    from app.models.partner import Partner
    from sqlalchemy import func

    if cruise.partner_id == partner_user_id:
        return False
    if cruise.id and db.query(Booking.id).filter(
        Booking.cruise_id == cruise.id,
        func.lower(Booking.booking_status).in_(("confirmed", "completed", "cancel_requested")),
    ).first():
        raise HTTPException(
            status_code=400,
            detail="This cruise already has confirmed bookings, so it can't be moved to another partner.",
        )
    cruise.partner_id = partner_user_id
    for cabin in db.query(Cabin).filter(Cabin.cruise_id == cruise.id):
        cabin.partner_id = partner_user_id
    partner_row = db.query(Partner).filter(Partner.user_id == partner_user_id).first() if partner_user_id else None
    for rule in db.query(CommissionRule).filter(CommissionRule.cruise_id == cruise.id):
        rule.partner_id = partner_row.id if partner_row else None
        # The admin chose this partner, so the cruise is approved as it stands
        # (a partner cruise stays hidden while its commission is unconfigured)
        rule.is_configured = True
    db.flush()
    return True


def cabins_for_form(db: Session, cruise: Cruise) -> list:
    """The cruise's cabin types in the shape the form sends them back."""
    rows = (
        db.query(Cabin)
        .filter(Cabin.cruise_id == cruise.id)
        .order_by(Cabin.id.asc())
        .all()
    )
    result = []
    for cabin in rows:
        if not is_active_cabin(cabin):
            continue
        result.append({
            "id": cabin.id,
            "cabin_type": cabin.cabin_type,
            "deck": cabin.deck.name if cabin.deck else "",
            "view_type": cabin.view_type or normalize_view_type(None, cabin.cabin_type),
            "seat_capacity": cabin.totalcabins or len(cabin.units or []) or "",
            "price": cabin.price,
            "amenities": cabin_amenities(cabin),
            "description": cabin.description or "",
            "view_locations": cabin_view_locations(cabin),
        })
    return result
