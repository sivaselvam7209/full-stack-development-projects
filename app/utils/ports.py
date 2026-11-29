"""Helpers for the cruise_port column which now stores a JSON array of port names."""
import json


def parse_ports(cruise_port_value: str) -> list:
    """Parse cruise_port value — handles both old single-string and new JSON-array formats."""
    if not cruise_port_value:
        return []
    try:
        parsed = json.loads(cruise_port_value)
        if isinstance(parsed, list):
            return [str(p).strip() for p in parsed if str(p).strip()]
    except Exception:
        pass
    # Old format: plain single string like "New York"
    return [cruise_port_value.strip()] if cruise_port_value.strip() else []


def ports_to_json(ports: list) -> str:
    """Serialize a list of port names to the JSON string stored in DB."""
    cleaned = [str(p).strip() for p in (ports or []) if str(p).strip()]
    return json.dumps(cleaned)


def ports_display(cruise_port_value: str) -> str:
    """Return a comma-separated display string for a cruise_port value."""
    return ", ".join(parse_ports(cruise_port_value))
