// "Explore Cruise Holidays" search on the booking-without-AI page: where to,
// travel month, nights and cruise — each a set of choices, built from the
// cruises on the page (their ports, sailing dates, length and name).

export const EMPTY_HOLIDAY_SEARCH = { places: [], months: [], nights: [], cruises: [] };

const key = (value) => String(value || "").trim().toLowerCase();

/** Where a cruise ends — its destination port (the last port of the
 * itinerary, else its destination) — as [{ key, en, ar }]. The Destination
 * choices are these destination ports. */
export function placesOf(cruise) {
  const ports = Array.isArray(cruise?.ports) ? cruise.ports : [];
  const portsAr = Array.isArray(cruise?.ports_ar) && cruise.ports_ar.length === ports.length ? cruise.ports_ar : [];
  const last = ports.length - 1;
  const en = String(ports[last] || cruise?.location || "").trim();
  if (!en) return [];
  return [{ key: key(en), en, ar: ports[last] ? portsAr[last] || "" : cruise?.location_ar || "" }];
}

/** "2026-10" — the month a cruise sets sail in (from its start sailing date). */
export const monthOf = (cruise) => String(cruise?.sailing_start_date || "").slice(0, 7);

export const nightsOf = (cruise) => {
  const n = Number(cruise?.num_nights);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const facetMatches = {
  places: (cruise, chosen) => placesOf(cruise).some((p) => chosen.includes(p.key)),
  months: (cruise, chosen) => chosen.includes(monthOf(cruise)),
  nights: (cruise, chosen) => chosen.includes(nightsOf(cruise)),
  cruises: (cruise, chosen) => chosen.includes(cruise.id),
};

/** Does a cruise fit the search? `skip` leaves one facet out (to list its options). */
export function matchesHolidaySearch(cruise, search, skip = null) {
  return Object.entries(facetMatches).every(([facet, matches]) => {
    const chosen = search?.[facet] || [];
    return facet === skip || chosen.length === 0 || matches(cruise, chosen);
  });
}

export const holidaySearchCount = (search) =>
  Object.keys(EMPTY_HOLIDAY_SEARCH).reduce((sum, facet) => sum + (search?.[facet]?.length || 0), 0);

/**
 * The choices each part of the search offers: every value found on the page,
 * with how many cruises fit it alongside the other parts already chosen (0 =
 * shown, but can't be picked).
 */
export function holidayOptions(cruises, search) {
  const count = (facet, valuesOf) => {
    const totals = new Map();
    cruises.forEach((cruise) => {
      const fits = matchesHolidaySearch(cruise, search, facet);
      valuesOf(cruise).forEach(({ value, ...info }) => {
        const entry = totals.get(value) || { value, ...info, count: 0 };
        if (fits) entry.count += 1;
        totals.set(value, entry);
      });
    });
    return [...totals.values()];
  };
  return {
    places: count("places", (c) => placesOf(c).map((p) => ({ value: p.key, en: p.en, ar: p.ar })))
      .sort((a, b) => a.en.localeCompare(b.en)),
    months: count("months", (c) => (monthOf(c) ? [{ value: monthOf(c) }] : [])),
    nights: count("nights", (c) => (nightsOf(c) ? [{ value: nightsOf(c) }] : []))
      .sort((a, b) => a.value - b.value),
    cruises: count("cruises", (c) => [{ value: c.id, en: c.title || "", ar: c.title_ar || "" }])
      .sort((a, b) => a.en.localeCompare(b.en)),
  };
}
