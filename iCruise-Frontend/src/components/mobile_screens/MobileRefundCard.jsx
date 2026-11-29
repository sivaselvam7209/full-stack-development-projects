import { FaRegEdit } from "react-icons/fa";
import HighlightText from "@/components/HighlightText";

// item: a commission-rule row from /commissions/rules or /partner/commission-rules
// commissionDisplay: precomputed by the parent (flat vs percentage formatting)
// showEdit: false on the partner's read-only view (matches the desktop table hiding the Edit column there)
// highlight: the search text — marked in the partner and cruise names
export default function MobileRefundCard({ item, commissionDisplay, onEdit, showEdit = true, highlight }) {
  const isActive = item.is_active;

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-bold text-gray-800 break-words min-w-0"><HighlightText text={item.partner_name} query={highlight} /></span>
        {showEdit && (
          <button onClick={() => onEdit && onEdit(item)} className="p-2 hover:bg-gray-100 rounded-lg shrink-0" title="Edit">
            <FaRegEdit size={16} />
          </button>
        )}
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Rule Type</span>
        <span className="text-gray-700 text-right break-words min-w-0">{item.rule_type}</span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Cruise</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={item.cruise_name || "All Cruises"} query={highlight} /></span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Commission</span>
        <span className="text-gray-700 font-semibold">{commissionDisplay}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Status</span>
        <span className={`px-3 py-1 rounded-md text-xs font-medium ${isActive ? "bg-[#DFFFF4] text-[#10B981]" : "bg-[#FDE4E4] text-[#EF4444]"}`}>
          {isActive ? "Active" : "Inactive"}
        </span>
      </div>
    </div>
  );
}
