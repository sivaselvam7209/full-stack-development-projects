import { Trash2 } from "lucide-react";

// ann: a row from /admin/support/announcements (announcement_id, title, message, status)
export default function MobileAnnouncementCard({ ann, onToggle, onDelete }) {
  const isActive = ann.status === "Active";

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5 mb-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-bold text-gray-800 break-words min-w-0">{ann.title}</span>
        <span className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium ${isActive ? "bg-[#DFFFF4] text-[#10B981]" : "bg-gray-100 text-gray-500"}`}>
          {ann.status}
        </span>
      </div>

      <p className="text-sm text-gray-700 line-clamp-2">{ann.message}</p>

      <div className="flex items-center justify-end gap-2 pt-1 border-t border-gray-50">
        <button
          onClick={() => onToggle(ann)}
          className="px-3 py-1.5 rounded-lg border border-[#2563EB] text-[#2563EB] hover:bg-blue-50 transition-colors text-xs font-semibold"
        >
          {isActive ? "Set Inactive" : "Set Active"}
        </button>
        <button onClick={() => onDelete(ann)} title="Delete announcement" className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-red-50 transition-colors text-red-500">
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}
