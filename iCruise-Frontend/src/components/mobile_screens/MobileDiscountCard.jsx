import { FaRegEdit } from "react-icons/fa";

// d: a discount row from /discount/get_all
// discountDisplay / daysRemainingLabel / daysRemainingClass / isActive / isUpcoming: precomputed by the parent
// (same expiry/status math the desktop table row already runs, so the two never drift apart)
export default function MobileDiscountCard({ d, discountDisplay, daysRemainingLabel, daysRemainingClass, isActive, isUpcoming, onEdit }) {
  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm mb-4 border border-gray-100 flex flex-col gap-4">
      <div className="flex justify-between items-start">
        <h3 className="font-semibold text-[#212832] text-base">{d.cruise_name || "—"}</h3>
        <span className={`px-3 py-1 rounded-md text-xs font-semibold ${
          isActive ? "bg-blue-600 text-white" : isUpcoming ? "bg-amber-100 text-amber-700" : "bg-gray-200 text-gray-600"
        }`}>
          {isActive ? "Active" : isUpcoming ? "Upcoming" : "Inactive"}
        </span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <div className="flex flex-col">
          <span className="text-xs text-gray-400 mb-0.5">Discount</span>
          <span className="font-medium text-[#2563EB]">{discountDisplay}</span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-xs text-gray-400 mb-0.5">Days Remaining</span>
          <span className={`font-medium ${daysRemainingClass}`}>{daysRemainingLabel}</span>
        </div>
      </div>

      <div className="flex justify-end gap-4 mt-1 border-t border-gray-50 pt-3">
        <button
          onClick={() => onEdit(d)}
          className="text-[#0F172A] cursor-pointer hover:bg-gray-50 p-2 rounded-full transition-colors"
        >
          <FaRegEdit size={18} />
        </button>
      </div>
    </div>
  );
}
