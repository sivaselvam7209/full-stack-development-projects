// Text matching shared by the dashboard searches (listing search, top-bar
// module search): how well a text matches what was typed, and how close a
// misspelling is.

/** 0 = the text starts with q, 1 = a word starts with q, 2 = q is anywhere, -1 = no match. */
export function rankMatch(text, q) {
  const t = String(text || "").toLowerCase();
  if (!q) return -1;
  if (t.startsWith(q)) return 0;
  if (t.split(/[\s,/()&–-]+/).some((word) => word.startsWith(q))) return 1;
  return t.includes(q) ? 2 : -1;
}

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** Typos: fewest letters to change to turn q into the text, one of its words, or the start of one. */
export function closeness(text, q) {
  const t = String(text || "").toLowerCase();
  let best = Infinity;
  for (const word of [t, ...t.split(/\s+/)]) {
    best = Math.min(best, editDistance(q, word), editDistance(q, word.slice(0, q.length)));
  }
  return best;
}

/** How many typos still count as "did you mean": 1 for short words, 2 for longer ones. */
export const typoAllowance = (q) => (q.length <= 4 ? 1 : 2);
