import { FaRegEdit } from "react-icons/fa";
import { Trash2 } from "lucide-react";

// Generic card for the Smart Trip Planner settings lists (cruise lines, durations,
// budgets, travel styles, destinations) — they all share the same name / secondary
// value / status / edit+delete shape, just with a different secondary column.
export default function MobileSettingsListCard({ title, secondaryLabel, secondaryValue, status, onEdit, onDelete, deleteTitle = "Delete" }) {
  const isActive = status === "Active";

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5 mb-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-bold text-gray-800 break-words min-w-0">{title}</span>
        <span className={`shrink-0 px-3 py-1 rounded-md text-xs font-semibold ${isActive ? "bg-blue-600 text-white" : "bg-gray-300 text-gray-600"}`}>
          {isActive ? "Active" : "In active"}
        </span>
      </div>

      {secondaryLabel && (
        <div className="flex items-start justify-between gap-2 text-sm">
          <span className="text-gray-500 font-medium shrink-0">{secondaryLabel}</span>
          <span className="text-gray-700 text-right break-words min-w-0">{secondaryValue}</span>
        </div>
      )}

      <div className="flex justify-end gap-4 pt-1 border-t border-gray-50">
        <button onClick={onEdit} className="text-blue-600 hover:text-blue-800 p-1" title="Edit">
          <FaRegEdit size={16} />
        </button>
        <button onClick={onDelete} className="text-red-500 p-1" title={deleteTitle}>
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}
