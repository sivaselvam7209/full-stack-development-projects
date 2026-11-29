// Search for the admin / partner cruise listings: which rows match the search
// text, and the suggestions to offer while typing (see ListingSearch.jsx).

import { closeness, rankMatch, typoAllowance } from "./searchMatch";

const KIND_ORDER = ["name", "destination", "start", "port", "id"];
const MAX_SUGGESTIONS = 8;

const portsOf = (item) => (Array.isArray(item.cruisePort) ? item.cruisePort : []);

/** Does a listing row match the search text? "#12" means exactly cruise 12. */
export function matchesListing(item, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  if (/^#\d+$/.test(q)) return String(item.id) === q.slice(1);
  return (
    [item.cruiseName, item.Destination, item.starting_point, ...portsOf(item)]
      .some((v) => v && String(v).toLowerCase().includes(q)) ||
    String(item.id).includes(q)
  );
}

// One suggestion per distinct text (a town that is both a destination and a
// port is offered once, under its first kind in KIND_ORDER), plus one per ID
export function buildEntries(items) {
  const byText = new Map();
  const ids = [];
  for (const item of items) {
    const add = (kind, value) => {
      const text = String(value ?? "").trim();
      if (!text) return;
      const key = text.toLowerCase();
      const seen = byText.get(key);
      if (!seen || KIND_ORDER.indexOf(kind) < KIND_ORDER.indexOf(seen.kind)) {
        byText.set(key, { key: `t:${key}`, kind, text, label: text, query: text });
      }
    };
    add("name", item.cruiseName);
    add("destination", item.Destination);
    add("start", item.starting_point);
    portsOf(item).forEach((port) => add("port", port));
    if (item.id != null) {
      ids.push({ key: `id:${item.id}`, kind: "id", text: String(item.id), label: `#${item.id} · ${item.cruiseName || ""}`, query: `#${item.id}` });
    }
  }
  return [...byText.values(), ...ids];
}

export function suggest(entries, q) {
  if (!q) return { list: [], fuzzy: false };
  const idQuery = q.replace(/^#/, "");
  const isNumber = /^\d+$/.test(idQuery);
  const hits = [];
  for (const entry of entries) {
    const r = entry.kind === "id"
      ? (isNumber && entry.text.startsWith(idQuery) ? 0 : -1)
      : (q.startsWith("#") ? -1 : rankMatch(entry.text, q));
    if (r >= 0) hits.push({ entry, r });
  }
  if (hits.length) {
    hits.sort((a, b) => a.r - b.r
      || KIND_ORDER.indexOf(a.entry.kind) - KIND_ORDER.indexOf(b.entry.kind)
      || a.entry.text.localeCompare(b.entry.text, undefined, { numeric: true }));
    return { list: hits.slice(0, MAX_SUGGESTIONS).map((h) => h.entry), fuzzy: false };
  }
  if (q.length < 3 || isNumber) return { list: [], fuzzy: true };
  const allowed = typoAllowance(q);
  const close = entries
    .filter((e) => e.kind !== "id")
    .map((entry) => ({ entry, d: closeness(entry.text, q) }))
    .filter((c) => c.d <= allowed)
    .sort((a, b) => a.d - b.d || KIND_ORDER.indexOf(a.entry.kind) - KIND_ORDER.indexOf(b.entry.kind));
  return { list: close.slice(0, 5).map((c) => c.entry), fuzzy: true };
}
