// booking: a /booking-insights row (booking_reference, traveler_name, cruise_name, departure_date, booking_date, booking_status)
// statusLabel / statusStyle: precomputed by the parent (STATUS_LABEL map + getStatusStyle inline-style object)
import HighlightText from "@/components/HighlightText";

// highlight: the search text — marked in the reference, customer and cruise
export default function MobileInsightCard({ booking, statusLabel, statusStyle, highlight }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-gray-800"><HighlightText text={booking.booking_reference} query={highlight} /></span>
        <span
          className="px-3 py-1 rounded-md text-xs font-semibold"
          style={statusStyle}
        >
          {statusLabel}
        </span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Customer</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={booking.traveler_name || "—"} query={highlight} /></span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Cruise</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={booking.cruise_name || "—"} query={highlight} /></span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Travel Date</span>
        <span className="text-gray-700 text-right break-words min-w-0">{booking.departure_date || "—"}</span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Booked On</span>
        <span className="text-gray-700 text-right break-words min-w-0">{booking.booking_date || "—"}</span>
      </div>
    </div>
  );
}
