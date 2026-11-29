// A cruise's sailing dates (start sailing → return sailing) are plain
// "YYYY-MM-DD" days. They're handled as calendar days here — never through
// toISOString(), which would shift them a day in timezones away from UTC.

import { pastDatesAllowed } from "./appConfig";

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** "YYYY-MM-DD" → a local Date at midnight, or null. */
export function parseDay(iso) {
  const m = ISO_DAY.exec(String(iso || ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A local Date → "YYYY-MM-DD". */
export function toIsoDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Today in local time as "YYYY-MM-DD". */
export const todayIso = () => toIsoDay(new Date());

/** "YYYY-MM-DD" plus n days (n may be negative), or "" for a bad date. */
export function addDays(iso, n) {
  const d = parseDay(iso);
  if (!d) return "";
  d.setDate(d.getDate() + n);
  return toIsoDay(d);
}

/** Whole days from a to b ("YYYY-MM-DD" each), or null. */
export function daysBetween(a, b) {
  const da = parseDay(a);
  const db = parseDay(b);
  if (!da || !db) return null;
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate())
    - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86400000);
}

const localeFor = (isAr) => (isAr ? "ar-EG" : "en-US");

/** "Oct 23, 2026" (or the Arabic equivalent); "" for no date. */
export function formatDay(iso, isAr = false, options = { month: "short", day: "numeric", year: "numeric" }) {
  const d = parseDay(iso);
  return d ? d.toLocaleDateString(localeFor(isAr), options) : "";
}

/** "Fri, Oct 23" style, for compact summaries. */
export const formatDayShort = (iso, isAr = false) =>
  formatDay(iso, isAr, { weekday: "short", month: "short", day: "numeric" });

/** "Oct 23 → Oct 26, 2026" (the year once when both days share it); "" without a start. */
export function formatRange(start, end, isAr = false) {
  if (!parseDay(start)) return "";
  if (!parseDay(end)) return formatDay(start, isAr);
  if (start.slice(0, 4) === end.slice(0, 4)) {
    return `${formatDay(start, isAr, { month: "short", day: "numeric" })} → ${formatDay(end, isAr)}`;
  }
  return `${formatDay(start, isAr)} → ${formatDay(end, isAr)}`;
}

/**
 * A sailing's last booking day: the backend's booking_closes_on, else its
 * start minus the cruise's booking close (N days before departure, 1 if unset).
 */
export function bookingClosesOn(cruise) {
  const start = cruise?.sailing_start_date;
  if (!start) return "";
  if (cruise?.booking_closes_on) return cruise.booking_closes_on;
  return addDays(start, -(Number(cruise?.booking_close_days) || 1));
}

/**
 * Where a cruise stands for travelers: "upcoming" (bookable),
 * "booking_closed" (departs soon, its booking has closed), "sailing_now"
 * (under way, nothing left to book), "sailed", or "unscheduled" (no dates
 * yet) — for the sailing they're shown. Worked out
 * from the dates on the traveler's own calendar — so a page left open past
 * midnight, or a cruise remembered from yesterday, is judged by today (the
 * backend checks again when booking).
 */
export function sailingStatus(cruise) {
  const start = cruise?.sailing_start_date;
  if (!start) return "unscheduled";
  const today = todayIso();
  if (start > today) return bookingClosesOn(cruise) >= today ? "upcoming" : "booking_closed";
  const end = cruise?.sailing_end_date || start;
  return end >= today ? "sailing_now" : "sailed";
}

/** Booking without AI books a sailing until its booking closes (testing with
 *  past dates allowed: also a sailing that has left — never a closed one). */
export const canBookSailing = (cruise) =>
  pastDatesAllowed()
    ? Boolean(cruise?.sailing_start_date) && sailingStatus(cruise) !== "booking_closed"
    : sailingStatus(cruise) === "upcoming";
