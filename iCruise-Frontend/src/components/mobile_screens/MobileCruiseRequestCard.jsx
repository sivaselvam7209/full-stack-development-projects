// req: a row from /partner/cruise-requests (cruise_name, request_type, status, created_at)
import { formatRange } from "@/utils/sailingDates";

const TYPE_LABEL = { add: "Add Cruise", edit: "Edit Cruise", delete: "Delete Cruise" };
const TYPE_STYLE = { add: "bg-blue-100 text-blue-700", edit: "bg-purple-100 text-purple-700", delete: "bg-red-100 text-red-600" };
const STATUS_STYLE = { pending: "bg-yellow-100 text-yellow-700", accepted: "bg-green-100 text-green-600", rejected: "bg-red-100 text-red-500" };

export default function MobileCruiseRequestCard({ req, onView, highlighted }) {
  return (
    <div
      id={`req-row-${req.id}`}
      className={`bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5 mb-3 ${
        highlighted ? "ring-2 ring-[#2563EB]" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-gray-800 truncate min-w-0">{req.cruise_name || "—"}</span>
        <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${TYPE_STYLE[req.request_type] || "bg-gray-100 text-gray-600"}`}>
          {TYPE_LABEL[req.request_type] || req.request_type}
        </span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Status</span>
        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${STATUS_STYLE[req.status] || "bg-gray-100 text-gray-500"}`}>
          {req.status.charAt(0).toUpperCase() + req.status.slice(1)}
        </span>
      </div>

      {(() => {
        // The request's sailing dates; an edit without new dates keeps the cruise's
        const d = req.cruise_data || {};
        const c = req.current_cruise_data || {};
        const range = formatRange(d.sailing_start_date || c.sailing_start_date, d.sailing_end_date || c.sailing_end_date);
        // …and how many next sailings follow it
        const nextCount = (Array.isArray(d.next_sailings) ? d.next_sailings : c.next_sailings || []).length;
        const shown = range && nextCount ? `${range} +${nextCount} next` : range;
        return shown ? (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-gray-500 font-medium">Sailing</span>
            <span className="text-gray-700 text-right">{shown}</span>
          </div>
        ) : null;
      })()}

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Date</span>
        <span className="text-gray-700">{req.created_at ? new Date(req.created_at).toLocaleDateString() : "—"}</span>
      </div>

      <div className="flex justify-end pt-1 border-t border-gray-50">
        <button
          onClick={() => onView(req)}
          className="text-xs px-3 py-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 transition-colors"
        >
          View
        </button>
      </div>
    </div>
  );
}
