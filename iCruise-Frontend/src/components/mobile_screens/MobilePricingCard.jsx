import { DollarSign, Clock, Trash2 } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";

// row: a /price-overrides row (cruise_id, cruise_name, base_price, has_override, override_type, override_amount, start_date, end_date)
// overrideDisplay / overrideColor / afterOverrideDisplay / daysRemainingLabel / daysRemainingClass / isLive: precomputed by the parent (see getPricingRowInfo)
export default function MobilePricingCard({ row, overrideDisplay, overrideColor, afterOverrideDisplay, daysRemainingLabel, daysRemainingClass, isLive, onEdit, onDeleteOverride, readOnly }) {
  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm mb-4 border border-gray-100 flex flex-col gap-4">
      <div className="flex justify-between items-start">
        <h3 className="font-semibold text-[#212832] text-base">{row.cruise_name}</h3>
        <div className={`flex items-center gap-1.5 text-xs bg-gray-50 px-2 py-1 rounded-lg ${daysRemainingClass || "text-gray-500"}`}>
          <Clock size={12} />
          <span>{daysRemainingLabel}</span>
        </div>
      </div>

      <div className="flex items-center justify-between text-sm">
        <div className="flex flex-col">
          <span className="text-xs text-gray-400 mb-0.5">Base Price</span>
          <span className="font-medium text-[#212832]">
            {row.base_price ? `$${Number(row.base_price).toLocaleString()}` : "—"}
          </span>
        </div>

        <div className="flex flex-col items-end">
          <span className="text-xs text-gray-400 mb-0.5">Override</span>
          <span className={`font-medium ${isLive ? overrideColor : "text-gray-400"}`}>{overrideDisplay}</span>
        </div>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-xs text-gray-400">Total Price</span>
        <span className={`font-medium ${isLive ? overrideColor : "text-gray-400"}`}>{afterOverrideDisplay}</span>
      </div>

      <div className="flex justify-end gap-4 mt-1 border-t border-gray-50 pt-3">
        <button
          onClick={() => !readOnly && onEdit(row)}
          disabled={readOnly}
          title={readOnly ? "Read-only: contact admin to enable access" : "Edit pricing"}
          className={`text-[#0F172A] p-2 rounded-full transition-colors ${
            readOnly ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-gray-50"
          }`}
        >
          <FaRegEdit size={18} />
        </button>
        {row.has_override && (
          <button
            onClick={() => !readOnly && onDeleteOverride(row.cruise_id)}
            disabled={readOnly}
            title={readOnly ? "Read-only: contact admin to enable access" : "Remove override"}
            className={`text-red-500 p-2 rounded-full transition-colors ${
              readOnly ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-red-50"
            }`}
          >
            <Trash2 size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
