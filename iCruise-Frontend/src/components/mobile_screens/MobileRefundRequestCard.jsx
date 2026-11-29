import { FaRegEdit } from "react-icons/fa";
import HighlightText from "@/components/HighlightText";

// item: a row from /booking-refunds (booking_reference, traveler_name, cruise_name, booking_status, refund_status)
// highlight: the search text — marked in the reference, traveler and cruise
export default function MobileRefundRequestCard({ item, bookingStatusClass, refundStatusClass, onView, highlighted, highlight }) {
  return (
    <div
      className={`bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5 mb-3 ${
        highlighted ? "ring-2 ring-[#2563EB]" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-bold text-gray-800 break-words min-w-0"><HighlightText text={item.booking_reference} query={highlight} /></span>
        <button onClick={() => onView?.(item)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 shrink-0" title="View refund request">
          <FaRegEdit size={16} />
        </button>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Traveler</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={item.traveler_name || "—"} query={highlight} /></span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Cruise</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={item.cruise_name || "—"} query={highlight} /></span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Booking Status</span>
        <span className={bookingStatusClass}>
          {item.booking_status ? item.booking_status.charAt(0).toUpperCase() + item.booking_status.slice(1) : "—"}
        </span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Refund Status</span>
        <span className={`px-3 py-1 rounded-md text-xs font-semibold ${refundStatusClass}`}>
          {item.refund_status}
        </span>
      </div>
    </div>
  );
}
