// Shared by the 2D deck plan (ShipSeatMap) and the 3D ship (ShipSeatMap3D):
// the ship's decks from the live availability, colours per cabin type, deck
// names in Arabic, and the deck rules for picking cabins.

// One colour per cabin type, in the order the types were listed. None of them
// is close to the status colours (selected blue, on-hold amber, booked slate).
export const TYPE_COLORS = [
  { tint: "#5eead4", text: "#0f766e" },
  { tint: "#c4b5fd", text: "#5b21b6" },
  { tint: "#fda4af", text: "#9f1239" },
  { tint: "#bef264", text: "#3f6212" },
  { tint: "#f9a8d4", text: "#9d174d" },
  { tint: "#67e8f9", text: "#155e75" },
  { tint: "#6ee7b7", text: "#065f46" },
  { tint: "#f0abfc", text: "#86198f" },
  { tint: "#a5b4fc", text: "#3730a3" },
  { tint: "#d6d3d1", text: "#44403c" },
  { tint: "#fecaca", text: "#991b1b" },
  { tint: "#bbf7d0", text: "#166534" },
];

export const DECK_COPY = {
  en: {
    chooseDeck: (deck) => `Choose a deck first — this cabin is on ${deck}.`,
    otherDeck: (held, deck) => `Your selected cabins are on ${held}. Release them to choose cabins on ${deck}.`,
    goTo: (deck) => `Go to ${deck}`,
  },
  ar: {
    chooseDeck: (deck) => `اختر السطح أولاً — هذه الكابينة في ${deck}.`,
    otherDeck: (held, deck) => `الكبائن التي اخترتها في ${held}. ألغِ اختيارها لاختيار كبائن في ${deck}.`,
    goTo: (deck) => `انتقل إلى ${deck}`,
  },
};

/** available | selected (this traveler's) | held (someone else's) | booked */
export function seatState(cabin) {
  if (cabin.status === "booked") return "booked";
  if (cabin.status === "held") return cabin.held_by_current_requester ? "selected" : "held";
  return "available";
}

/**
 * The ship's decks, lowest first, each with one zone per cabin type:
 *   decks: [{ key, name, order, total, zones: [{ type, color, price, amenities, units }] }]
 *   types: [{ type, color, price }]   (for the legend)
 * Every deck the cruise's cabin types name is here — 3, 4 or 10.
 */
export function buildDecks(cabins) {
  const typeColors = new Map();
  const decks = new Map();
  for (const cabin of cabins || []) {
    const type = cabin.cabin_type || "Cabin";
    if (!typeColors.has(type)) {
      typeColors.set(type, { color: TYPE_COLORS[typeColors.size % TYPE_COLORS.length], price: cabin.price });
    }
    const key = cabin.deck || "main-deck";
    if (!decks.has(key)) {
      decks.set(key, {
        key,
        name: cabin.deck_name || key,
        order: Number.isFinite(cabin.deck_order) ? cabin.deck_order : decks.size,
        total: 0,
        zones: [],
      });
    }
    const deck = decks.get(key);
    let zone = deck.zones.find((z) => z.type === type);
    if (!zone) {
      zone = { type, color: typeColors.get(type).color, price: cabin.price, amenities: cabin.amenities || [], units: [] };
      deck.zones.push(zone);
    }
    zone.units.push(cabin);
    deck.total += 1;
  }
  return {
    decks: [...decks.values()].sort((a, b) => a.order - b.order),
    types: [...typeColors.entries()].map(([type, info]) => ({ type, ...info })),
  };
}

// Common deck names in Arabic; anything else is shown as the partner typed it
const AR_DECKS = [
  ["bottom", "السطح السفلي"], ["lower", "السطح السفلي"], ["main", "السطح الرئيسي"],
  ["middle", "السطح الأوسط"], ["promenade", "سطح التنزه"], ["upper", "السطح العلوي"],
  ["lido", "سطح ليدو"], ["pool", "سطح المسبح"], ["sun", "سطح الشمس"], ["sky", "سطح السماء"],
  ["top", "السطح الأعلى"], ["observation", "سطح المراقبة"],
];

export function deckLabel(name, isAr) {
  const text = String(name || "").trim() || "Main Deck";
  if (!isAr) return text;
  const lower = text.toLowerCase();
  const number = lower.match(/\d+/);
  if (number && /^(deck|level)?\s*\d+\s*(deck|level)?$/.test(lower)) return `السطح ${number[0]}`;
  const hit = AR_DECKS.find(([word]) => new RegExp(`\\b${word}\\b`).test(lower));
  return hit ? hit[1] : text;
}

/**
 * The deck to open on before the traveler picks one: the deck of the cabins
 * they already hold, else the deck of the cabin type they chose earlier
 * (Cabins tab / SeShat step 1), else none (null).
 */
export function defaultDeck(decks, holds, preferredCabinType) {
  const held = (holds || []).find((h) => h?.deck)?.deck;
  if (held && decks.some((d) => d.key === held)) return held;
  const wanted = String(preferredCabinType || "").trim().toLowerCase();
  if (wanted) {
    const deck = decks.find((d) => d.zones.some((z) => z.type.toLowerCase() === wanted));
    if (deck) return deck.key;
  }
  return null;
}

/**
 * Why this cabin can't be picked right now, or null when it can:
 *   - no deck chosen yet (the 3D all-decks view) → { message, goTo }
 *   - the traveler's cabins are on another deck — one booking stays on one
 *     deck → { message, goTo, release }
 * Un-picking one of the traveler's own cabins is always allowed.
 */
export function deckBlockReason(cabin, { activeDeck, holds, decks, isAr }) {
  if (seatState(cabin) === "selected") return null;
  const copy = DECK_COPY[isAr ? "ar" : "en"];
  const nameOf = (key) => deckLabel(decks.find((d) => d.key === key)?.name || key, isAr);
  if (!activeDeck) return { message: copy.chooseDeck(nameOf(cabin.deck)), goTo: cabin.deck };
  const heldDeck = (holds || []).find((h) => h?.deck && h.deck !== cabin.deck)?.deck;
  if (heldDeck) {
    return { message: copy.otherDeck(nameOf(heldDeck), nameOf(cabin.deck)), goTo: heldDeck, release: true };
  }
  return null;
}
