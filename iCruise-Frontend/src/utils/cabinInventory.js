// Cabin seat inventory client — availability, holds ("seat blocking") and the
// traveler's current picks.
//
// A hold belongs to a per-browser token rather than to a login, so guests can
// pick cabins too. The picks are mirrored into sessionStorage so whichever
// screen finally creates the booking (CruiseBooking, PaymentFlow — including
// after a Stripe wallet top-up round trip) can send them along.

const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

const TOKEN_KEY = "icruise_hold_token";
const selectionKey = (cruiseId) => `icruise_seat_selection_${cruiseId}`;

function storage() {
  try { return window.sessionStorage; } catch { return null; }
}

export function getHoldToken() {
  const store = storage();
  let token = store?.getItem(TOKEN_KEY);
  if (!token) {
    const bytes = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    store?.setItem(TOKEN_KEY, token);
  }
  return token;
}

export function saveSeatSelection(cruiseId, holds) {
  if (!cruiseId) return;
  const store = storage();
  if (!store) return;
  if (!holds?.length) { store.removeItem(selectionKey(cruiseId)); return; }
  store.setItem(selectionKey(cruiseId), JSON.stringify(holds.map((h) => ({
    inventory_unit_id: h.inventory_unit_id,
    cabin_code: h.cabin_code,
    cabin_type: h.cabin_type,
  }))));
}

export function loadSeatSelection(cruiseId) {
  if (!cruiseId) return [];
  try {
    const parsed = JSON.parse(storage()?.getItem(selectionKey(cruiseId)) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearSeatSelection(cruiseId) {
  if (cruiseId) storage()?.removeItem(selectionKey(cruiseId));
}

// Extra fields for the booking-creation request: the picked cabins + the token
// that holds them. {} when nothing was picked (cruise without a seat map).
export function seatSelectionPayload(cruiseId) {
  const picks = loadSeatSelection(cruiseId);
  if (!picks.length) return {};
  return { hold_token: getHoldToken(), cabin_unit_ids: picks.map((p) => p.inventory_unit_id) };
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      "X-Hold-Token": getHoldToken(),
      ...options.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(typeof data.detail === "string" ? data.detail : `Request failed (${res.status})`);
    error.status = res.status;
    throw error;
  }
  return data;
}

export const fetchAvailability = (cruiseId) => request(`/inventory/cruises/${cruiseId}/availability`);

export const holdUnit = (cruiseId, unitId) =>
  request("/inventory/holds", {
    method: "POST",
    body: JSON.stringify({ cruise_id: cruiseId, inventory_unit_id: unitId, hold_token: getHoldToken() }),
  });

export const releaseHold = (holdId) => request(`/inventory/holds/${holdId}`, { method: "DELETE" });

export const releaseAllHolds = (cruiseId, { keepalive = false } = {}) =>
  request("/inventory/holds/release-all", {
    method: "POST",
    keepalive,
    body: JSON.stringify({ cruise_id: cruiseId, hold_token: getHoldToken() }),
  });

// Admin / partner: every cabin type of a cruise with its units and their status
export const fetchCabinOverview = (cruiseId) => request(`/inventory/cruises/${cruiseId}/overview`);
