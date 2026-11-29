/**
 * Shows text with every occurrence of the searched words marked (any case) —
 * used by the dashboard searches: suggestions, result rows and cards.
 * An ID search ("#12") marks nothing.
 */
export default function HighlightText({ text, query }) {
  const value = text == null ? "" : String(text);
  const q = String(query || "").trim().toLowerCase();
  if (!q || /^#\d*$/.test(q) || !value) return value;

  const parts = [];
  const lower = value.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, at + q.length)) {
    if (at > from) parts.push(value.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-[3px] bg-[#DBEAFE] px-px font-semibold text-[#1D4ED8]">
        {value.slice(at, at + q.length)}
      </mark>
    );
    from = at + q.length;
  }
  if (!parts.length) return value;
  if (from < value.length) parts.push(value.slice(from));
  return <>{parts}</>;
}
