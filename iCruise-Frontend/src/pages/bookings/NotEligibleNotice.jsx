import React from "react";
import RefundBreakdown from "./RefundBreakdown";

export default function NotEligibleNotice({ isOpen, onClose, onContinue, data, refund }) {
  if (!isOpen || !data) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white w-full max-w-[600px] max-h-[90vh] overflow-y-auto rounded-xl shadow-lg p-5 sm:p-6 relative animate-fadeIn">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-[#111827] text-lg font-semibold">Refund Request Details</h1>
          <button onClick={onClose} className="text-[#0F172A] hover:text-black text-xl"> ✕ </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-sm text-[#030229]">Booking Id</label>
            <input type="text" value={data.id} readOnly className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
          </div>
          <div>
            <label className="text-sm text-[#030229]">Traveler</label>
            <input type="text" value={data.name} readOnly className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
          </div>
          <div>
            <label className="text-sm text-[#030229]">Cruise</label>
            <input type="text" value={data.cruise} readOnly className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]" />
          </div>
          <div>
            <label className="text-sm text-[#030229]">Traveler Date</label>
            <input
              type="text"
              value={`${data.departure_date || "—"} - ${data.return_date || "—"}`}
              readOnly
              className="w-full mt-1 px-3 py-2 text-[#030229] rounded-md bg-[#F8F8F8]"
            />
          </div>
        </div>

        <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg px-4 py-3 mb-4">
          Refund amount is not available for this booking as per our cancellation policy norms.
        </div>

        {refund && (
          <div className="mb-4 rounded-lg border border-gray-200 p-4">
            <RefundBreakdown refund={refund} showPolicyTable />
          </div>
        )}

        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border rounded-md text-[#2563EB] border-[#2563EB] hover:bg-blue-50"
          >
            Close
          </button>
          <button
            onClick={onContinue}
            className="px-4 py-2 bg-[#2563EB] text-white rounded-md hover:bg-blue-700"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
