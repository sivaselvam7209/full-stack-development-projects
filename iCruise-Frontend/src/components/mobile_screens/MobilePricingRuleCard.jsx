import { FaRegEdit } from "react-icons/fa";

// NOTE: there is no dynamic-pricing-rules backend/page in this codebase yet
// (no /pricing-rules endpoint, no real "Pricing Rules" screen) — this card has
// no page wired up to it. Kept so the shape is ready once that feature exists.
const priorityColors = {
  High: "text-[#EF4444] font-semibold",
  Medium: "text-[#F59E0B] font-semibold",
  Low: "text-[#10B981] font-semibold",
};

export default function MobilePricingRuleCard({ item, onEdit }) {
  const priorityClass = priorityColors[item.priority] || "text-gray-700";

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-gray-800">{item.name}</span>
        <button onClick={() => onEdit && onEdit(item)} className="p-2 hover:bg-gray-100 rounded-lg" title="Edit">
          <FaRegEdit size={16} />
        </button>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Trigger</span>
        <span className="text-gray-700">{item.trigger}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Adjustment</span>
        <span className="text-gray-700">{item.adjustment}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Priority</span>
        <span className={priorityClass}>{item.priority}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Status</span>
        <span className="px-3 py-1 rounded-md text-xs font-medium bg-[#DFFFF4] text-[#10B981]">
          {item.status}
        </span>
      </div>
    </div>
  );
}
