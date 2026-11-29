import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X, Check, Hourglass, ChevronDown, ArrowRight } from "lucide-react";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// What the search looks in — also what it suggests while typing
const REVENUE_SEARCH_FIELDS = [
  { kind: "Booking ID", get: (r) => r.booking_reference },
  { kind: "Partner", get: (r) => r.partner_name },
  { kind: "Cruise", get: (r) => r.cruise_name },
  { kind: "User", get: (r) => r.traveler_name },
];

const money = (n) =>
  `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const fmtDate = (s) => {
  if (!s) return "—";
  const d = new Date(`${String(s).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? s
    : d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
};

// Row status = the partner payout: pending until it's paid from Partner Payouts.
const STATUS_LABEL = { pending: "Pending", processed: "Confirmed" };
const STATUS_CLASS = {
  pending:   "bg-[#FFF7E6] text-[#D97706] border-[#FCD9A5]",
  processed: "bg-[#E8F8EE] text-[#12B76A] border-[#A6F4C5]",
};

const shortDate = (s) => {
  if (!s) return "";
  const d = new Date(`${String(s).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

// The booking's payment as Partner Payouts has it (paid, or when it will be)
const payoutLine = (r) => {
  switch (r.payout_state) {
    case "paid":       return { text: `Paid ${shortDate(r.payout_date)}${r.payout_method ? ` · ${r.payout_method}` : ""}`, cls: "text-[#12B76A]" };
    case "scheduled":  return { text: `Auto Pay on ${shortDate(r.payout_date)}`, cls: "text-[#4F46E5]" };
    case "processing": return { text: "Payment in progress", cls: "text-[#2563EB]" };
    case "cancelled":  return { text: "Last payment cancelled", cls: "text-[#DC2626]" };
    case "due":        return { text: r.payout_date ? `Due since ${shortDate(r.payout_date)}` : "Payment due", cls: "text-[#D97706]" };
    case "upcoming":   return { text: `Pays on ${shortDate(r.payout_date)}`, cls: "text-gray-500" };
    default:           return null;
  }
};
// What the partner got: the amount paid (after Stripe's fees) once paid, else their share
const paidOut = (r) => (r.payout_state === "paid" && r.payout_paid_amount != null ? r.payout_paid_amount : r.partner_payout);

function StatusCell({ r, className = "" }) {
  const line = payoutLine(r);
  return (
    <div className={className}>
      <span className={`inline-block px-3 py-1 rounded-full border text-xs font-semibold ${STATUS_CLASS[r.payout_status]}`}>
        {STATUS_LABEL[r.payout_status]}
      </span>
      {line && <p className={`text-[11px] mt-1 font-medium whitespace-nowrap ${line.cls}`}>{line.text}</p>}
    </div>
  );
}

function PayoutAmount({ r }) {
  return (
    <>
      <span className="font-semibold text-[#141414]">{money(paidOut(r))}</span>
      {r.payout_state === "paid" && r.payout_fee > 0 && (
        <span className="block text-[11px] font-normal text-gray-500">after {money(r.payout_fee)} Stripe fees</span>
      )}
      {/* Still to pay: what the partner receives after Stripe's fees — as Partner Payouts shows it */}
      {r.payout_state !== "paid" && r.payout_estimated_fee > 0 && (
        <span className="block text-[11px] font-normal text-gray-500">receives {money(r.payout_estimated_net)}</span>
      )}
    </>
  );
}

const commissionShare = (r) =>
  r.commission_type === "percentage" ? "Percentage of booking"
  : r.commission_type === "flat"     ? "Flat amount"
  : "No commission";

const commissionRate = (r) =>
  r.commission_type === "percentage" ? `${r.commission_pct}%`
  : r.commission_type === "flat"     ? `Flat ${money(r.commission)}`
  : "0%";

function Field({ label, value, strong = false }) {
  return (
    <div>
      <p className="text-[12px] font-semibold text-[#141414] mb-1">{label}</p>
      <div className={`w-full rounded-lg bg-[#EEF4FF] border border-[#DCE7FB] px-3 py-2.5 text-sm break-words ${strong ? "font-bold text-[#141414]" : "text-[#374151]"}`}>
        {value || "—"}
      </div>
    </div>
  );
}

function Switch({ checked, onChange, label }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer select-none text-sm text-[#4B5563]">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-5 rounded-full transition-colors ${checked ? "bg-[#12B76A]" : "bg-gray-300"}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : ""}`} />
      </button>
    </label>
  );
}

/* ── Commission & Payout Details popup (read-only — partners are paid from
      Partner Management → Partner Payouts) ───────────────────────────────── */
function PayoutDetailsModal({ row, onClose }) {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const processed = row.payout_status === "processed";
  const paymentReceived = row.payment_status === "received";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div
        className="bg-white rounded-2xl w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
          <h3 className="text-lg font-bold text-[#141414]">Commission &amp; Payout Details</h3>
          <button type="button" onClick={onClose} aria-label="Close"
            className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <Field label="Booking ID:" value={row.booking_reference} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Partner:" value={row.partner_name} />
            <Field label="Cruise:" value={row.cruise_name} />
            <Field label="Booking Amount:" value={money(row.amount)} />
            <Field label="Commission Share:" value={commissionShare(row)} />
          </div>
          <Field label="Commission Rate:" value={commissionRate(row)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="iCruise Commission:" value={money(row.commission)} />
            <Field label="Partner Payout:" value={money(row.partner_payout)} strong />
          </div>

          <div className="space-y-2 pt-1 text-[13px]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#374151]">Payment Status:</span>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${paymentReceived ? STATUS_CLASS.processed : STATUS_CLASS.pending}`}>
                {paymentReceived ? <><Check size={12} strokeWidth={3} /> Payment Received</> : row.payment_status}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-[#374151]">Payout Status:</span>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${STATUS_CLASS[row.payout_status]}`}>
                {processed ? <><Check size={12} strokeWidth={3} /> Payout Completed</> : <><Hourglass size={12} /> Pending Payout</>}
              </span>
            </div>
          </div>

          {/* The payment in Partner Payouts */}
          <div className="rounded-xl border border-gray-100 bg-[#FAFBFD] px-4 py-3 text-[13px] space-y-1.5">
            {(processed ? [
              ["Paid On", fmtDate(row.payout_date || row.payout_processed_at)],
              ["Paid By", row.payout_method],
              ["Amount Paid", money(paidOut(row))],
              row.payout_fee > 0 && ["Stripe Payout Fees", `− ${money(row.payout_fee)}`],
              ["Sailing", row.sailing_label],
              ["Payment Ref", row.payout_reference],
              row.payout_transfer_id && ["Stripe Transfer", row.payout_transfer_id],
              row.payout_transfer_reference && ["Transfer Ref", row.payout_transfer_reference],
            ] : [
              ["Sailing", row.sailing_label],
              row.payout_estimated_fee > 0 && ["Stripe Payout Fees (est.)", `− ${money(row.payout_estimated_fee)}`],
              row.payout_estimated_fee > 0 && ["Partner Receives", money(row.payout_estimated_net)],
              ["Payment Date", row.payout_state === "scheduled" ? `${fmtDate(row.payout_date)} · Auto Pay scheduled`
                : row.payout_date ? `${fmtDate(row.payout_date)} (the day before the sailing)` : "Any day (flexible dates)"],
              row.payout_state === "cancelled" && ["Last Attempt", `Cancelled — ${row.payout_reason || "see Partner Payouts"}`],
            ]).filter(Boolean).map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-3">
                <span className="text-gray-500 shrink-0">{label}</span>
                <span className={`font-semibold text-right break-all ${label === "Last Attempt" ? "text-red-600" : "text-[#141414]"}`}>{value || "—"}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="px-6 pb-6 flex justify-end">
          <button
            type="button"
            onClick={() => navigate("/partner-management", { state: {
              scrollTo: "sec-partner-payouts",
              payoutPartner: row.partner_id,
              // the sailing's row in Partner Payouts (same key) — it blinks there
              payoutRow: `${row.partner_id}-${row.cruise_id}-${row.sailing_start || "flexible"}`,
            } })}
            className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2"
          >
            Open in Partner Payouts <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Revenue & Commission Management (admin) ───────────────────────────────── */
export default function RevenueCommissionManagement() {
  const [rows, setRows]               = useState([]);
  const [loading, setLoading]         = useState(true);
  const [loadError, setLoadError]     = useState("");
  const [search, setSearch]           = useState("");
  const [statusFilter, setStatusFilter] = useState("");   // "" | pending | processed
  const [chartView, setChartView]     = useState(false);
  const [selected, setSelected]       = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`${BASE}/revenue/commission-payouts`, { credentials: "include" });
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error(data.detail || "Unable to load commission data");
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      setRows([]);
      setLoadError(e.message || "Unable to load commission data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchesSearch = !q || [r.booking_reference, r.partner_name, r.cruise_name, r.traveler_name]
        .some((v) => String(v || "").toLowerCase().includes(q));
      const matchesStatus = !statusFilter || r.payout_status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [rows, search, statusFilter]);

  const chartData = useMemo(() => filtered.map((r) => ({
    name: (r.booking_reference || "").replace(/^BK-\d{4}-/, "BK-"),
    amount: r.amount,
    commission: r.commission,
    payout: r.partner_payout,
  })), [filtered]);

  const emptyText = loadError || (rows.length === 0 ? "No partner bookings to pay out yet" : "No results match your filters");

  return (
    <div className="bg-white rounded-2xl shadow-sm p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-lg font-semibold text-[#141414]">Revenue &amp; Commission Management</h2>
        <Switch checked={chartView} onChange={setChartView} label="Chart View" />
      </div>

      {/* Search + Status */}
      <div className="rounded-xl border border-gray-100 bg-[#FAFBFD] p-3 sm:p-4 mb-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <SearchSuggest value={search} onChange={setSearch} rows={rows} fields={REVENUE_SEARCH_FIELDS} className="flex-1 min-w-0">
          {(input) => (
            <div className="flex items-center w-full bg-white border border-gray-200 px-3 py-2.5 rounded-lg">
              <Search size={17} className="text-gray-400 shrink-0" />
              <input
                type="text"
                aria-label="Search commission payouts"
                placeholder="Search by Booking ID/ User Name/ Cruise Name.."
                className="ml-2 w-full bg-transparent outline-none text-sm text-[#4B5563]"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                {...input}
              />
            </div>
          )}
        </SearchSuggest>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm text-[#374151]">Status:</span>
          {/* Same white / gray dropdown as the page filters and the partner side */}
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="appearance-none bg-white border border-[#E5E7EB] text-[#374151] text-sm font-medium px-4 py-2.5 pr-9 rounded-lg cursor-pointer shadow-sm outline-none focus:border-[#2563EB] min-w-[160px]"
            >
              <option value="">Select an option</option>
              <option value="pending">Pending</option>
              <option value="processed">Confirmed</option>
            </select>
            <ChevronDown className="absolute right-2.5 top-3 h-4 w-4 text-[#374151] pointer-events-none" />
          </div>
        </div>
      </div>

      {loading ? (
        <p className="py-10 text-center text-gray-400 text-sm">Loading commission data…</p>
      ) : filtered.length === 0 ? (
        <p className={`py-10 text-center text-sm ${loadError ? "text-red-500" : "text-gray-400"}`}>{emptyText}</p>
      ) : chartView ? (
        /* ── Chart view: amount / commission / payout per booking ── */
        <div className="rounded-xl border border-gray-100 p-3 sm:p-4 overflow-x-auto">
          <div style={{ minWidth: Math.max(560, chartData.length * 110), height: 320 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF0F4" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6B7280" }} />
                <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
                <Tooltip formatter={(v) => money(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="amount" name="amount" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="commission" name="commission" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                <Bar dataKey="payout" name="payout" fill="#059669" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block rounded-xl border border-gray-100 overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FAFBFD] sticky top-0">
                <tr className="text-left text-[#141414]">
                  <th className="px-4 py-3 font-semibold">Booking ID</th>
                  <th className="px-4 py-3 font-semibold">Partner Name</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Commission</th>
                  <th className="px-4 py-3 font-semibold">Partner Payout</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.booking_reference} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-semibold text-[#141414]"><HighlightText text={r.booking_reference} query={search} /></td>
                    <td className="px-4 py-3 text-[#374151]"><HighlightText text={r.partner_name || "—"} query={search} /></td>
                    <td className="px-4 py-3 text-[#6B7280]">{fmtDate(r.booking_date)}</td>
                    <td className="px-4 py-3 font-semibold text-[#141414]">{money(r.amount)}</td>
                    <td className="px-4 py-3 text-[#374151]">{money(r.commission)}</td>
                    <td className="px-4 py-3"><PayoutAmount r={r} /></td>
                    <td className="px-4 py-3"><StatusCell r={r} /></td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => setSelected(r)}
                        className="text-[#2563EB] font-semibold underline underline-offset-2 hover:text-[#1D4ED8]">
                        View Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-3 max-h-[480px] overflow-y-auto">
            {filtered.map((r) => (
              <div key={r.booking_reference} className="rounded-xl border border-gray-100 p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#141414]"><HighlightText text={r.booking_reference} query={search} /></span>
                  <StatusCell r={r} className="text-right" />
                </div>
                {[
                  ["Partner", <HighlightText text={r.partner_name || "—"} query={search} />],
                  ["Date", fmtDate(r.booking_date)],
                  ["Amount", money(r.amount)],
                  ["Commission", money(r.commission)],
                  ["Partner Payout", <PayoutAmount r={r} />],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <span className="text-gray-500">{k}</span>
                    <span className="text-[#141414] font-medium text-right">{v}</span>
                  </div>
                ))}
                <button type="button" onClick={() => setSelected(r)}
                  className="text-[#2563EB] font-semibold underline underline-offset-2">
                  View Details
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {selected && (
        <PayoutDetailsModal
          row={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
