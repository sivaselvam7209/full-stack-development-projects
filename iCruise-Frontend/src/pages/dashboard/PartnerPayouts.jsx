import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { AlertCircle, CalendarClock, ChevronDown, ChevronUp, Eye, EyeOff, ShieldAlert, ShieldCheck } from "lucide-react";
import thumbsUpImg from "@/assets/thumbsup.png";
import { Field, ModalShell } from "./PartnerAccountDetails";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// Any ISO currency, named by the browser (e.g. VND → Vietnamese Dong)
const currencyTitle = (code) => {
  try { return new Intl.DisplayNames(["en"], { type: "currency" }).of(code) || code; } catch { return code; }
};
const STATUS_FILTERS = [
  { value: "all", label: "All payments" },
  { value: "upcoming", label: "Upcoming" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];
const CRUISE_STATUS = {
  upcoming:  { label: "Upcoming Sailing",  cls: "bg-blue-50 text-blue-700" },
  sailing:   { label: "Sailing",           cls: "bg-emerald-50 text-emerald-700" },
  completed: { label: "Sailing Completed", cls: "bg-gray-100 text-gray-700" },
  flexible:  { label: "Flexible Dates",    cls: "bg-amber-50 text-amber-700" },
};
const PROVIDER = { stripe: "Stripe", manual: "Manual Pay" };

const fmtDate = (iso) => (iso
  ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
  : "");
const money = (value) => `$${(Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const maskTail = (value) => {
  const s = String(value || "");
  return s.length <= 4 ? s : `${"*".repeat(8)}${s.slice(-4)}`;
};
const countryName = (code) => {
  if (!code) return "—";
  try { return `${new Intl.DisplayNames(["en"], { type: "region" }).of(code)} (${code})`; } catch { return code; }
};
const currencyName = (code) => (code ? `${code} — ${currencyTitle(code)}` : "No bank account");
const bankLine = (account) => (account ? `${account.bank_name} · ****${String(account.account_number).slice(-4)} · ${account.currency}` : "—");
const paidBy = (payment) => (payment.mode === "manual" ? "Manual Pay"
  : payment.provider ? `Auto Pay · ${PROVIDER[payment.provider] || payment.provider}` : payment.mode === "auto" ? "Auto Pay" : undefined);
// Upcoming filter = anything not paid yet and not cancelled
const filterBucket = (status) => (["upcoming", "due", "scheduled", "processing"].includes(status) ? "upcoming" : status);
const owedOf = (row) => row.due_amount + row.upcoming_amount;

// A sailing row's payment status
function paymentText(row) {
  const payment = row.payment;
  const via = PROVIDER[row.provider] || "Stripe";
  switch (payment.status) {
    case "completed":
      return { text: `Payment completed on ${fmtDate(payment.date)}`, color: "#10B981", sub: paidBy(payment) };
    case "scheduled":
      return { text: `Auto pay scheduled for ${fmtDate(payment.date)}`, color: "#4F46E5", sub: `${via} pays the sailing that morning` };
    case "processing":
      return { text: "Payment in progress", color: "#2563EB" };
    case "cancelled":
      return { text: `Payment cancelled on ${fmtDate(payment.date)}`, color: "#DC2626", sub: payment.reason };
    case "due":
      return { text: payment.date ? `Payment due since ${fmtDate(payment.date)}` : "Payment due now", color: "#D97706",
        sub: `${row.due_count} booking${row.due_count === 1 ? "" : "s"} ready to pay` };
    default:
      return { text: `Payment will be on ${fmtDate(payment.date)}`, color: "#2563EB",
        sub: row.sailing_start ? `Day before it sails (${fmtDate(row.sailing_start)})` : undefined };
  }
}

function BankBadge({ account }) {
  if (!account) return <span className="text-[11px] text-gray-400">No bank account</span>;
  const v = account.verification || {};
  if (v.state === "changed" || v.state === "new") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 whitespace-nowrap">
        <ShieldAlert size={13} /> {v.state === "new" ? "New account" : "Changed"} · not verified
      </span>
    );
  }
  return v.stripe?.state === "linked" ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 whitespace-nowrap">
      <ShieldCheck size={13} /> Verified · on Stripe
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 whitespace-nowrap">
      <ShieldCheck size={13} /> Verified · not on Stripe
    </span>
  );
}

/** Banking details popup: the partner's bank, its verification and Stripe link. */
function BankModal({ row, onClose, onVerified }) {
  const [revealed, setRevealed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const account = row.account;
  const v = account?.verification || {};
  const changed = v.state === "changed" || v.state === "new";
  const linked = v.stripe?.state === "linked";

  const verify = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${BASE}/partner_account/admin/payouts/verify-bank`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partner_user_id: row.partner_user_id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Could not verify (${res.status})`);
      setConfirming(false);
      onVerified();
    } catch (e) {
      setError(e.message || "Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const reveal = (value) => (revealed ? value : maskTail(value));

  return (
    <ModalShell label="Banking Details" maxWidth="max-w-[620px]" onClose={onClose}>
      <div className="p-5 sm:p-8">
        <h2 className="text-xl font-bold text-gray-900 mb-1 pr-10">Banking Details</h2>
        <p className="text-xs sm:text-sm text-gray-500 mb-6">
          {row.partner_name}{row.agency_name ? ` · ${row.agency_name}` : ""}
        </p>

        {!account ? (
          <p className="bg-amber-50 border border-amber-200 text-amber-700 rounded-xl px-4 py-3 text-xs sm:text-sm">
            This partner has not added a bank account yet.
          </p>
        ) : (
          <>
            <div className="space-y-4 text-xs sm:text-sm text-gray-700">
              <Field label="Account Holder Name">{account.account_holder_name}</Field>
              <Field label="Bank Name">{account.bank_name}</Field>
              <Field label="Bank Country">{countryName(account.country)}</Field>
              <Field label="Currency">{currencyName(account.currency)}</Field>
              <Field label="Swift / BIC">{reveal(account.swift_bic)}</Field>
              <Field label={account.account_label || "Account Number"}>
                {reveal(account.account_number)}
                <button
                  type="button"
                  onClick={() => setRevealed((r) => !r)}
                  aria-label={revealed ? "Hide bank numbers" : "Show bank numbers"}
                  title={revealed ? "Hide" : "Show full details"}
                  className="ml-2 align-middle text-gray-400 hover:text-[#2563EB] cursor-pointer"
                >
                  {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </Field>
              {account.bank_code && <Field label={account.bank_code_label || "Bank Code"}>{reveal(account.bank_code)}</Field>}
            </div>

            <div className={`mt-6 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
              changed ? "bg-amber-50 border-amber-200 text-amber-800"
                : linked ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-gray-50 border-gray-200 text-gray-700"}`}
            >
              {changed ? (
                <>
                  <p className="font-semibold mb-1">Bank details don&apos;t match Stripe</p>
                  <p>
                    {v.state === "new"
                      ? `The partner switched payouts to this bank account${v.changed_at ? `, added on ${fmtDate(v.changed_at)}` : ""}. It hasn't been verified yet.`
                      : `The partner changed the ${v.changed_fields?.join(", ")}${v.changed_at ? ` on ${fmtDate(v.changed_at)}` : ""}, after these details were verified.`}
                    {" "}Auto Pay and Manual Pay are cancelled until you confirm the change with the partner and verify it.
                  </p>
                </>
              ) : linked ? (
                <p>
                  <span className="font-semibold">Verified and registered on Stripe</span>
                  {v.stripe?.synced_at ? ` on ${fmtDate(v.stripe.synced_at)}` : ""}. Payments go to this account.
                </p>
              ) : (
                <>
                  <p className="font-semibold mb-1">Verified — not registered on Stripe yet</p>
                  <p>{v.stripe?.error || "Stripe hasn't received this bank account yet."} Manual Pay works; Auto Pay needs Stripe.</p>
                </>
              )}
            </div>

            {error && <p className="text-xs text-red-500 mt-3">{error}</p>}

            {(changed || !linked) && (
              confirming ? (
                <div className="mt-5 border-t border-gray-100 pt-5">
                  <p className="text-xs sm:text-sm text-gray-600 mb-4">
                    Only verify after confirming these bank details with the partner directly (phone or email).
                    They become the verified details and replace the bank on Stripe.
                  </p>
                  <div className="flex items-center justify-between gap-4">
                    <button type="button" onClick={() => setConfirming(false)} disabled={busy}
                      className="w-1/2 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-60">
                      Back
                    </button>
                    <button type="button" onClick={verify} disabled={busy}
                      className="w-1/2 py-3 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-sm shadow-md transition-colors cursor-pointer disabled:opacity-60">
                      {busy ? "Verifying…" : "Confirm & Verify"}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirming(true)}
                  className="w-full mt-5 py-3 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-sm shadow-md transition-colors cursor-pointer">
                  {changed ? "Verify & Update Stripe" : "Register on Stripe"}
                </button>
              )
            )}
          </>
        )}
      </div>
    </ModalShell>
  );
}

/** Fee lines and what is left for the partner: "Partner Amount − fees = Partner receives". */
function FeeLines({ title, gross, lines, total, net, netLabel, emptyText }) {
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <p className="bg-[#F8FAFC] px-4 py-2.5 text-xs font-semibold text-gray-700 border-b border-gray-100">{title}</p>
      <div className="px-4 py-3 space-y-2 text-xs sm:text-sm">
        <div className="flex justify-between gap-3"><span className="text-gray-500">Partner Amount</span><span className="font-semibold text-gray-900">{money(gross)}</span></div>
        {lines.length === 0 ? (
          <p className="text-gray-400">{emptyText}</p>
        ) : lines.map((line) => (
          <div key={line.label} className="flex justify-between gap-3">
            <span className="text-gray-500 min-w-0">{line.label}</span>
            <span className="text-red-600 shrink-0">− {money(line.amount)}</span>
          </div>
        ))}
        {lines.length > 1 && (
          <div className="flex justify-between gap-3 border-t border-dashed border-gray-200 pt-2">
            <span className="text-gray-600 font-medium">Total payout fees</span>
            <span className="text-red-600 font-semibold">− {money(total)}</span>
          </div>
        )}
        <div className="flex justify-between gap-3 border-t border-gray-200 pt-2">
          <span className="font-semibold text-gray-900">{netLabel}</span>
          <span className="font-bold text-emerald-600">{money(net)}</span>
        </div>
      </div>
    </div>
  );
}

/** The bookings a sailing's payment covers — the same Booking IDs as Revenue & Commission. */
function BookingsList({ bookings }) {
  if (!bookings?.length) return null;
  const paidCell = (b) => (b.paid ? (
    <span className="font-semibold text-emerald-600">Paid {money(b.paid_amount)}{b.fee > 0 ? <span className="block text-[11px] font-normal text-gray-500">after {money(b.fee)} fees</span> : null}</span>
  ) : <span className="font-semibold text-amber-600">To pay</span>);
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <p className="bg-[#F8FAFC] px-4 py-2.5 text-xs font-semibold text-gray-700 border-b border-gray-100">
        Bookings ({bookings.length}) <span className="font-normal text-gray-400">· also listed in Revenue &amp; Commission</span>
      </p>
      <table className="hidden sm:table w-full text-xs text-left">
        <thead>
          <tr className="text-gray-500 border-b border-gray-100">
            <th className="py-2 px-4 font-semibold">Booking ID</th>
            <th className="py-2 px-3 font-semibold">Traveler</th>
            <th className="py-2 px-3 font-semibold text-right">Amount</th>
            <th className="py-2 px-3 font-semibold text-right">Commission</th>
            <th className="py-2 px-3 font-semibold text-right">Partner Share</th>
            <th className="py-2 px-4 font-semibold text-right">Payout</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {bookings.map((b) => (
            <tr key={b.reference} className="align-top">
              <td className="py-2 px-4 font-semibold text-gray-900 whitespace-nowrap">{b.reference}</td>
              <td className="py-2 px-3 text-gray-600 break-words">{b.traveler_name || "—"}</td>
              <td className="py-2 px-3 text-right whitespace-nowrap">{money(b.booking_amount)}</td>
              <td className="py-2 px-3 text-right whitespace-nowrap text-gray-600">− {money(b.commission)}</td>
              <td className="py-2 px-3 text-right whitespace-nowrap font-semibold text-gray-900">{money(b.share)}</td>
              <td className="py-2 px-4 text-right whitespace-nowrap">{paidCell(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* Phones: a card per booking with every column of the table above —
          amount, commission, partner share and payout, each on its own line */}
      <div className="sm:hidden divide-y divide-gray-100">
        {bookings.map((b) => (
          <div key={b.reference} className="px-4 py-3 text-xs">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold text-gray-900 break-all">{b.reference}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${b.paid ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                {b.paid ? "Paid" : "To pay"}
              </span>
            </div>
            <p className="mt-0.5 text-gray-500 break-words">{b.traveler_name || "—"}</p>
            <dl className="mt-2.5 space-y-1.5">
              <div className="flex justify-between gap-3">
                <dt className="text-gray-500">Amount</dt>
                <dd className="text-right whitespace-nowrap text-gray-900">{money(b.booking_amount)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gray-500">Commission</dt>
                <dd className="text-right whitespace-nowrap text-gray-600">− {money(b.commission)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gray-500">Partner Share</dt>
                <dd className="text-right whitespace-nowrap font-semibold text-gray-900">{money(b.share)}</dd>
              </div>
              <div className="flex justify-between gap-3 pt-1.5 border-t border-dashed border-gray-200">
                <dt className="text-gray-500">Payout</dt>
                <dd className="text-right">{paidCell(b)}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A sailing's money: booking amount, iCruise commission, the partner's share, and the payout fees taken from it. */
function BreakdownModal({ row, onClose }) {
  const cs = CRUISE_STATUS[row.cruise_status] || CRUISE_STATUS.upcoming;
  const owed = owedOf(row);
  const estimate = row.fees;
  const paidLines = row.paid_fee_lines || [];
  const fees = (row.paid_fees || 0) + (estimate?.total || 0);
  const receives = (row.paid_amount || 0) + (estimate ? estimate.net : 0);
  const method = owed > 0 ? (row.provider ? `Auto Pay · ${PROVIDER[row.provider]}` : "Manual Pay only") : paidBy(row.payment);
  const pending = row.payment.status !== "completed" && owed > 0;

  const totals = [
    ["Booking Amount", money(row.booking_amount), "text-gray-900"],
    ["iCruise Commission", money(row.commission), "text-gray-900"],
    ["Partner Amount", money(row.partner_amount), "text-gray-900"],
    ["Payout Fees", fees > 0 ? `− ${money(fees)}` : money(0), "text-red-600"],
    [pending ? "Partner Receives" : "Partner Received", money(receives), "text-emerald-600"],
    [pending ? "Payment Date" : "Paid On", fmtDate(pending ? row.payment_date : row.payment.date) || "—", "text-[#2563EB]"],
  ];

  return (
    <ModalShell label="Payment Breakdown" maxWidth="max-w-[820px]" onClose={onClose}>
      <div className="p-5 sm:p-8">
        <h2 className="text-xl font-bold text-gray-900 mb-1 pr-10">Payment Breakdown</h2>
        <p className="text-xs sm:text-sm text-gray-500 mb-5">
          {row.partner_name}{row.agency_name ? ` · ${row.agency_name}` : ""} · {row.booking_count} booking{row.booking_count === 1 ? "" : "s"}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F1F5FF] border border-blue-100 rounded-xl px-4 py-3 mb-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#141414] break-words">{row.cruise_name || "Cruise"}</p>
            <p className="text-xs text-gray-600 mt-0.5">Sailing {row.sailing_label}</p>
          </div>
          <span className={`text-[11px] font-semibold rounded-full px-2.5 py-0.5 whitespace-nowrap ${cs.cls}`}>{cs.label}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-5">
          {totals.map(([label, value, cls]) => (
            <div key={label} className="bg-[#F8FAFC] border border-gray-100 rounded-xl px-3 py-2.5">
              <p className="text-[11px] text-gray-500 font-medium">{label}</p>
              <p className={`text-sm font-bold mt-0.5 ${cls}`}>{value}</p>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          {row.paid_amount > 0 && (
            <FeeLines
              title={`Paid${row.payment.date && row.payment.status === "completed" ? ` on ${fmtDate(row.payment.date)}` : ""}${paidBy(row.payment) ? ` · ${paidBy(row.payment)}` : ""}`}
              gross={row.paid_amount + (row.paid_fees || 0)}
              lines={paidLines.length || !row.paid_fees ? paidLines : [{ label: "Payout fees", amount: row.paid_fees }]}
              total={row.paid_fees || 0}
              net={row.paid_amount}
              netLabel="Partner received"
              emptyText="No payout fees were deducted."
            />
          )}
          {owed > 0 && estimate && (
            <FeeLines
              title={`Still to pay · ${method} · payment on ${fmtDate(row.payment_date) || "any day"}`}
              gross={owed}
              lines={estimate.lines}
              total={estimate.total}
              net={estimate.net}
              netLabel="Partner receives"
              emptyText={row.provider ? "No payout fees." : "Paid by your own bank transfer (Manual Pay) — no Stripe fees."}
            />
          )}
          <BookingsList bookings={row.bookings} />
        </div>

        <p className="mt-4 text-[11px] sm:text-xs text-gray-500 leading-relaxed">
          Payout fees are Stripe&apos;s own charges for sending the money (payout fee, the partner country&apos;s
          cross-border fee and the currency conversion), not iCruise&apos;s. They are taken from the partner&apos;s amount, so the partner receives the amount after fees.
          Manual Pay deducts nothing.
        </p>

        <button type="button" onClick={onClose}
          className="w-full mt-6 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer">
          Close
        </button>
      </div>
    </ModalShell>
  );
}

/** Confirm one sailing's payment: Auto Pay (Stripe), Manual Pay (bank transfer), or withdrawing a scheduled Auto Pay. */
function PayModal({ row, mode, busy, onClose, onConfirm }) {
  const [reference, setReference] = useState("");
  const account = row.account;
  const changed = ["changed", "new"].includes(account?.verification?.state);
  const later = mode === "auto" && !(row.due_amount > 0);
  const via = PROVIDER[row.provider] || "Stripe";
  const owed = mode === "manual" ? row.due_amount : owedOf(row);
  const fees = mode === "auto" ? row.fees : null;
  const covers = row.sailings?.[0]?.pending_count ?? row.due_count;
  const title = mode === "auto" ? `Auto Pay through ${via}` : mode === "manual" ? "Manual Pay" : "Cancel Auto Pay";
  const action = mode === "unschedule" ? "Cancel Auto Pay"
    : mode === "manual" ? "Record Manual Payment"
      : later ? "Schedule Auto Pay" : `Pay Now with ${via}`;

  return (
    <ModalShell label={title} maxWidth="max-w-[580px]" onClose={onClose}>
      <div className="p-5 sm:p-8">
        <h2 className="text-xl font-bold text-gray-900 mb-6 pr-10">{title}</h2>
        <div className="space-y-3 text-xs sm:text-sm text-gray-700">
          <Field label="Partner">{row.partner_name}</Field>
          {row.agency_name && <Field label="Agency">{row.agency_name}</Field>}
          <Field label="Cruise">{row.cruise_name || "—"}</Field>
          <Field label="Sailing">{row.sailing_label}</Field>
          <Field label="Payment Date">{row.payment_date ? `${fmtDate(row.payment_date)} (day before sailing)` : "Any day (flexible dates)"}</Field>
          {mode !== "unschedule" && (
            <Field label="Covers">{covers} booking{covers === 1 ? "" : "s"}</Field>
          )}
          <Field label="Pay To">{bankLine(account)}</Field>
        </div>

        {mode !== "unschedule" && (
          <div className="mt-5">
            {fees ? (
              <FeeLines
                title={`${via} payout fees${later ? " (estimate)" : ""}`}
                gross={owed}
                lines={fees.lines}
                total={fees.total}
                net={fees.net}
                netLabel="Partner receives"
                emptyText="No payout fees."
              />
            ) : (
              <FeeLines title="Manual Pay — no payout fees" gross={owed} lines={[]} total={0} net={owed}
                netLabel="You transfer" emptyText="Nothing is deducted: you send the full amount from iCruise's bank." />
            )}
          </div>
        )}

        {mode !== "unschedule" && changed && (
          <p className="mt-5 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-xs sm:text-sm">
            The partner changed their payout details after they were verified — this payment will be cancelled.
            Open Banking Details to verify the change first.
          </p>
        )}

        <div className="mt-5 bg-[#F8FAFC] border border-gray-100 rounded-xl px-4 py-3 text-xs sm:text-sm text-gray-600">
          {mode === "auto" && (later
            ? `This sailing departs on ${fmtDate(row.sailing_start)}, so it is paid on ${fmtDate(row.payment_date)}. Auto Pay is scheduled for that date and ${via} pays it that morning.`
            : `Stripe sends ${money(fees?.net)} to the partner's Stripe account and pays it out to their bank in ${account?.currency || "their currency"}.`)}
          {mode === "manual" && "Record the bank transfer you've made from iCruise's bank to this account for this sailing. The partner's details are checked first."}
          {mode === "unschedule" && "The scheduled Auto Pay is withdrawn. Nothing has been paid."}
        </div>

        {mode === "manual" && (
          <div className="mt-4 text-xs sm:text-sm">
            <label className="block font-semibold text-gray-700 mb-1">Bank Transfer Reference (optional)</label>
            <input type="text" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. UTR / transaction number"
              className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white" />
          </div>
        )}

        <div className="flex items-center justify-between gap-4 pt-6 border-t border-gray-100 mt-6">
          <button type="button" onClick={onClose} disabled={busy}
            className="w-1/2 py-3 px-4 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-60">
            Back
          </button>
          <button type="button" onClick={() => onConfirm(reference)} disabled={busy}
            className={`w-1/2 py-3 px-4 rounded-xl text-white font-semibold text-sm shadow-md transition-colors cursor-pointer disabled:opacity-60 ${
              mode === "unschedule" ? "bg-red-600 hover:bg-red-700" : "bg-[#2563EB] hover:bg-blue-700"}`}>
            {busy ? "Processing…" : action}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

function ResultModal({ outcome, onClose }) {
  const { row, data, error } = outcome;
  const status = error ? "error" : data.status;
  const title = { completed: "Payment Successful!", scheduled: "Auto Pay Scheduled", cancelled: "Payment Cancelled", error: "Payment Failed" }[status]
    || "Payment Recorded";
  const via = PROVIDER[data?.provider] || "Stripe";

  return (
    <ModalShell label={title} maxWidth="max-w-[480px]" onClose={onClose}>
      <div className="p-6 sm:p-8 text-center">
        {status === "completed" ? (
          <img src={thumbsUpImg} alt="" className="w-28 h-28 object-contain mx-auto mb-4" />
        ) : status === "scheduled" ? (
          <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <CalendarClock size={34} />
          </div>
        ) : (
          <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertCircle size={36} />
          </div>
        )}
        <h2 className="text-2xl font-bold text-gray-900 mb-2">{title}</h2>
        <p className="text-xs sm:text-sm text-gray-500 mb-5 max-w-sm mx-auto leading-relaxed">
          {status === "completed" && <>Payment for <span className="font-semibold text-gray-800">{row.partner_name}</span> has been processed.</>}
          {status === "scheduled" && <>On {fmtDate(data.scheduled_for)} (the day before the sailing) {via} pays <span className="font-semibold text-gray-800">{row.partner_name}</span> about {money(data.amount)} after payout fees.</>}
          {status === "cancelled" && <>No money was sent to <span className="font-semibold text-gray-800">{row.partner_name}</span>.<span className="block mt-1 text-red-500">{data.reason}</span></>}
          {status === "error" && <span className="text-red-500">{error}</span>}
        </p>
        {status === "completed" && (
          <div className="bg-[#F8FAFC] border border-gray-100 rounded-xl px-4 py-3 mb-6 text-xs sm:text-sm text-left space-y-1.5">
            {[
              ["Partner Amount", money(data.gross_amount)],
              ...(data.fee_lines || []).map((line) => [line.label, `− ${money(line.amount)}`, "text-red-600"]),
              ["Amount Paid", money(data.amount), "text-emerald-600"],
              ["Sailing", `${data.cruise_name || row.cruise_name || ""} · ${data.sailing_label || row.sailing_label}`],
              ["Bookings", data.booking_count],
              ["Paid By", data.mode === "manual" ? "Manual Pay" : `Auto Pay · ${via}`],
              ["To", data.bank_summary],
              ["Reference", data.reference],
              data.transfer_id && ["Stripe Transfer", data.transfer_id],
              data.manual_reference && ["Transfer Ref", data.manual_reference],
            ].filter(Boolean).map(([label, value, cls]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <span className="text-gray-500">{label}</span>
                <span className={`font-semibold text-right break-all ${cls || "text-gray-900"}`}>{value}</span>
              </div>
            ))}
          </div>
        )}
        <button type="button" onClick={onClose}
          className="w-full bg-[#2563EB] hover:bg-blue-700 text-white font-semibold py-3 rounded-xl shadow-md transition-colors cursor-pointer text-sm">
          Done
        </button>
      </div>
    </ModalShell>
  );
}

/**
 * Admin "Partner Payouts" (Partner Management page): one row per partner
 * sailing, grouped by the partner's payout currency (each group folds away).
 * A sailing is paid the day before it departs — by Auto Pay (Stripe; its
 * payout fees come out of the partner's amount) or Manual Pay (bank
 * transfer). Click an amount for its breakdown. Payments are cancelled
 * while the partner's bank details aren't verified.
 * search: the page's search box. refreshSignal: bump to reload.
 * onChanged: called after a payment or verification (other tables reload).
 */
export default function PartnerPayouts({ search = "", refreshSignal = 0, onChanged }) {
  const [state, setState] = useState({ rows: [], days: 1, stripe: null, loading: true, error: "" });
  const [status, setStatus] = useState("all");
  // Arriving from Revenue & Commission ("Open in Partner Payouts"): that partner's sailings
  const location = useLocation();
  const [partner, setPartner] = useState(() => (location.state?.payoutPartner != null ? String(location.state.payoutPartner) : "all"));
  const [blinkKey, setBlinkKey] = useState(null);   // the row that blinks yellow on arrival
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [bankRow, setBankRow] = useState(null);
  const [breakdownRow, setBreakdownRow] = useState(null);
  const [pay, setPay] = useState(null);          // { row, mode: "auto" | "manual" | "unschedule" }
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);  // { row, data | error }

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/partner_account/admin/payouts`, { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && typeof data.detail === "string" && data.detail) || `Failed to load partner payouts (${res.status})`);
      setState({
        rows: Array.isArray(data?.rows) ? data.rows : [],
        days: data?.days_before_sailing ?? 1,
        stripe: data?.stripe || null,
        loading: false,
        error: "",
      });
    } catch (e) {
      setState((prev) => ({ ...prev, loading: false, error: e.message || "Failed to load partner payouts" }));
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshSignal]);

  // Arriving from Revenue & Commission: once the rows are in (the tables above may
  // still be loading), bring the booking's sailing row into view and blink it
  // yellow for 5 seconds — the scrolling stops if the admin scrolls first
  const arrivedHere = location.state?.scrollTo === "sec-partner-payouts";
  const targetRow = location.state?.payoutRow || null;
  useEffect(() => {
    if (!arrivedHere || state.loading) return undefined;
    let moved = false;
    const stop = () => { moved = true; };
    const events = ["wheel", "touchmove", "keydown", "mousedown"];
    events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    const go = () => {
      if (moved) return;
      const row = targetRow && [...document.querySelectorAll(`[data-payout-row="${targetRow}"]`)].find((el) => el.offsetParent);
      if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });
      else document.getElementById("sec-partner-payouts")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const timers = [
      setTimeout(() => { go(); setBlinkKey(targetRow); }, 300),
      setTimeout(go, 1200),
      setTimeout(() => setBlinkKey(null), 5300),
    ];
    return () => {
      timers.forEach(clearTimeout);
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [arrivedHere, targetRow, state.loading]);
  const blinkStyle = (row) => (row.key === blinkKey ? { animation: "payout-row-glow 1s ease-in-out 5" } : undefined);

  const submit = async (reference) => {
    if (!pay || busy) return;
    const { row, mode } = pay;
    const endpoint = { auto: "auto-pay", manual: "manual-pay", unschedule: "cancel-auto-pay" }[mode];
    const body = { partner_user_id: row.partner_user_id, cruise_id: row.cruise_id, sailing_start: row.sailing_start };
    if (mode === "manual" && reference.trim()) body.transfer_reference = reference.trim();
    setBusy(true);
    try {
      const res = await fetch(`${BASE}/partner_account/admin/payouts/${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (${res.status})`);
      if (mode !== "unschedule") setOutcome({ row, data });
    } catch (e) {
      setOutcome({ row, error: e.message || "Network error. Please try again." });
    } finally {
      setPay(null);
      setBusy(false);
      load();
      onChanged?.();
    }
  };

  const closeBank = useCallback(() => setBankRow(null), []);
  const closeBreakdown = useCallback(() => setBreakdownRow(null), []);
  const closePay = useCallback(() => { if (!busy) setPay(null); }, [busy]);
  const closeOutcome = useCallback(() => setOutcome(null), []);
  const toggleGroup = (currency) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(currency)) next.delete(currency); else next.add(currency);
    return next;
  });

  const partners = useMemo(() => {
    const map = new Map();
    state.rows.forEach((r) => {
      if (!map.has(r.partner_user_id)) map.set(r.partner_user_id, r.agency_name ? `${r.partner_name} · ${r.agency_name}` : r.partner_name);
    });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [state.rows]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.rows.filter((row) => {
      if (partner !== "all" && String(row.partner_user_id) !== partner) return false;
      if (q && ![row.partner_name, row.agency_name, row.email, row.cruise_name]
        .some((value) => (value || "").toLowerCase().includes(q))) return false;
      return status === "all" || filterBucket(row.payment.status) === status;
    });
  }, [state.rows, search, status, partner]);

  const groups = useMemo(() => {
    const map = new Map();
    rows.forEach((row) => {
      const key = row.currency || "";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    });
    return [...map.entries()]
      .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
      .map(([currency, list]) => ({
        currency,
        rows: list,
        partners: new Set(list.map((r) => r.partner_user_id)).size,
        owed: list.reduce((sum, r) => sum + owedOf(r), 0),
        paid: list.reduce((sum, r) => sum + r.paid_amount, 0),
      }));
  }, [rows]);

  const ready = { stripe: Boolean(state.stripe?.configured) };
  const filtered = status !== "all" || partner !== "all";
  const emptyText = state.error || (search.trim() || filtered ? "No partner payouts match your filters." : "No partner payouts yet.");
  const when = state.days === 1 ? "the day before it departs" : `${state.days} days before it departs`;

  const statusCell = (row, className = "") => {
    const p = paymentText(row);
    return (
      <div className={`min-w-0 ${className}`}>
        <p className="font-semibold text-xs" style={{ color: p.color }}>{p.text}</p>
        {p.sub && <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-2" title={p.sub}>{p.sub}</p>}
      </div>
    );
  };
  const sailingCell = (row) => (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-[#141414] break-words">{row.cruise_name || "Cruise"}</p>
      <p className="text-[11px] text-gray-500 mt-0.5 whitespace-nowrap">{row.sailing_label}</p>
    </div>
  );
  const cruiseStatus = (row) => {
    const cs = CRUISE_STATUS[row.cruise_status] || CRUISE_STATUS.upcoming;
    return <span className={`inline-block text-[11px] font-semibold rounded-full px-2.5 py-0.5 whitespace-nowrap ${cs.cls}`}>{cs.label}</span>;
  };
  const bankCell = (row) => (
    <div className="flex flex-col items-start gap-1">
      <button type="button" onClick={() => setBankRow(row)}
        className="bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer px-3 py-1.5">
        View Details
      </button>
      <BankBadge account={row.account} />
    </div>
  );
  const amountCell = (row, className = "") => {
    const owed = owedOf(row);
    const [main, sub] = row.due_amount > 0 ? [row.due_amount, "due now"]
      : row.upcoming_amount > 0 ? [row.upcoming_amount, "upcoming"] : [row.paid_amount, "paid"];
    const fees = owed > 0 ? row.fees?.total || 0 : row.paid_fees || 0;
    const feeText = owed > 0 ? `receives ${money(row.fees?.net ?? owed)}` : `after ${money(fees)} fees`;
    return (
      <button type="button" onClick={() => setBreakdownRow(row)} title="See the breakdown and payout fees"
        className={`group cursor-pointer ${className}`}>
        <span className="block font-semibold text-[#2563EB] underline decoration-dotted underline-offset-4 group-hover:text-blue-800">{money(main)}</span>
        <span className="block text-[11px] text-gray-400">{sub}</span>
        {fees > 0 && <span className="block text-[11px] text-gray-500 whitespace-nowrap">{feeText}</span>}
      </button>
    );
  };
  const actions = (row, className = "") => {
    const busyRow = row.payment.status === "processing";
    const owed = owedOf(row) > 0;
    const via = PROVIDER[row.provider];
    const canAuto = Boolean(row.account) && owed && !busyRow && Boolean(row.provider) && ready[row.provider];
    const canManual = Boolean(row.account) && row.due_amount > 0 && !busyRow;
    const noAccount = !row.account ? "The partner has no bank account" : undefined;
    return (
      <div className={`flex gap-2 ${className}`}>
        {row.payment.status === "scheduled" ? (
          <button type="button" onClick={() => setPay({ row, mode: "unschedule" })}
            className="flex-1 sm:flex-none px-3 py-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap">
            Cancel Auto Pay
          </button>
        ) : (
          <button type="button" onClick={() => setPay({ row, mode: "auto" })} disabled={!canAuto}
            title={noAccount || (!owed ? "Everything is paid"
              : !row.provider ? "Stripe can't pay banks in this country — pay by bank transfer and use Manual Pay"
                : !ready[row.provider] ? `${via} payouts are not configured on the server` : `Pay through ${via}`)}
            className="flex-1 sm:flex-none px-3 py-1.5 rounded-md bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:bg-gray-300 disabled:cursor-not-allowed">
            Auto Pay
          </button>
        )}
        <button type="button" onClick={() => setPay({ row, mode: "manual" })} disabled={!canManual}
          title={noAccount || (row.due_amount > 0 ? "Record a bank transfer you made"
            : row.payment_date && row.upcoming_amount > 0 ? `This sailing is paid on ${fmtDate(row.payment_date)}` : "Everything is paid")}
          className="flex-1 sm:flex-none px-3 py-1.5 rounded-md border border-[#2563EB] text-[#2563EB] hover:bg-blue-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:border-gray-200 disabled:text-gray-400 disabled:bg-transparent disabled:cursor-not-allowed">
          Manual Pay
        </button>
      </div>
    );
  };

  return (
    <section id="sec-partner-payouts" className="bg-white rounded-lg p-4 sm:p-6 scroll-mt-24">
      {/* yellow pulse for the row opened from Revenue & Commission (5 × 1 s) */}
      <style>{`@keyframes payout-row-glow {
        0%, 100% { background-color: rgba(253,230,138,0); box-shadow: inset 0 0 0 2px rgba(245,158,11,0); }
        50% { background-color: rgba(253,230,138,1); box-shadow: inset 0 0 0 2px rgba(245,158,11,0.9); }
      }`}</style>
      <div className="mb-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Partner Payouts</h2>
          <p className="text-sm text-gray-400 mt-0.5">
            One payment per partner sailing, grouped by the partner&apos;s payout currency. A sailing is paid {when}, in
            the morning — by Stripe (its payout fees come out of the partner&apos;s amount) or by Manual Pay.
            Payments still to make come first, completed ones last. Click an amount for its breakdown and fees.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2 text-xs mt-4">
          <label className="flex flex-col gap-1">
            <span className="text-gray-500 font-medium">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg bg-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500">
              {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-gray-500 font-medium">Partner</span>
            <select value={partner} onChange={(e) => setPartner(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg bg-white cursor-pointer max-w-[260px] focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="all">All partners</option>
              {partners.map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}
            </select>
          </label>
          {filtered && (
            <button type="button" onClick={() => { setStatus("all"); setPartner("all"); }}
              className="px-3 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 font-semibold cursor-pointer">
              Clear
            </button>
          )}
        </div>
      </div>

      {state.stripe && !ready.stripe && (
        <p className="mb-4 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2.5 text-xs">
          Stripe payouts aren&apos;t configured on the server, so Auto Pay is unavailable for bank accounts. Manual Pay still works.
        </p>
      )}

      {state.loading ? (
        <p className="text-center py-8 text-gray-400 text-sm">Loading partner payouts…</p>
      ) : groups.length === 0 ? (
        <p className={`text-center py-8 text-sm ${state.error ? "text-red-500" : "text-gray-400"}`}>{emptyText}</p>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => {
            const open = !collapsed.has(group.currency);
            const panel = `payouts-${group.currency || "none"}`;
            return (
              <div key={group.currency || "none"}>
                <button type="button" onClick={() => toggleGroup(group.currency)} aria-expanded={open} aria-controls={panel}
                  title={open ? "Hide this currency" : "Show this currency"}
                  className={`w-full flex flex-wrap items-center justify-between gap-2 bg-[#F1F5FF] hover:bg-[#E6EDFF] border border-blue-100 rounded-lg px-4 py-2.5 text-left transition-colors cursor-pointer ${open ? "mb-2" : ""}`}>
                  <span className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-xs font-bold bg-[#2563EB] text-white rounded-md px-2 py-0.5">{group.currency || "—"}</span>
                    <span className="text-sm font-semibold text-[#141414]">{currencyName(group.currency)}</span>
                    <span className="text-xs text-gray-500">
                      · {group.partners} partner{group.partners === 1 ? "" : "s"} · {group.rows.length} sailing{group.rows.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="flex items-center gap-3 text-xs text-gray-600">
                    <span>
                      To pay <span className="font-semibold text-gray-900">{money(group.owed)}</span>
                      {" · "}Paid <span className="font-semibold text-gray-900">{money(group.paid)}</span>
                    </span>
                    <span className="w-7 h-7 rounded-md bg-white border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                      {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </span>
                  </span>
                </button>

                {open && (
                  <div id={panel}>
                    {/* Table — desktop */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm text-left min-w-[1040px]">
                        <thead>
                          <tr className="border-b border-gray-100 bg-[#F8F8F8]">
                            <th className="py-3 px-4 text-[#141414] font-semibold">Partner Name</th>
                            <th className="py-3 px-4 text-[#141414] font-semibold">Agency Name</th>
                            <th className="py-3 px-3 text-[#141414] font-semibold">Cruise &amp; Sailing</th>
                            <th className="py-3 px-3 text-[#141414] font-semibold">Banking Details</th>
                            <th className="py-3 px-3 text-[#141414] font-semibold">Cruise Status</th>
                            <th className="py-3 px-3 text-[#141414] font-semibold">Payment Status</th>
                            <th className="py-3 px-3 text-[#141414] font-semibold text-right">Amount</th>
                            <th className="py-3 px-3 text-[#141414] font-semibold text-right">Auto / Manual Pay</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {group.rows.map((row) => (
                            <tr key={row.key} data-payout-row={row.key} style={blinkStyle(row)}
                              className="hover:bg-gray-50/70 transition-colors align-top">
                              <td className="py-3.5 px-4 font-semibold text-[#141414]">{row.partner_name}</td>
                              <td className="py-3.5 px-4 text-gray-600">{row.agency_name || "—"}</td>
                              <td className="py-3.5 px-3 max-w-[200px]">{sailingCell(row)}</td>
                              <td className="py-3.5 px-3">{bankCell(row)}</td>
                              <td className="py-3.5 px-3">{cruiseStatus(row)}</td>
                              <td className="py-3.5 px-3 min-w-[165px] max-w-[220px]">{statusCell(row)}</td>
                              <td className="py-3.5 px-3 text-right whitespace-nowrap">{amountCell(row, "text-right")}</td>
                              <td className="py-3.5 px-3">{actions(row, "flex-col items-stretch ml-auto w-[112px]")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Cards — mobile */}
                    <div className="block md:hidden space-y-3">
                      {group.rows.map((row) => (
                        <div key={row.key} data-payout-row={row.key} style={blinkStyle(row)}
                          className="rounded-xl p-4 border border-gray-200/80 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-semibold text-[#141414] text-base leading-tight break-words">{row.partner_name}</h3>
                              <p className="text-xs text-gray-500 mt-0.5 break-words">{row.agency_name || "—"}</p>
                              <div className="mt-1.5">{sailingCell(row)}</div>
                            </div>
                            {amountCell(row, "text-right shrink-0")}
                          </div>
                          {cruiseStatus(row)}
                          {statusCell(row)}
                          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-gray-100">
                            {bankCell(row)}
                          </div>
                          {actions(row, "items-center w-full")}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {bankRow && (
        <BankModal
          key={bankRow.key}
          row={bankRow}
          onClose={closeBank}
          onVerified={() => { setBankRow(null); load(); onChanged?.(); }}
        />
      )}
      {breakdownRow && <BreakdownModal key={breakdownRow.key} row={breakdownRow} onClose={closeBreakdown} />}
      {pay && (
        <PayModal
          key={`${pay.row.key}-${pay.mode}`}
          row={pay.row}
          mode={pay.mode}
          busy={busy}
          onClose={closePay}
          onConfirm={submit}
        />
      )}
      {outcome && <ResultModal outcome={outcome} onClose={closeOutcome} />}
    </section>
  );
}
