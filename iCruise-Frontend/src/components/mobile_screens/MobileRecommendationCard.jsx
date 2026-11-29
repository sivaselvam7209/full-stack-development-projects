import { Tag } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";

// item: a /recommendations/cruises/all row; tags: precomputed by the parent (tags + show_* flags combined)
export default function MobileRecommendationCard({ item, tags, onEdit }) {
  const isActive = item.status === "active";

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm mb-4 border border-gray-100 flex flex-col gap-4">
      <div className="flex justify-between items-start">
        <h3 className="font-semibold text-[#212832] text-base">{item.cruise_name}</h3>
        <span className={`px-3 py-1 rounded-md text-xs font-semibold ${isActive ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-600"}`}>
          {isActive ? "Active" : "Inactive"}
        </span>
      </div>

      <div className="flex items-center justify-between text-sm text-[#6B7280]">
        <div className="flex items-center gap-2 min-w-0">
          <Tag size={14} className="text-gray-400 shrink-0" />
          <span className="font-medium truncate">{tags.length > 0 ? tags.join(", ") : "None"}</span>
        </div>
      </div>

      <div className="flex justify-end gap-4 mt-1 border-t border-gray-50 pt-3">
        <button
          onClick={() => onEdit(item)}
          className="text-[#0F172A] cursor-pointer hover:bg-gray-50 p-2 rounded-full transition-colors"
        >
          <FaRegEdit size={18} />
        </button>
      </div>
    </div>
  );
}
