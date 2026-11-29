import { CalendarCheck, CalendarX, Check, CreditCard, Hash, Percent, ReceiptText, ShieldCheck, Wallet } from "lucide-react";

// The money side of a refund and the cancellation-policy rule behind it.
// refund: a record from GET /booking-refunds/* (or `refund` on a
// /booking-summary booking) — refund_amount, original_amount,
// cancellation_fee, refund_percent, refund_status, cancelled_on, refunded_at,
// policy { tier, percent, label, rule, detail, departure_date, … },
// policy_amount, amount_adjusted.

// Same tiers as the backend (booking_refund_service.REFUND_TIERS)
const POLICY_ROWS = [
  { tier: "90_plus", range: "90+ days", pct: "100%" },
  { tier: "60_89", range: "60–89 days", pct: "75%" },
  { tier: "30_59", range: "30–59 days", pct: "50%" },
  { tier: "15_29", range: "15–29 days", pct: "25%" },
  { tier: "under_15", range: "Less than 15 days", pct: "No refund" },
];

const STATUS_CHIP = {
  completed:  { text: "Refund Completed", cls: "bg-green-50 text-green-700 ring-green-200", dot: "bg-green-500" },
  processing: { text: "Refund Processing", cls: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500" },
  pending:    { text: "Refund Pending", cls: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500" },
  rejected:   { text: "Refund Rejected", cls: "bg-red-50 text-red-600 ring-red-200", dot: "bg-red-500" },
};

const METHOD_LABEL = {
  original: "Original Payment (Card/Bank)",
  stripe:   "Original Payment (Card/Bank)",
  card:     "Original Payment (Card/Bank)",
  wallet:   "iCruise Wallet",
  manual:   "Manual Refund",
};

const money = (n) =>
  `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n) => `${Number(n || 0)}%`;
const days = (n) => `${n} day${n === 1 ? "" : "s"}`;

// "2026-11-30" is a calendar day (no time zone shift); a date-time is shown in the viewer's zone
export function formatDate(value) {
  if (!value) return "";
  const day = /^\d{4}-\d{2}-\d{2}$/.exec(value);
  const date = day ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))) : new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// When the cancellation happened, against the date the policy counts from
function timing(policy) {
  const before = policy.days_before_departure;
  if (policy.departure_date && before != null) {
    return before >= 0
      ? `Cancelled ${days(before)} before the ${formatDate(policy.departure_date)} departure`
      : `Cancelled ${days(-before)} after the ${formatDate(policy.departure_date)} departure`;
  }
  if (policy.days_since_booking != null) return `Cancelled ${days(policy.days_since_booking)} after booking (flexible dates)`;
  return policy.detail || "";
}

function Tile({ icon: Icon, label, children, wide = false, mono = false }) {
  return (
    <div className={`rounded-lg bg-gray-50 border border-gray-100 px-3 py-2.5 min-w-0 ${wide ? "col-span-2" : ""}`}>
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-gray-500">
        {Icon && <Icon size={13} className="shrink-0" aria-hidden="true" />}
        {label}
      </p>
      <p className={`mt-1 font-semibold text-[#030229] ${mono ? "font-mono text-xs break-all" : "text-sm break-words"}`}>{children}</p>
    </div>
  );
}

export default function RefundBreakdown({ refund, showMethod = false, showPolicyTable = false, showStatus = true }) {
  if (!refund) return null;

  const original = Number(refund.original_amount || 0);
  const amount = Number(refund.refund_amount ?? refund.policy_amount ?? original);
  const fee = refund.cancellation_fee != null ? Number(refund.cancellation_fee) : Math.max(original - amount, 0);
  const percent = Number(refund.refund_percent || 0);
  const policy = refund.policy;
  const statusKey = (refund.refund_status || "").toLowerCase();
  const status = STATUS_CHIP[statusKey];
  const methodKey = (refund.refund_method || "").toLowerCase();
  const method = METHOD_LABEL[methodKey];
  const policyName = policy
    ? policy.label.includes("%") ? policy.label : `${policy.label} (${pct(policy.percent)})`
    : null;
  // The table row to highlight — a cancellation after departure falls under "less than 15 days"
  const tableTier = policy?.tier === "after_departure" ? "under_15" : policy?.tier;
  const onTable = POLICY_ROWS.some((row) => row.tier === tableTier);
  const refunded = amount > 0;
  const tone = refunded
    ? { card: "bg-gradient-to-br from-emerald-50 to-white border-emerald-200", amount: "text-emerald-700",
        pill: "bg-emerald-600 text-white", bar: "bg-emerald-500" }
    : { card: "bg-gradient-to-br from-rose-50 to-white border-rose-200", amount: "text-rose-600",
        pill: "bg-rose-600 text-white", bar: "bg-rose-500" };
  const refundedOn = statusKey === "completed"
    ? formatDate(refund.refunded_at) || "—"
    : statusKey === "rejected" ? "Not refunded" : "Not yet — pending approval";

  let adjustedNote = null;
  if (refund.amount_adjusted && policy) {
    adjustedNote = amount === 0 && refund.eligibility === "Not Eligible"
      ? `Marked Not Eligible by the admin — the policy alone would refund ${money(refund.policy_amount)} (${pct(policy.percent)}).`
      : `The admin set this amount by hand — the policy amount is ${money(refund.policy_amount)} (${pct(policy.percent)}).`;
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
            <ReceiptText size={16} aria-hidden="true" />
          </span>
          <h4 className="font-semibold text-[#111827]">Refund Details</h4>
        </div>
        {showStatus && status && (
          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ring-1 ${status.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
            {status.text}
          </span>
        )}
      </div>

      {/* Amount */}
      <div className={`rounded-xl border p-4 ${tone.card}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Refund Amount</p>
            <p className={`text-2xl font-bold leading-tight mt-0.5 ${tone.amount}`}>{money(amount)}</p>
            <p className="text-sm text-gray-600 mt-0.5">of {money(original)} paid</p>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${tone.pill}`}>{pct(percent)}</span>
        </div>
        <div className="mt-3 h-2 rounded-full bg-gray-200/70 overflow-hidden" aria-hidden="true">
          <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-gray-500">
          {refunded ? `${pct(percent)} refunded` : "Nothing refunded"}
          {fee > 0 && ` · ${money(fee)} retained fee`}
        </p>
      </div>

      {/* The policy rule behind it */}
      {policy && (
        <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 flex gap-3">
          <ShieldCheck size={18} className="text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">Refund Policy Applied</p>
            <p className="text-sm text-[#030229] mt-0.5">
              <span className={`font-semibold ${policy.share > 0 ? "text-emerald-700" : "text-rose-600"}`}>{policyName}</span>
              <span className="text-gray-500"> · {policy.rule}</span>
            </p>
            <p className="text-xs text-gray-600 mt-0.5">{timing(policy)}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Tile icon={Percent} label="Refund Percentage">{pct(percent)}</Tile>
        <Tile icon={ReceiptText} label="Retained Fee">{money(fee)}</Tile>
        <Tile icon={CalendarX} label="Cancelled On">{formatDate(refund.cancelled_on || refund.requested_on) || "—"}</Tile>
        <Tile icon={CalendarCheck} label="Refunded On">
          <span className={statusKey === "completed" ? "text-emerald-700" : "text-gray-500 font-medium"}>{refundedOn}</span>
        </Tile>
        {showMethod && method && (
          <Tile icon={methodKey === "wallet" ? Wallet : CreditCard} label="Refund To" wide>{method}</Tile>
        )}
        {statusKey === "completed" && refund.transaction_id && (
          <Tile icon={Hash} label="Transaction ID" wide mono>{refund.transaction_id}</Tile>
        )}
      </div>

      {adjustedNote && (
        <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">{adjustedNote}</p>
      )}

      {showPolicyTable && onTable && (
        <div className="rounded-xl border border-gray-200 overflow-hidden">
          <p className="px-3.5 py-2 bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600">
            Cancellation Policy — cancelled before the cruise
          </p>
          <ul className="divide-y divide-gray-100">
            {POLICY_ROWS.map((row) => {
              const applied = row.tier === tableTier;
              return (
                <li key={row.tier}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2 text-sm ${
                    applied ? "bg-blue-50 font-semibold text-[#2563EB]" : "text-[#030229]"}`}>
                  <span className="flex items-center gap-2 min-w-0">
                    {applied && <Check size={14} strokeWidth={3} className="shrink-0" aria-hidden="true" />}
                    {row.range}
                    {applied && <span className="text-[10px] uppercase tracking-wider rounded bg-[#2563EB] text-white px-1.5 py-0.5">Applied</span>}
                  </span>
                  <span className="shrink-0">{row.pct}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
