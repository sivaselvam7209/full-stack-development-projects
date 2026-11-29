// Suggestion lists for the dashboard search boxes (see components/SearchSuggest.jsx).

import { closeness, rankMatch, typoAllowance } from "./searchMatch";

const MAX = 8;

// One suggestion per distinct value, under the first field it appears in
export function optionsFromRows(rows, fields) {
  const seen = new Map();
  for (const row of rows || []) {
    fields.forEach((field, order) => {
      const values = [].concat(field.get(row) ?? []);
      for (const value of values) {
        const text = String(value ?? "").trim();
        if (!text || text === "—") continue;
        const key = text.toLowerCase();
        if (!seen.has(key)) seen.set(key, { key, text, kind: field.kind, order });
      }
    });
  }
  return [...seen.values()];
}

export function defaultSuggest(options, q, { matchKind = false } = {}) {
  if (!q) return { list: [], fuzzy: false };
  const hits = [];
  options.forEach((option, i) => {
    const byText = rankMatch(option.text, q);
    const byKind = matchKind ? rankMatch(option.kind, q) : -1;
    const score = byText >= 0 ? byText : byKind >= 0 ? 3 + byKind : -1;
    if (score >= 0) hits.push({ option, score, i });
  });
  if (hits.length) {
    hits.sort((a, b) => a.score - b.score
      || (a.option.order ?? 0) - (b.option.order ?? 0)
      || (matchKind ? a.i - b.i : a.option.text.localeCompare(b.option.text, undefined, { numeric: true })));
    return { list: hits.slice(0, MAX).map((h) => h.option), fuzzy: false };
  }
  if (q.length < 3 || /^[\d\s-]+$/.test(q)) return { list: [], fuzzy: false };
  const close = options
    .map((option, i) => ({
      option, i,
      d: Math.min(closeness(option.text, q), matchKind ? closeness(option.kind, q) : Infinity),
    }))
    .filter((c) => c.d <= typoAllowance(q))
    .sort((a, b) => a.d - b.d || a.i - b.i);
  return { list: close.slice(0, 5).map((c) => c.option), fuzzy: close.length > 0 };
}
