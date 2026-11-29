import React from "react";

const REFUND_POLICY_TABLE = [
  { range: "90+ days",          pct: "100%", note: "(except non-refundable deposit if applicable)" },
  { range: "60–89 days",        pct: "75%" },
  { range: "30–59 days",        pct: "50%" },
  { range: "15–29 days",        pct: "25%" },
  { range: "Less than 15 days", pct: "No Refund" },
];

// Admin-facing confirmation step shown when approving a refund — surfaces the
// already-computed amount/eligibility (set by the cancellation-policy tier at
// the time the traveler cancelled) plus the policy table for context, instead
// of jumping straight into Process Refund with no explanation.
export default function RefundReviewModal({ isOpen, onClose, onContinue, onReject, data, refund, processing }) {
  if (!isOpen || !data || !refund) return null;

  const originalAmount = Number(refund.original_amount || 0);
  const refundAmount = Number(refund.refund_amount ?? originalAmount);
  const isEligible = refundAmount > 0;
  const pct = originalAmount > 0 ? Math.round((refundAmount / originalAmount) * 100) : 0;

  // Departure date is a real ISO date for fixed bookings, or a free-text value
  // like "My Dates are Flexible" for flexible ones — Date() parsing fails on
  // the latter, which is exactly how we tell them apart.
  const parsedDeparture = refund.departure_date ? new Date(refund.departure_date) : null;
  const isFixedDate = parsedDeparture && !isNaN(parsedDeparture.getTime());

  let timing = null;
  if (isFixedDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysRemaining = Math.floor((parsedDeparture - today) / 86400000);
    timing = {
      dateText: parsedDeparture.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
      daysRemaining,
    };
  } else if (refund.booking_date) {
    const bookingDate = new Date(refund.booking_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysSinceBooking = Math.floor((today - bookingDate) / 86400000);
    timing = {
      flexible: true,
      daysRemaining: 60 - daysSinceBooking,
    };
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-xl shadow-lg p-5 sm:p-6 relative animate-fadeIn">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-[#111827] text-lg font-semibold">Review Refund Before Approving</h1>
          <button onClick={onClose} className="text-[#0F172A] hover:text-black text-xl"> ✕ </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-sm text-[#030229]">Booking Id</label>
            <input type="text" value={data.id} readOnly className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
          </div>
          <div>
            <label className="text-sm text-[#030229]">Cruise</label>
            <input type="text" value={data.cruise} readOnly className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
          </div>
        </div>

        <p className="text-sm text-[#030229] mb-2">As per our refund policy, the amount refunded depends on how many days before the cruise the booking was cancelled:</p>
        <div className="rounded-lg border border-gray-200 mb-4 overflow-x-auto">
          <table className="w-full text-sm min-w-[380px]">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 font-semibold text-[#030229]">Days Before Cruise</th>
                <th className="text-left px-3 py-2 font-semibold text-[#030229]">Refund</th>
              </tr>
            </thead>
            <tbody>
              {REFUND_POLICY_TABLE.map((row) => (
                <tr key={row.range} className="border-t border-gray-100">
                  <td className="px-3 py-2 text-[#030229]">{row.range}</td>
                  <td className="px-3 py-2 text-[#030229]">
                    {row.pct}
                    {row.note && <span className="text-xs text-gray-400"> {row.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={`rounded-lg px-4 py-3 mb-4 ${isEligible ? "bg-green-50 border border-green-200" : "bg-red-50 border border-red-200"}`}>
          <p className={`text-sm font-semibold ${isEligible ? "text-green-700" : "text-red-600"}`}>
            {isEligible ? `Eligible for a ${pct}% refund` : "Not Eligible — no refund available per policy"}
          </p>
          <p className="text-xl font-bold mt-1 text-[#030229]">
            Refund Amount: ${refundAmount.toFixed(2)} <span className="text-sm font-normal text-gray-500">of ${originalAmount.toFixed(2)} paid</span>
          </p>

          {timing && (
            <div className="mt-2 pt-2 border-t border-black/10">
              {timing.dateText && (
                <p className="text-sm text-[#030229]">Departure Date: <span className="font-semibold">{timing.dateText}</span></p>
              )}
              {timing.flexible && (
                <p className="text-xs text-gray-500">Flexible-date booking — refund window is based on days since booking, not departure.</p>
              )}
              {isEligible ? (
                <p className="text-sm font-semibold text-[#030229] mt-0.5">{Math.max(timing.daysRemaining, 0)} day(s) remaining to qualify</p>
              ) : (
                <p className="text-sm font-semibold text-red-600 mt-0.5">Refund date expired</p>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3">
          <button
            onClick={onReject}
            disabled={processing}
            className="px-4 py-2 border rounded-md text-[#2563EB] border-[#2563EB] hover:bg-blue-50 disabled:opacity-60"
          >
            Reject
          </button>
          <button
            onClick={onContinue}
            disabled={processing}
            className="px-4 py-2 bg-[#2563EB] text-white rounded-md hover:bg-blue-700 disabled:opacity-60"
          >
            Continue to Approve
          </button>
        </div>
      </div>
    </div>
  );
}
