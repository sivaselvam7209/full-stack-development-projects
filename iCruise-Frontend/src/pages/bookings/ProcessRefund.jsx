import React, { useState, useEffect } from "react";

// Final step of the refund flow. The destination (iCruise Wallet vs original
// payment) was already chosen by the TRAVELER at cancellation time — the admin
// just confirms and processes it. A "Manual Refund" override is kept for
// settling offline with a custom amount.
export default function ProcessRefund({ isOpen, onClose, data, refund, error, processing, onProcess, onBack }) {
  const [manual, setManual] = useState(false);
  const [manualAmount, setManualAmount] = useState("");

  const originalAmount = refund?.original_amount ?? data?.amount ?? 0;
  // refund_amount reflects the cancellation-policy tier already applied when the
  // refund was created (e.g. 0 for a "Not Eligible" / <15-days cancellation).
  const policyRefundAmount = refund?.refund_amount ?? originalAmount;

  // Traveler's chosen destination — drives the button label and what we send.
  const travelerMethod = (refund?.refund_method || "original").toLowerCase();
  const isWallet = travelerMethod === "wallet";
  const destLabel = isWallet ? "iCruise Wallet" : "Original Payment (Card/Bank)";

  // Reset per booking — this component stays mounted across opens.
  // Pre-fill the manual box with the policy refund amount (not the full original)
  // so an admin who toggles Manual starts from the correct figure and only the
  // amount they actually enter gets refunded.
  useEffect(() => {
    if (!isOpen) return;
    setManual(false);
    setManualAmount(Number(policyRefundAmount).toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, refund]);

  if (!isOpen || !data) return null;

  const refundAmount = manual ? Number(manualAmount || 0) : policyRefundAmount;
  const cancellationFee = Math.max(originalAmount - refundAmount, 0);
  const isEligible = refund ? policyRefundAmount > 0 : true;
  const manualAmountInvalid = manual && (manualAmount === "" || isNaN(refundAmount) || refundAmount < 0 || refundAmount > originalAmount);

  // "Manual" only overrides the AMOUNT — the refund still goes to the traveler's
  // chosen destination (Wallet / Original), so the transaction never gets crossed.
  const handleProcess = () => {
    onProcess(travelerMethod, manual ? refundAmount : undefined);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-xl p-5 sm:p-6 shadow-lg">

        <div className="flex justify-between items-center mb-6">
          <h1 className="text-xl font-semibold">Process Refund</h1>
          <button onClick={onClose}>✕</button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div>
            <label className="text-sm font-semibold text-[#030229]">Booking Id</label>
            <input type="text" value={data.id} readOnly
              className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
          </div>
          <div>
            <label className="text-sm font-semibold text-[#030229]">Original Amount Paid</label>
            <input type="text" value={`$${Number(originalAmount).toFixed(2)}`} readOnly
              className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
          </div>
          <div>
            <label className="text-sm font-semibold text-[#030229]">Refund Amount</label>
            {manual ? (
              <input type="number" min="0" max={originalAmount} step="0.01" value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)} placeholder="Enter amount"
                className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md border bg-white" />
            ) : (
              <input type="text" value={`$${Number(refundAmount).toFixed(2)}`} readOnly
                className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
            )}
            {manualAmountInvalid && (
              <p className="text-xs text-red-500 mt-1">Enter an amount between $0 and ${Number(originalAmount).toFixed(2)}</p>
            )}
          </div>
        </div>

        {/* Refund destination chosen by the traveler */}
        <div className="mb-4">
          <label className="text-sm font-semibold text-[#030229]">Refund To (Traveler Selection)</label>
          <div className="w-full mt-1 px-3 py-2 rounded-md bg-[#F8F8F8] flex items-center gap-2 text-[#030229]">
            <span className="text-lg">{isWallet ? "👛" : "💳"}</span>
            <span className="font-medium text-[#16A34A]">{destLabel}</span>
          </div>
        </div>

        {!manual && (
          <>
            <div className="flex items-center gap-3 mb-4 px-1">
              <span className={`text-xs font-semibold px-3 py-1 rounded-full ${isEligible ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}`}>
                {isEligible ? "Eligible for Refund" : "Not Eligible — 0% per policy"}
              </span>
              {cancellationFee > 0 && (
                <span className="text-xs text-[#6B7280]">Retained fee: ${Number(cancellationFee).toFixed(2)}</span>
              )}
            </div>
            {!isEligible && (
              <p className="text-xs text-amber-600 mb-4 px-1">
                This booking was cancelled too close to departure to qualify for a refund under policy. You can still process $0
                to close out the request, or go Back and Reject it instead.
              </p>
            )}
          </>
        )}

        <label className="flex items-center gap-2 mb-6 px-1 cursor-pointer text-sm text-[#030229]">
          <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />
          Manual Amount <span className="text-xs text-gray-400">— override the refund amount only (still refunded to {destLabel})</span>
        </label>

        {error && <p className="text-sm text-red-500 mb-3">{error}</p>}

        <div className="flex justify-end gap-3">
          <button className="border border-[#2563EB] text-[#2563EB] px-4 py-2 rounded" onClick={onBack}>
            Back
          </button>
          <button
            className="bg-[#2563EB] text-white px-4 py-2 rounded disabled:opacity-60"
            disabled={processing || (manual && manualAmountInvalid)}
            onClick={handleProcess}
          >
            {processing
              ? "Processing…"
              : isWallet ? "Refund to Wallet" : "Refund to Original Payment"}
          </button>
        </div>
      </div>
    </div>
  );
}
