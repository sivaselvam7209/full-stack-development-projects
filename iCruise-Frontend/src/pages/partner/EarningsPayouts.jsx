import { useState, useEffect, useCallback, useRef } from "react";
import { Search, ChevronDown, X, Check, Clock } from "lucide-react";
import earningsIcon from "@/assets/Earnings.png";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const SEARCH_FIELDS = [
  { kind: "Booking ID", get: (r) => r.booking_reference },
  { kind: "User", get: (r) => r.traveler_name },
  { kind: "Cruise", get: (r) => r.cruise_name },
];

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const EMPTY_SUMMARY = {
  total_booking_revenue: 0,
  commission_paid: 0,
  total_partner_earnings: 0,
  pending_payout: 0,
};

// One card per summary figure — same money-bag icon, tinted to the card colour
const CARDS = [
  { key: "total_booking_revenue",  label: "Total Booking Revenue",  color: "#2563EB", bg: "#EEF4FF", iconBg: "#DBE6FF", border: "#2563EB" },
  { key: "commission_paid",        label: "Commission Paid",        color: "#10B981", bg: "#ECFDF5", iconBg: "#CFF5E4", border: "#10B981" },
  { key: "total_partner_earnings", label: "Total Partner Earnings", color: "#8B5CF6", bg: "#F5F2FF", iconBg: "#E4DCFF", border: "#8B5CF6" },
  { key: "pending_payout",         label: "Pending Payout",         color: "#F5B800", bg: "#FFFAE6", iconBg: "#FFF0B8", border: "#FCE38A" },
];

const STATUS_OPTIONS = ["All", "Confirmed", "Pending"];
const STATUS_COLOR = { Confirmed: "#16A34A", Pending: "#E0A100" };

const money = (value) => {
  const n = Number(value) || 0;
  const abs = Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}$${abs}`;
};

const formatDate = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
};

function MoneyBagIcon({ color, bg }) {
  return (
    <div className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: bg }}>
      <span
        aria-hidden="true"
        className="block w-6 h-6"
        style={{
          backgroundColor: color,
          WebkitMask: `url(${earningsIcon}) center / contain no-repeat`,
          mask: `url(${earningsIcon}) center / contain no-repeat`,
        }}
      />
    </div>
  );
}

/** Money trail of one booking: paid → commission deducted → payout. */
function HistoryModal({ bookingReference, onClose }) {
  // { ref, data } / { ref, error } — tagged with the booking it belongs to, so a
  // stale response can never be shown for another booking.
  const [result, setResult] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE}/partner/earnings-payouts/${encodeURIComponent(bookingReference)}/history`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Failed to load history (${r.status})`))))
      .then((data) => { if (!cancelled) setResult({ ref: bookingReference, data }); })
      .catch((e) => { if (!cancelled) setResult({ ref: bookingReference, error: e.message }); });
    return () => { cancelled = true; };
  }, [bookingReference]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const current = result?.ref === bookingReference ? result : null;
  const data = current?.data;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Payout history for ${bookingReference}`}
    >
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-[#141414]">Payout History</h3>
            <p className="text-sm text-gray-500 mt-0.5 break-words">
              {bookingReference}
              {data?.cruise_name ? ` · ${data.cruise_name}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto">
          {!current ? (
            <p className="py-8 text-center text-sm text-gray-400">Loading history…</p>
          ) : current.error ? (
            <p className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg px-4 py-3">{current.error}</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3 mb-6">
                {[
                  ["Booking Amount", money(data.booking_amount), "#141414"],
                  ["Commission", money(data.commission), "#141414"],
                  ["Payout", money(data.payout), STATUS_COLOR[data.status] || "#141414"],
                ].map(([label, value, color]) => (
                  <div key={label} className="bg-[#F8F8F8] rounded-lg px-3 py-2.5">
                    <p className="text-[11px] text-gray-500">{label}</p>
                    <p className="text-sm font-bold mt-0.5" style={{ color }}>{value}</p>
                  </div>
                ))}
              </div>

              <ol className="relative">
                {(data.events || []).map((event, i, list) => (
                  <li key={event.key} className="relative flex gap-3 pb-5 last:pb-0">
                    {i < list.length - 1 && (
                      <span className="absolute left-[13px] top-7 bottom-0 w-px bg-gray-200" aria-hidden="true" />
                    )}
                    <span
                      className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                        event.done ? "bg-[#DCFCE7] text-[#16A34A]" : "bg-[#FEF3C7] text-[#D97706]"
                      }`}
                    >
                      {event.done ? <Check size={14} strokeWidth={3} /> : <Clock size={14} />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-semibold text-[#141414]">{event.title}</p>
                        <p className={`text-sm font-semibold shrink-0 ${Number(event.amount) < 0 ? "text-red-500" : "text-[#141414]"}`}>
                          {money(event.amount)}
                        </p>
                      </div>
                      {event.detail && <p className="text-xs text-gray-500 mt-0.5 break-words">{event.detail}</p>}
                      <p className="text-xs text-gray-400 mt-0.5">{event.date ? formatDate(event.date) : "Not yet"}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Partner "Earnings & Payouts" (Bookings page, below Booking Insights):
 * what each confirmed booking on the partner's cruises brought in, what iCruise
 * kept as commission, and whether the partner's share has been paid out.
 * refreshSignal: bump it to reload (e.g. on a live notification).
 */
export default function EarningsPayouts({ refreshSignal = 0 }) {
  // Last response, tagged with the filters it answers: "loading" is derived
  // (the filters changed and their answer hasn't arrived) instead of stored.
  const [result, setResult] = useState({ key: null, summary: EMPTY_SUMMARY, rows: [], error: "" });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(""); // debounced search sent to the API
  const [status, setStatus] = useState("All");
  const [statusOpen, setStatusOpen] = useState(false);
  const [historyRef, setHistoryRef] = useState(null);
  const statusBoxRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filterKey = `${status}|${query}`;

  useEffect(() => {
    let cancelled = false; // a newer search / refresh supersedes this request
    const params = new URLSearchParams();
    if (query) params.set("search", query);
    if (status !== "All") params.set("status", status.toLowerCase());
    fetch(`${BASE}/partner/earnings-payouts?${params}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Failed to load earnings (${r.status})`))))
      .then((data) => {
        if (cancelled) return;
        setResult({
          key: filterKey,
          summary: { ...EMPTY_SUMMARY, ...(data.summary || {}) },
          rows: Array.isArray(data.rows) ? data.rows : [],
          error: "",
        });
      })
      .catch((e) => {
        if (cancelled) return;
        setResult((prev) => ({ ...prev, key: filterKey, rows: [], error: e.message }));
      });
    return () => { cancelled = true; };
  }, [query, status, filterKey, refreshSignal]);

  const loading = result.key !== filterKey;
  const { summary, rows, error } = result;

  // Close the status dropdown on an outside click
  useEffect(() => {
    if (!statusOpen) return;
    const onDown = (e) => {
      if (statusBoxRef.current && !statusBoxRef.current.contains(e.target)) setStatusOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [statusOpen]);

  const closeHistory = useCallback(() => setHistoryRef(null), []);
  const emptyText = query || status !== "All" ? "No earnings match your search" : "No earnings yet";

  return (
    <>
      <div className="mb-6">
        <h2 className="text-2xl font-bold mb-2">Earnings &amp; Payouts</h2>
        <p className="text-[var(--color-text-muted)] text-sm">Manage Earnings &amp; payouts</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {CARDS.map((card) => (
          <div
            key={card.key}
            className="rounded-xl border px-5 py-4 flex items-center gap-4 min-w-0"
            style={{ backgroundColor: card.bg, borderColor: card.border }}
          >
            <MoneyBagIcon color={card.color} bg={card.iconBg} />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#4B5563] truncate">{card.label}</p>
              <p className="text-2xl font-bold leading-tight truncate" style={{ color: card.color }}>
                {money(summary[card.key])}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-5 mb-6 bg-white py-4 px-6 rounded-xl shadow-sm">
        <SearchSuggest value={search} onChange={setSearch} rows={rows} fields={SEARCH_FIELDS} className="flex-1 min-w-[180px] max-w-xl">
          {(input) => (
            <div className="flex items-center py-2.5 px-2 rounded-md w-full">
              <Search size={18} color="#94a3b8" className="shrink-0" />
              <input
                className="border-none bg-transparent outline-none ml-2 w-full min-w-0 text-sm"
                type="text"
                placeholder="Search by Booking ID/ User Name/ Cruise Name..."
                aria-label="Search earnings"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value.replace(/[^\p{L}\p{N}\-_ ]/gu, ""))}
                {...input}
              />
            </div>
          )}
        </SearchSuggest>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-sm text-[#141414] font-medium">Status:</span>
          <div className="relative" ref={statusBoxRef}>
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={statusOpen}
              onClick={() => setStatusOpen((open) => !open)}
              className="flex items-center justify-between gap-2 border border-[#2563EB] text-[#2563EB] py-2.5 px-4 rounded-md w-[160px] cursor-pointer font-medium text-sm bg-white"
            >
              <span className="truncate">{status === "All" ? "Select an option" : status}</span>
              <ChevronDown size={16} className="shrink-0" />
            </button>
            {statusOpen && (
              <div
                role="listbox"
                className="absolute top-full right-0 w-full bg-white rounded-md shadow-md z-20 mt-1 py-2 border border-gray-300"
              >
                {STATUS_OPTIONS.map((option) => (
                  <div
                    key={option}
                    role="option"
                    aria-selected={status === option}
                    className="px-4 py-2.5 text-sm text-[#141414] cursor-pointer hover:bg-slate-100"
                    onClick={() => { setStatus(option); setStatusOpen(false); }}
                  >
                    {option === "All" ? "Select an option" : option}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {error && !loading && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg px-4 py-3">{error}</div>
      )}

      <div className="bg-white rounded-xl p-6 shadow-sm">
        <h3 className="text-lg font-bold text-[#141414] mb-4">Earnings &amp; Payout</h3>

        {/* Table — desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr>
                {["Booking ID", "Date", "Booking Amount", "Commission", "Payout", "Status", "History"].map((h) => (
                  <th key={h} className="px-4 py-3.5 text-left text-[13px] font-semibold text-[#141414] border-b border-[#141414] bg-[#fafafa]">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-sm text-gray-400">Loading earnings…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-sm text-gray-400">{emptyText}</td></tr>
              ) : rows.map((row) => (
                <tr key={row.booking_reference} className="hover:bg-[#f8fafc] transition-colors">
                  <td className="px-4 py-3.5 text-sm border-b border-[#f1f5f9] text-[#1e293b]"><HighlightText text={row.booking_reference} query={query} /></td>
                  <td className="px-4 py-3.5 text-sm border-b border-[#f1f5f9] text-[#1e293b] whitespace-nowrap">{formatDate(row.date)}</td>
                  <td className="px-4 py-3.5 text-sm border-b border-[#f1f5f9] text-[#1e293b]">{money(row.booking_amount)}</td>
                  <td className="px-4 py-3.5 text-sm border-b border-[#f1f5f9] text-[#1e293b]">{money(row.commission)}</td>
                  <td className="px-4 py-3.5 text-sm border-b border-[#f1f5f9] text-[#1e293b]">{money(row.payout)}</td>
                  <td className="px-4 py-3.5 text-sm border-b border-[#f1f5f9] font-bold" style={{ color: STATUS_COLOR[row.status] || "#64748b" }}>
                    {row.status}
                  </td>
                  <td className="px-4 py-3.5 text-sm border-b border-[#f1f5f9]">
                    <button
                      type="button"
                      onClick={() => setHistoryRef(row.booking_reference)}
                      className="font-bold text-[#141414] underline underline-offset-2 hover:text-[#2563EB] cursor-pointer"
                    >
                      View History
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Cards — mobile */}
        <div className="block md:hidden space-y-3">
          {loading ? (
            <p className="text-center py-8 text-sm text-gray-400">Loading earnings…</p>
          ) : rows.length === 0 ? (
            <p className="text-center py-8 text-sm text-gray-400">{emptyText}</p>
          ) : rows.map((row) => (
            <div key={row.booking_reference} className="border border-gray-100 rounded-xl p-4 text-sm space-y-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-[#141414] break-all"><HighlightText text={row.booking_reference} query={query} /></span>
                <span className="font-bold shrink-0" style={{ color: STATUS_COLOR[row.status] || "#64748b" }}>{row.status}</span>
              </div>
              {[
                ["Date", formatDate(row.date)],
                ["Booking Amount", money(row.booking_amount)],
                ["Commission", money(row.commission)],
                ["Payout", money(row.payout)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span className="text-gray-500 font-medium">{label}</span>
                  <span className="text-[#1e293b] text-right">{value}</span>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setHistoryRef(row.booking_reference)}
                className="font-bold text-[#141414] underline underline-offset-2"
              >
                View History
              </button>
            </div>
          ))}
        </div>
      </div>

      {historyRef && <HistoryModal bookingReference={historyRef} onClose={closeHistory} />}
    </>
  );
}
