import { FaRegEdit } from "react-icons/fa";
import HighlightText from "@/components/HighlightText";

// item: raw booking row from /booking-summary (booking_reference, traveler_name, cruise_name, booking_status)
// statusText / statusClass: precomputed by the parent so the status wording/coloring always matches the desktop table
// onView (optional): shows a "View" button instead of the edit icon (partner Booking Management)
// showGuests (optional): adds a "No of Guests" row
// highlight (optional): the search text — marked in the reference, traveler and cruise
export default function MobileBookingCard({ item, statusText, statusClass, highlighted, onEdit, onView, showGuests = false, highlight }) {
  return (
    <div
      className={`bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5 ${
        highlighted ? "ring-2 ring-[#2563EB]" : ""
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-gray-800"><HighlightText text={item.booking_reference || "—"} query={highlight} /></span>
        {onView ? (
          <button
            type="button"
            onClick={onView}
            className="px-4 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold"
          >
            View
          </button>
        ) : (
          <button type="button" onClick={onEdit} className="p-2 hover:bg-gray-100 rounded-lg" title="Edit booking">
            <FaRegEdit size={16} />
          </button>
        )}
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">{onView ? "Traveler Name" : "User Name"}</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={item.traveler_name || "—"} query={highlight} /></span>
      </div>

      {showGuests && (
        <div className="flex items-start justify-between gap-2 text-sm">
          <span className="text-gray-500 font-medium shrink-0">No of Guests</span>
          <span className="text-gray-700 text-right">{item.number_of_guests || "—"}</span>
        </div>
      )}

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Cruise</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={item.cruise_name || "—"} query={highlight} /></span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Status</span>
        <span className={`px-3 py-1 rounded-md text-xs font-medium ${statusClass}`}>
          {statusText}
        </span>
      </div>
    </div>
  );
}
