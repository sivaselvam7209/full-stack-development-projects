import { useState, useEffect, useRef } from "react";
import { X, ChevronDown, CheckCircle, Check, Circle, CreditCard, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// Same tiers the backend applies in booking_refund_service.py's
// _refund_percentage() — kept in sync so this preview matches the real
// refund that gets created once the traveler confirms cancellation.
const REFUND_POLICY_TABLE = [
  { label: "90+ days",          labelKey: "cxb_tier1", minDays: 90, pct: 1.00, display: "100%", noteKey: "cxb_deposit_note" },
  { label: "60–89 days",        labelKey: "cxb_tier2", minDays: 60, pct: 0.75, display: "75%" },
  { label: "30–59 days",        labelKey: "cxb_tier3", minDays: 30, pct: 0.50, display: "50%" },
  { label: "15–29 days",        labelKey: "cxb_tier4", minDays: 15, pct: 0.25, display: "25%" },
  { label: "Less than 15 days", labelKey: "cxb_tier5", minDays: -Infinity, pct: 0, displayKey: "cxb_no_refund" },
];

const computeRefundTier = (departureDateStr) => {
  if (!departureDateStr) return null;
  const departure = new Date(departureDateStr);
  if (isNaN(departure.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysBefore = Math.floor((departure - today) / 86400000);
  const tier = REFUND_POLICY_TABLE.find((t) => daysBefore >= t.minDays) || REFUND_POLICY_TABLE[REFUND_POLICY_TABLE.length - 1];
  return { daysBefore, ...tier };
};

const RefundPolicyModal = ({ booking, onClose, onContinue }) => {
  const { t } = useTranslation();
  const tier = computeRefundTier(booking.date);
  const amount = tier ? Number(booking.totalAmount || 0) * tier.pct : null;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-8 relative text-white shadow-2xl"
        style={{ background: "linear-gradient(to bottom right, #0163b8, #0194fa)" }}
      >
        <button onClick={onClose} className="absolute top-6 right-6 text-white hover:opacity-70 transition-opacity">
          <X size={26} />
        </button>
        <h2 className="text-3xl font-semibold mb-6">{t("cxb_refund_policy_title")}</h2>

        <div className="bg-white/20 rounded-2xl p-6 mb-6 flex flex-col gap-4">
          <p className="text-sm text-white/90">
            {t("cxb_policy_intro")}
          </p>

          <div className="rounded-xl overflow-hidden border border-white/30">
            <div className="overflow-x-auto">
            <table className="w-full min-w-[280px] text-sm">
              <thead>
                <tr className="bg-white/10">
                  <th className="text-left px-3 py-2 font-semibold">{t("cxb_days_before")}</th>
                  <th className="text-left px-3 py-2 font-semibold">{t("cxb_refund_col")}</th>
                </tr>
              </thead>
              <tbody>
                {REFUND_POLICY_TABLE.map((row) => (
                  <tr
                    key={row.label}
                    className={`border-t border-white/20 ${tier?.label === row.label ? "bg-white/25 font-semibold" : ""}`}
                  >
                    <td className="px-3 py-2">{t(row.labelKey)}</td>
                    <td className="px-3 py-2">
                      {row.displayKey ? t(row.displayKey) : row.display}
                      {row.noteKey && <span className="text-xs text-white/70"> {t(row.noteKey)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          {tier ? (
            <div className="bg-white/20 rounded-xl px-4 py-3">
              <p className="text-sm">
                {t("cxb_departs_in")} <span className="font-semibold">{Math.max(tier.daysBefore, 0)} {t("cxb_days_unit")}</span>
              </p>
              <p className="text-base mt-1">
                {t("cxb_eligible_for")} <span className="font-semibold">{tier.displayKey ? t(tier.displayKey) : tier.display}</span> {t("cxb_refund_suffix")}
              </p>
              <p className="text-xl font-bold mt-1">{t("cxb_estimated_refund")} ${amount.toFixed(2)}</p>
            </div>
          ) : (
            <p className="text-sm text-white/80">
              {t("cxb_no_estimate")}
            </p>
          )}
        </div>

        <div className="flex gap-4">
          <button
            onClick={onClose}
            className="flex-1 border border-white text-white text-sm font-medium py-3 rounded-2xl hover:bg-white/10 transition-colors"
          >
            {t("cxb_keep_booking")}
          </button>
          <button
            onClick={onContinue}
            className="flex-1 border border-white text-white text-sm font-medium py-3 rounded-2xl hover:bg-white/10 transition-colors"
          >
            {t("cxb_continue_cancel")}
          </button>
        </div>
      </div>
    </div>
  );
};

const CancelBookingModal = ({ booking, onClose, onConfirm, submitting, error }) => {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const [otherReason, setOtherReason] = useState("");
  const [refundMethod, setRefundMethod] = useState("");
  const [methodError, setMethodError] = useState(false);
  const reasons = [
    { value: "Change of plans",      key: "cxb_reason1" },
    { value: "Found a better deal",  key: "cxb_reason2" },
    { value: "Health / emergency",   key: "cxb_reason3" },
    { value: "Weather concerns",     key: "cxb_reason4" },
    { value: "Other",                key: "cxb_reason_other" },
  ];

  // A wallet-paid booking can only be refunded to the wallet. A card/Stripe
  // booking can go back to the original payment OR to the wallet.
  const paidWithWallet = (booking.paymentMethod || "").toLowerCase() === "wallet";
  const refundOptions = [
    ...(paidWithWallet ? [] : [{
      value: "original",
      Icon: CreditCard,
      title: t("cxb_original_payment"),
      desc: t("cxb_original_payment_desc"),
    }]),
    {
      value: "wallet",
      Icon: Wallet,
      title: t("dt_wallet"),
      desc: t("cxb_wallet_desc"),
    },
  ];

  const handleConfirm = () => {
    if (!reason) return;
    if (!refundMethod) { setMethodError(true); return; }
    setMethodError(false);
    onConfirm(reason === "Other" ? otherReason : reason, refundMethod);
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-8 relative text-white shadow-2xl"
        style={{ background: "linear-gradient(to bottom right, #0163b8, #0194fa)" }}
      >
        <button onClick={onClose} className="absolute top-6 right-6 text-white hover:opacity-70 transition-opacity">
          <X size={26} />
        </button>
        <h2 className="text-3xl font-semibold mb-6">{t("dt_cancel_booking")}</h2>
        <div className="bg-white/20 rounded-2xl p-6 mb-6 flex flex-col gap-5">
          <p className="text-base">{t("cxb_confirm_cancel_q")}</p>
          <p className="text-base"><span className="font-medium">{t("dt_booking_id")}: {booking.id}</span></p>
          <div>
            <p className="font-medium text-sm mb-1">{t("cxb_refund_eligibility")}</p>
            <p className="text-sm text-white/90">{t("cxb_refundable_policy")}</p>
          </div>
          <div>
            <p className="font-medium text-sm mb-2">{t("cxb_reason_for_cancel")}</p>
            <div className="relative">
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full bg-white/20 border border-white/30 text-white placeholder-white/60 rounded-xl px-4 py-3 pr-10 text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-white/40"
              >
                <option value="" disabled className="text-gray-800">{t("cxb_enter_reason")}</option>
                {reasons.map((r) => (
                  <option key={r.value} value={r.value} className="text-gray-800">{t(r.key)}</option>
                ))}
              </select>
              <ChevronDown size={18} className="absolute right-3 top-3.5 pointer-events-none text-white/80" />
            </div>
            {reason === "Other" && (
              <textarea
                value={otherReason}
                onChange={(e) => setOtherReason(e.target.value)}
                placeholder={t("cxb_specify_reason")}
                rows={1}
                className="w-full mt-3 bg-white/20 border border-white/30 text-white placeholder-white/60 rounded-xl px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-white/40"
              />
            )}
          </div>
        </div>

        {/* Refund destination — where the traveler wants the money back */}
        <div className={`rounded-2xl p-5 mb-6 border ${methodError ? "border-red-300" : "border-white/40"}`}>
          <p className="font-medium text-sm mb-3">{t("cxb_select_refund_option")}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {refundOptions.map((opt) => {
              const selected = refundMethod === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => { setRefundMethod(opt.value); setMethodError(false); }}
                  className={`flex items-start gap-3 text-left rounded-xl px-4 py-3 border transition-colors ${
                    selected ? "border-white bg-white/25" : "border-white/40 bg-white/10 hover:bg-white/15"
                  }`}
                >
                  <opt.Icon size={22} className="shrink-0 mt-0.5" />
                  <span className="flex-1">
                    <span className="block text-sm font-semibold">{opt.title}</span>
                    <span className="block text-xs text-white/80">{opt.desc}</span>
                  </span>
                  <span className={`w-4 h-4 rounded-full border-2 mt-0.5 ${selected ? "border-white bg-white" : "border-white/70"}`} />
                </button>
              );
            })}
          </div>
          {methodError && <p className="text-xs text-red-100 mt-3">{t("cxb_select_refund_error")}</p>}
        </div>

        {error && <p className="text-sm text-red-100 bg-red-500/30 rounded-lg px-4 py-2 mb-4">{error}</p>}

        <div className="flex gap-4">
          <button onClick={onClose} className="flex-1 border border-white text-white text-sm font-medium py-3 rounded-2xl hover:bg-white/10 transition-colors">
            {t("cxb_keep_booking")}
          </button>
          <button
            onClick={handleConfirm}
            disabled={submitting || !reason}
            className="flex-1 border border-white text-white text-sm font-medium py-3 rounded-2xl hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            {submitting ? t("cxb_cancelling") : t("cxb_confirm_cancellation")}
          </button>
        </div>
      </div>
    </div>
  );
};

const RefundInitiatedModal = ({ booking, refundInfo, onClose, onViewStatus }) => {
  const { t } = useTranslation();
  const refundInitiated = refundInfo?.refund_initiated;
  const refundAmount = refundInfo?.refund?.refund_amount;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-8 relative text-white shadow-2xl"
        style={{ background: "linear-gradient(to bottom right, #0163b8, #0194fa)" }}
      >
        <button onClick={onClose} className="absolute top-6 right-6 text-white hover:opacity-70 transition-opacity">
          <X size={26} />
        </button>
        <div className="flex items-center gap-3 mb-6">
          <CheckCircle size={32} strokeWidth={2.5} />
          <h2 className="text-3xl font-semibold">{refundInitiated ? t("cxb_refund_initiated") : t("cxb_booking_cancelled")}</h2>
        </div>
        <div className="bg-white/20 rounded-2xl p-6 flex flex-col gap-5">
          <p className="text-base">{t("cxb_request_submitted")}</p>
          {refundInitiated ? (
            <>
              <p className="text-base">{t("cxb_refund_amount")} <span className="font-semibold">${Number(refundAmount || 0).toFixed(2)}</span></p>
              <div>
                <p className="text-base mb-1">{t("cxb_refund_status")}</p>
                <p className="font-semibold text-base pl-4">{t("cxb_pending_review_team")}</p>
              </div>
              <div>
                <p className="text-base mb-1">{t("cxb_est_refund_time")}</p>
                <p className="font-semibold text-base pl-4">{t("cxb_business_days")}</p>
              </div>
              <button
                onClick={onViewStatus}
                className="w-[220px] border border-white/60 bg-white/10 text-white text-sm font-semibold py-3 rounded-2xl hover:bg-white/20 transition-colors"
              >
                {t("cxb_view_refund_status")}
              </button>
            </>
          ) : (
            <p className="text-base">{t("cxb_no_payment_nothing")}</p>
          )}
        </div>
      </div>
    </div>
  );
};

const RefundTrackingModal = ({ booking, onClose }) => {
  const { t } = useTranslation();
  const [refundStatus, setRefundStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let intervalId;

    const fetchStatus = async () => {
      try {
        const res = await fetch(`${BASE}/booking-refunds/status/${booking.id}`, { credentials: "include" });
        if (res.ok && active) {
          const data = await res.json();
          setRefundStatus(data.refund_status);
          if (data.refund_status === "Completed" || data.refund_status === "Rejected") {
            clearInterval(intervalId);
          }
        }
      } catch {
        /* transient network error — keep the last known status, keep polling */
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchStatus();
    intervalId = setInterval(fetchStatus, 5000); // live-ish: re-checks every 5s while open

    return () => { active = false; clearInterval(intervalId); };
  }, [booking.id]);

  const status = refundStatus || "Pending";
  const steps = [
    { label: t("cxb_step_cancel_confirmed"), done: true },
    { label: t("cxb_step_request_submitted"), done: true },
    { label: t("cxb_step_awaiting_review"), done: status === "Completed" || status === "Rejected" },
    { label: t("cxb_step_refund_completed"), done: status === "Completed" },
  ];
  const statusLabel =
    status === "Completed" ? t("cxb_status_refund_completed") :
    status === "Rejected"  ? t("cxb_status_rejected") :
    t("cxb_status_pending_review");

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-8 relative text-white shadow-2xl"
        style={{ background: "linear-gradient(to bottom right, #0163b8, #0194fa)" }}
      >
        <button onClick={onClose} className="absolute top-6 right-6 text-white hover:opacity-70 transition-opacity">
          <X size={26} />
        </button>
        <h2 className="text-3xl font-semibold mb-6">{t("cxb_refund_tracking")}</h2>
        <div className="bg-white/20 rounded-2xl p-6 flex flex-col gap-5">
          <p className="text-base font-semibold">{t("dt_booking_id")}: {booking.id}</p>
          {loading ? (
            <p className="text-sm text-white/80">{t("cxb_loading_status")}</p>
          ) : refundStatus === null ? (
            <p className="text-base">{t("cxb_no_payment_necessary")}</p>
          ) : (
            <>
              <div className="flex flex-col gap-4">
                {steps.map((step) => (
                  <div key={step.label} className={`flex items-center gap-3 ${step.done ? "text-white" : "text-white/50"}`}>
                    {step.done ? <Check size={20} strokeWidth={3} /> : <Circle size={20} />}
                    <p className="font-semibold text-base">{step.label}</p>
                  </div>
                ))}
              </div>
              <hr className="border-white/30" />
              <p className="text-base">{t("cxb_status_colon")} <span className="font-semibold">{statusLabel}</span></p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const CancelBookingFlow = ({ booking, onClose, onCancelled, initialStage = "policy" }) => {
  const { t } = useTranslation();
  const [stage, setStage] = useState(initialStage);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [refundInfo, setRefundInfo] = useState(null);

  const handleConfirm = async (reason, refundMethod) => {
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${BASE}/booking-refunds/cancel/${booking.id}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, refund_method: refundMethod }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(result.detail || t("cxb_failed_to_cancel"));
      }
      setRefundInfo(result);
      onCancelled?.(booking.id, reason);
      setStage("refund");
    } catch (e) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (stage === "policy") {
    return (
      <RefundPolicyModal
        booking={booking}
        onClose={onClose}
        onContinue={() => setStage("cancel")}
      />
    );
  }
  if (stage === "cancel") {
    return (
      <CancelBookingModal
        booking={booking}
        onClose={onClose}
        onConfirm={handleConfirm}
        submitting={submitting}
        error={error}
      />
    );
  }
  if (stage === "refund") {
    return (
      <RefundInitiatedModal
        booking={booking}
        refundInfo={refundInfo}
        onClose={onClose}
        onViewStatus={() => setStage("tracking")}
      />
    );
  }
  return <RefundTrackingModal booking={booking} onClose={onClose} />;
};

export default CancelBookingFlow;
