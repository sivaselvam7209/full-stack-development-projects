"""
Ports-of-call route for a cruise: coordinates for each port, the distance of
each leg and the total route length.

Coordinates come from, in order:
  1. a built-in table of common Egyptian cruise ports (instant, no network);
  2. the `port_locations` cache table;
  3. the geocoder (OpenStreetMap Nominatim by default — GEOCODER_URL in .env),
     whose answer (including "not found") is cached so each port name is only
     ever geocoded once.

Distances are great-circle (straight-line) distances between consecutive
ports, so the total is an approximation — the sailing route along the river or
coast is somewhat longer.
"""
import json
import logging
import math
import os
import re
import time
from typing import Optional
from urllib.parse import quote

import httpx
from sqlalchemy.orm import Session

from app.models.port_location import PortLocation

logger = logging.getLogger(__name__)

GEOCODER_URL        = os.getenv("GEOCODER_URL", "https://nominatim.openstreetmap.org/search")
GEOCODER_USER_AGENT = os.getenv("GEOCODER_USER_AGENT", "iCruiseEgypt/1.0 (port route lookup)")
_GEOCODER_MIN_GAP_S = 1.1   # Nominatim usage policy: max 1 request / second
_last_geocode_call  = 0.0

# (latitude, longitude) of common Egyptian cruise ports / stops
STATIC_PORTS = {
    "cairo": (30.0444, 31.2357), "giza": (30.0131, 31.2089), "memphis": (29.8447, 31.2511),
    "beni suef": (29.0661, 31.0994), "minya": (28.1099, 30.7503), "el minya": (28.1099, 30.7503),
    "asyut": (27.1783, 31.1859), "assiut": (27.1783, 31.1859), "sohag": (26.5591, 31.6957),
    "abydos": (26.1850, 31.9190), "qena": (26.1551, 32.7160), "dendera": (26.1419, 32.6703),
    "luxor": (25.6872, 32.6396), "karnak": (25.7188, 32.6573), "valley of the kings": (25.7402, 32.6014),
    "esna": (25.2934, 32.5540), "edfu": (24.9780, 32.8760), "kom ombo": (24.4520, 32.9280),
    "aswan": (24.0889, 32.8998), "philae": (24.0250, 32.8840), "philae temple": (24.0250, 32.8840),
    "kalabsha": (23.9606, 32.8658), "amada": (22.7250, 32.2600), "qasr ibrim": (22.6500, 31.9900),
    "abu simbel": (22.3372, 31.6258), "wadi halfa": (21.8000, 31.3500),
    "alexandria": (31.2001, 29.9187), "port said": (31.2653, 32.3019), "ismailia": (30.5965, 32.2715),
    "suez": (29.9668, 32.5498), "el gouna": (27.3943, 33.6782), "hurghada": (27.2579, 33.8116),
    "safaga": (26.7292, 33.9365), "marsa alam": (25.0676, 34.8790), "sharm el sheikh": (27.9158, 34.3300),
    "sharm": (27.9158, 34.3300), "dahab": (28.5096, 34.5136), "taba": (29.4925, 34.8969),
}


_STATIC_BY_LENGTH = sorted(STATIC_PORTS, key=len, reverse=True)


def _key(name: str) -> str:
    k = (name or "").strip().lower()
    k = re.sub(r"[-_.,'’()]", " ", k)
    k = re.sub(r"\s+", " ", k).strip()
    k = re.sub(r"^(port of|the)\s+", "", k)
    return k


def _haversine_km(a: tuple, b: tuple) -> float:
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(h))


def _geocode(name: str) -> Optional[tuple]:
    """Nominatim lookup — towns/cities first, then any place. No country bias:
    Egyptian cruise ports are already in STATIC_PORTS, and a bias makes foreign
    ports resolve to same-named Egyptian streets/districts ("Miami", "Barcelona").
    Returns (lat, lng); () when definitively not found; None on a network error."""
    global _last_geocode_call
    for extra in ({"featuretype": "settlement"}, {}):
        wait = _GEOCODER_MIN_GAP_S - (time.monotonic() - _last_geocode_call)
        if wait > 0:
            time.sleep(wait)
        _last_geocode_call = time.monotonic()
        try:
            resp = httpx.get(
                GEOCODER_URL,
                params={"q": name, "format": "json", "limit": 1, **extra},
                headers={"User-Agent": GEOCODER_USER_AGENT, "Accept-Language": "en"},
                timeout=6.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                if data:
                    return float(data[0]["lat"]), float(data[0]["lon"])
        except Exception:
            logger.warning("Geocoding failed for port %r", name, exc_info=True)
            return None   # network problem — don't cache a false "not found"
    return ()             # definitively not found


def _static_place(key: str) -> Optional[tuple]:
    """A built-in port, or a name that contains one as a whole word —
    "Hurghada Marina", "Luxor Corniche Dock", "Aswan High Dam" are located at
    that town (longest name first, so "Sharm El Sheikh Marina" isn't "Sharm")."""
    if key in STATIC_PORTS:
        return STATIC_PORTS[key]
    for place in _STATIC_BY_LENGTH:
        if _mentions(key, place):
            return STATIC_PORTS[place]
    return None


def _locate_status(db: Session, name: str) -> tuple:
    """(coordinates or None, "found" | "not_found" | "unavailable")."""
    key = _key(name)
    if not key:
        return None, "not_found"
    static = _static_place(key)
    if static:
        return static, "found"

    row = db.query(PortLocation).filter(PortLocation.name_key == key).first()
    if row:
        if row.latitude is not None:
            return (row.latitude, row.longitude), "found"
        return None, "not_found"

    found = _geocode(name)
    if found is None:          # transient failure — try again on a later request
        return None, "unavailable"
    try:
        db.add(PortLocation(
            name_key=key, name=name.strip()[:150],
            latitude=found[0] if found else None,
            longitude=found[1] if found else None,
            source="geocoder" if found else "not_found",
        ))
        db.commit()
    except Exception:
        db.rollback()          # another request cached it first
    return (found or None), ("found" if found else "not_found")


def _locate(db: Session, name: str) -> Optional[tuple]:
    return _locate_status(db, name)[0]


# A port counts as "in" a place when it is within this distance of it — wide
# enough for a city's harbour or river dock, tight enough to catch a port in
# another city.
PORT_NEAR_KM = 60


def _mentions(text: str, word: str) -> bool:
    return bool(word) and re.search(rf"(?<!\w){re.escape(word)}(?!\w)", text) is not None


def check_port_location(db: Session, port: str, location: str, max_km: float = PORT_NEAR_KM) -> dict:
    """Is `port` in `location` (a city or town)? status is one of
    ok | far | port_not_found | location_not_found | unavailable | skipped."""
    port_key, location_key = _key(port), _key(location)
    if not port_key or not location_key:
        return {"status": "skipped", "distance_km": None}
    # A port named after its place ("Chennai Port", "Port of Alexandria") is in it
    if _mentions(port_key, location_key) or _mentions(location_key, port_key):
        return {"status": "ok", "distance_km": 0.0}
    port_coords, port_state = _locate_status(db, port)
    location_coords, location_state = _locate_status(db, location)
    if "unavailable" in (port_state, location_state):
        return {"status": "unavailable", "distance_km": None}
    if location_state != "found":
        return {"status": "location_not_found", "distance_km": None}
    if port_state != "found":
        return {"status": "port_not_found", "distance_km": None}
    km = round(_haversine_km(port_coords, location_coords), 1)
    return {"status": "ok" if km <= max_km else "far", "distance_km": km}


# ── Does a city have a port? ──────────────────────────────────────────────────
# Sea ports worldwide (app/data/sea_ports.json — Natural Earth ports, plus
# UN/LOCODE and sea-ports entries on a coastline; inland container depots are
# left out) as [lat, lon, name, country]. Egypt's Nile and Red Sea cruise towns
# (STATIC_PORTS) count as ports too.
CITY_PORT_KM = 30
_SEA_PORTS: Optional[list] = None


def _sea_ports() -> list:
    global _SEA_PORTS
    if _SEA_PORTS is None:
        path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "sea_ports.json")
        try:
            with open(path, encoding="utf-8") as f:
                _SEA_PORTS = json.load(f)
        except Exception:
            logger.exception("Couldn't load %s — the city port check is skipped", path)
            _SEA_PORTS = []
    return _SEA_PORTS


def city_port_status(db: Session, city: str, max_km: float = CITY_PORT_KM) -> dict:
    """Is there a port in (or by) this city or town?
    status: ok | no_port | not_found | unavailable | skipped; with the nearest
    port's name and distance when known."""
    key = _key(city)
    if not key:
        return {"status": "skipped", "port": None, "distance_km": None}
    if _static_place(key):
        return {"status": "ok", "port": city.strip(), "distance_km": 0.0}
    ports = _sea_ports()
    if not ports:
        return {"status": "unavailable", "port": None, "distance_km": None}
    coords, state = _locate_status(db, city)
    if state == "unavailable":
        return {"status": "unavailable", "port": None, "distance_km": None}
    if state != "found":
        return {"status": "not_found", "port": None, "distance_km": None}
    km, nearest = min((_haversine_km(coords, (p[0], p[1])), p) for p in ports)
    km = round(km, 1)
    return {"status": "ok" if km <= max_km else "no_port", "port": nearest[2], "distance_km": km}


def city_port_message(db: Session, city: str, role: str) -> str:
    """User-facing problem when the starting point / destination has no port
    (or isn't on the map); "" when it's fine or can't be checked right now."""
    city = (city or "").strip()
    result = city_port_status(db, city)
    field = "starting point" if role == "departure" else "destination"
    if result["status"] == "no_port":
        return (
            f"There's no port in {city}. The {field} must be a city or town with a port — "
            f"the nearest is {result['port']}, about {result['distance_km']:.0f} km away."
        )
    if result["status"] == "not_found":
        return f"We couldn't find \"{city}\" on the map. Enter a city or town with a port for the {field}, e.g. Chennai."
    return ""


def port_location_message(db: Session, port: str, location: str, role: str, label: str = "") -> str:
    """User-facing problem with a port/location pair, or "" when it's fine
    (or can't be checked right now). role: "departure" | "destination"."""
    result = check_port_location(db, port, location)
    status = result["status"]
    field = "starting point" if role == "departure" else "destination"
    which = label or ("The departure port" if role == "departure" else "The destination port")
    if status == "far":
        return (
            f"{which}: \"{port}\" is not in {location} (about {result['distance_km']:.0f} km away). "
            f"The {role} port must be a port in {location}."
        )
    if status == "port_not_found":
        return f"We couldn't find the port \"{port}\" on the map. Check the spelling or enter a port in {location}."
    if status == "location_not_found":
        return f"We couldn't find \"{location}\" on the map. Enter a city or town for the {field}, e.g. Chennai."
    return ""


def build_route(db: Session, ports: list[str]) -> dict:
    ports = [p for p in (ports or []) if str(p).strip()]
    points = []
    for name in ports:
        loc = _locate(db, name)
        points.append({
            "name": name,
            "lat": loc[0] if loc else None,
            "lng": loc[1] if loc else None,
            "found": bool(loc),
        })

    legs, total = [], 0.0
    for a, b in zip(points, points[1:]):
        km = None
        if a["found"] and b["found"]:
            km = round(_haversine_km((a["lat"], a["lng"]), (b["lat"], b["lng"])), 1)
            total += km
        legs.append({"from": a["name"], "to": b["name"], "km": km})

    all_found = bool(points) and all(p["found"] for p in points)

    # Google Maps route link — exact coordinates when every port is known,
    # otherwise the port names (Google resolves them itself).
    stops = [f"{p['lat']},{p['lng']}" for p in points] if all_found else [quote(p) for p in ports]
    if len(stops) > 1:
        maps_url = "https://www.google.com/maps/dir/" + "/".join(stops)
    elif stops:
        maps_url = f"https://www.google.com/maps/search/?api=1&query={stops[0]}"
    else:
        maps_url = None

    return {
        "ports": points,
        "legs": legs,
        # Only report a total when every leg could be measured
        "total_km": round(total) if all_found and len(points) > 1 else None,
        "approximate": True,
        "maps_url": maps_url,
    }
