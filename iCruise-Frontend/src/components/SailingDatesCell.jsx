import { formatDay, formatRange } from "@/utils/sailingDates";

const pill = "inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap";

/**
 * A cruise's sailings in the admin / partner listings (the backend works out
 * where they stand — app/services/cruise_schedule.py date_fields):
 *   ongoing         "Sailing now" + that sailing, then the next one if any
 *   upcoming        the sailing on sale (+ how many more follow) and its last booking day
 *   booking_closed  the next sailing departs soon and its booking has closed
 *   completed       every sailing has returned — time to add the next
 *   unscheduled saved before sailing dates existed — add them
 */
export default function SailingDatesCell({ item }) {
  const days = parseInt(item.Duration, 10);
  const daysText = Number.isNaN(days) ? "" : `${days} ${days === 1 ? "day" : "days"}`;
  const state = item.sailing_state || (item.sailing_start_date ? "upcoming" : "unscheduled");
  const upcoming = item.upcoming_sailing
    || (item.sailing_start_date ? { start: item.sailing_start_date, end: item.sailing_end_date } : null);
  const more = Math.max(0, (item.upcoming_count || 0) - 1);

  if (state === "unscheduled") {
    return (
      <div className="min-w-0">
        {daysText && <p className="text-gray-600">{daysText}</p>}
        <span className={`${pill} mt-0.5 bg-amber-50 text-amber-700 ring-1 ring-amber-200`}
          title="Edit the cruise to add its start and return sailing dates — travelers can't see or book it until then.">
          Add sailing dates
        </span>
      </div>
    );
  }
  if (state === "ongoing") {
    const now = item.ongoing_sailing;
    return (
      <div className="min-w-0">
        <span className={`${pill} bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200`}>● Sailing now</span>
        <p className="text-gray-700 whitespace-nowrap mt-0.5">{formatRange(now.start, now.end)}</p>
        {item.upcoming_sailing ? (
          <p className="text-[11px] text-gray-400 whitespace-nowrap">
            Next: {formatRange(item.upcoming_sailing.start, item.upcoming_sailing.end)}{more > 0 ? ` · +${more} more` : ""}
          </p>
        ) : item.closed_sailing ? (
          <p className="text-[11px] text-rose-600 whitespace-nowrap">
            Next: {formatRange(item.closed_sailing.start, item.closed_sailing.end)} · booking closed
          </p>
        ) : (
          <p className="text-[11px] text-amber-700">No next sailing yet</p>
        )}
      </div>
    );
  }
  if (state === "booking_closed" && item.closed_sailing) {
    return (
      <div className="min-w-0">
        <span className={`${pill} bg-rose-50 text-rose-700 ring-1 ring-rose-200`}
          title="This sailing departs soon and its booking has closed. Travelers see “Booking closed”; add a next sailing to open booking again.">
          Booking closed
        </span>
        <p className="text-gray-700 whitespace-nowrap mt-0.5">{formatRange(item.closed_sailing.start, item.closed_sailing.end)}</p>
        {item.booking_closes_on && (
          <p className="text-[11px] text-gray-400 whitespace-nowrap">Closed on {formatDay(item.booking_closes_on)}</p>
        )}
      </div>
    );
  }
  if (state === "completed") {
    return (
      <div className="min-w-0">
        {daysText && <p className="text-gray-600">{daysText}</p>}
        <span className={`${pill} mt-0.5 bg-gray-100 text-gray-600`}
          title="Every sailing has returned — edit the cruise to add its next sailing.">
          All sailings completed
        </span>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <p className="text-gray-700 whitespace-nowrap">{formatRange(upcoming.start, upcoming.end)}</p>
      <p className="text-[11px] text-gray-400 whitespace-nowrap">
        {daysText}{more > 0 ? ` · +${more} more ${more === 1 ? "sailing" : "sailings"}` : ""}
      </p>
      {item.booking_closes_on && (
        <p className="text-[11px] text-[#2563EB] whitespace-nowrap">Booking closes {formatDay(item.booking_closes_on)}</p>
      )}
    </div>
  );
}
