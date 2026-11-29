import React, { useEffect, useState } from "react";
import RefundBreakdown, { formatDate } from "./RefundBreakdown";

export default function RefundView({ isOpen, onClose, data, refund, loading, error, onApprove, onReject }) {
  const [reason, setReason] = useState("");
  const [eligibility, setEligibility] = useState("Eligible");

  useEffect(() => {
    if (!isOpen) return;
    setReason(refund?.reason || "");
    setEligibility(refund?.eligibility || "Eligible");
  }, [isOpen, refund]);

  if (!isOpen || !data) return null;

  // Already finalized — nothing left to approve/reject, show it read-only.
  const isFinalized = refund && ["Completed", "Rejected"].includes(refund.refund_status);

  const travelerDate = refund?.travel_dates
    || `${data.departure_date || "—"} - ${data.return_date || "—"}`;

  const requestedOn = formatDate(refund?.requested_on || new Date().toISOString());

  // The traveler chose where the refund should go at cancellation time.
  const methodLabel = {
    original: "Original Payment (Card/Bank)",
    stripe:   "Original Payment (Card/Bank)",
    card:     "Original Payment (Card/Bank)",
    wallet:   "iCruise Wallet",
    manual:   "Manual Refund",
  }[(refund?.refund_method || "").toLowerCase()] || "—";
  const isWalletChoice = (refund?.refund_method || "").toLowerCase() === "wallet";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">

      <div className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-xl shadow-lg p-5 sm:p-6 relative animate-fadeIn">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-[#111827] text-lg font-semibold">Refund Request Details</h1>
          <button
            onClick={onClose}
            className="text-[#0F172A] hover:text-black text-xl" > ✕ </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-sm text-[#030229]">Booking Id</label>
            <input
              type="text"
              value={data.id}
              readOnly
              className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]"
            />
          </div>

          <div>
            <label className="text-sm text-[#030229]">Traveler</label>
            <input
              type="text"
              value={data.name}
              readOnly
              className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]"
            />
          </div>

          <div>
            <label className="text-sm text-[#030229]">Cruise</label>
            <input
              type="text"
              value={data.cruise}
              readOnly
              className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]"
            />
          </div>

          <div>
            <label className="text-sm text-[#030229]">Traveler Date</label>
            <input
              type="text"
              value={travelerDate}
              readOnly
              className="w-full mt-1 px-3 py-2  text-[#030229] rounded-md bg-[#F8F8F8]"
            />
          </div>
        </div>

        {refund && (
          <div className="mb-4">
            <label className="text-sm text-[#030229]">Refund To (Traveler Selection)</label>
            <div className="w-full mt-1 px-3 py-2 rounded-md bg-[#F8F8F8] flex items-center gap-2 text-[#030229]">
              <span className="text-lg">{isWalletChoice ? "👛" : "💳"}</span>
              <span className="font-medium text-[#16A34A]">{methodLabel}</span>
            </div>
          </div>
        )}

        {/* Amount, % and the policy rule behind it (the footer shows a finished refund's status) */}
        {refund && (
          <div className="mb-4 rounded-lg border border-gray-200 p-4">
            <RefundBreakdown refund={refund} showPolicyTable showStatus={!isFinalized} />
          </div>
        )}

        <div className="mb-4">
          <h3 className="font-medium mb-2 text-lg text-[#111827]">Cancellation Information</h3>
          <div className="mb-3">
            <label className="text-sm text-[#030229]">
              Cancellation Reason
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Enter cancellation reason"
              disabled={!!refund}
              className="w-full mt-1 px-3 py-2 border rounded-md bg-[#F8F8F8] text-[#030229]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm text-[#030229]">Requested On</label>
              <input
                type="text"
                value={requestedOn}
                readOnly
                className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]"
              />
            </div>

            <div>
                <label className="text-sm text-[#030229]">Refund Eligibility</label>
              {isFinalized ? (
                <input
                  type="text"
                  value={eligibility}
                  readOnly
                  className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]"
                />
              ) : (
                <select
                  value={eligibility}
                  onChange={(e) => setEligibility(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md border"
                >
                  <option>Eligible</option>
                  <option>Not Eligible</option>
                </select>
              )}
            </div>
          </div>
        </div>

        {error && <p className="text-sm text-red-500 mb-3">{error}</p>}

        {isFinalized ? (
          <div className="flex items-center justify-between mt-6">
            <span className={`text-xs font-semibold px-3 py-1 rounded-full ${
              refund.refund_status === "Completed" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"
            }`}>
              {refund.refund_status === "Completed" ? "Refund Completed" : "Request Rejected"}
            </span>
            <button
              onClick={onClose}
              className="px-4 py-2 border rounded-md text-[#2563EB] border-[#2563EB] hover:bg-blue-50"
            >
              Close
            </button>
          </div>
        ) : (
          <div className="flex justify-end gap-3 mt-6">
            <button
              onClick={onReject}
              className="px-4 py-2 border rounded-md text-[#2563EB] border-[#2563EB] hover:bg-blue-50"
            >
              Reject Request
            </button>
            <button
              disabled={loading || eligibility === "Not Eligible"}
              className="px-4 py-2 bg-[#2563EB] text-[#FFFFFF] rounded-md hover:bg-blue-700 disabled:opacity-60"
              onClick={() => onApprove(reason, eligibility)}
            >
              {loading ? "Loading…" : "Approve Refund"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
