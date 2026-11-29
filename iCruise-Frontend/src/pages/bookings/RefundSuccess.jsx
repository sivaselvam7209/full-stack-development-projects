import React from "react";
import { FiCheckCircle, FiCreditCard, FiDollarSign} from "react-icons/fi";
import { CiCalendar } from "react-icons/ci";
import { TbHome } from "react-icons/tb";

export default function RefundSuccess({ isOpen, onClose, refund }) {
  if (!isOpen || !refund) return null;

  const fmtMoney = (n) => `$${Number(n || 0).toFixed(2)}`;
  const processedDate = refund.requested_on
    ? new Date(refund.requested_on).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">

      <div className="w-full max-w-[420px] max-h-[90vh] overflow-y-auto rounded-xl overflow-x-hidden shadow-xl bg-white">


        <div className="bg-gradient-to-r from-[#00BC7D] to-[#009689] text-white text-center py-6 px-4 relative">

          <div className="flex justify-center mb-3">
            <div className="bg-white p-3 rounded-full">
              <FiCheckCircle className="text-[#00BC7D]"/>
            </div>
          </div>

          <h2 className="text-xl font-bold">Refund Completed</h2>
          <p className="text-sm opacity-90">
            Your refund has been processed successfully
          </p>
        </div>


        <div className="p-4">


          <div className="bg-[#ECFDF5] border border-[#A4F4CF] rounded-lg p-3 text-sm mb-4">
            <p className="flex items-center gap-2 font-medium text-[#004F3B]">
               <FiCheckCircle />
              Refund Credit to Original Account
            </p>
        <p className="text-xs text-[#007A55] mt-2">
              The refund amount has been credited back to your original payment method
            </p>
          </div>
<div className="bg-gradient-to-r from-[#F9FAFB] to-[#F3F4F6] border border-[#E5E7EB] rounded-lg p-4 mb-4">
  <div className="flex items-center gap-3">
    <div className="flex items-center justify-center w-12 h-12 rounded-full bg-[#00BA88] text-white text-2xl">
      <FiDollarSign  />
    </div>

    <div>
      <div className="text-sm text-[#4A5565]">Refund Amount</div>
      <div className="text-2xl font-bold text-[#101828]">
        {fmtMoney(refund.refund_amount)}
      </div>
    </div>
  </div>
  <hr className="my-4" />
  <div className="flex justify-between text-xs">
    <span className="text-[#4A5565]">Original Amount</span>
    <span className="font-semibold text-[#101828]">{fmtMoney(refund.original_amount)}</span>
  </div>
  <div className="flex justify-between text-xs mt-2">
    <span className="text-[#4A5565]">Retained Fee</span>
    <span className="text-[#E7000B] font-semibold">-{fmtMoney(refund.cancellation_fee)}</span>
  </div>

</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-xs">

            <div className="border border-[#E5E7EB] rounded-lg p-3">
              <p className="text-[#6A7282] mb-1 flex items-center gap-2"><FiCreditCard />Payment Method</p>
              <p className="font-medium text-[#101828] mt-2 font-semibold">
                {refund.refund_method === "manual" ? "Manual Refund" : "Original Payment Method"}
              </p>
            </div>

            <div className="border border-[#E5E7EB] rounded-lg p-3">
              <p className="text-[#6A7282] mb-1 flex items-center gap-2"><CiCalendar />Processed Date</p>
              <p className="font-medium text-[#101828] mt-2 font-semibold">{processedDate}</p>
              <p className="text-[#4A5565]">3–5 Business Days</p>
            </div>

          </div>


          <div className="flex justify-between items-start gap-3 bg-[#EFF6FF] border border-[#BEDBFF] rounded-lg p-3 text-sm mb-4">

  <div className="min-w-0">
    <p className="text-xs text-[#155DFC]">Booking ID</p>
    <p className="font-semibold text-[#1C398E] break-words">{refund.booking_reference}</p>
  </div>


  <div className="text-right min-w-0">
    <p className="text-xs text-[#155DFC]">Transaction ID</p>
    <p className="font-semibold text-[#1C398E] break-words">{refund.transaction_id || "—"}</p>
  </div>

</div>


  <button
  onClick={onClose}
  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-[#00BC7D] to-[#009689] text-white py-3 rounded-lg font-medium"
>
  <TbHome className="text-lg" />
  Go to Dashboard
</button>

        </div>
      </div>
    </div>
  );
}
