import { Baby, BedDouble, Route } from "lucide-react";
import { childFaresOf, childFareText } from "@/utils/childFares";
import { portLabel, routeText, toStops } from "@/utils/itinerary";

// Compare only what the form edits, so ids / key order never count as a change
const stopKey = (stop) => [stop.port, stop.description, stop.programs.join(">")].map((v) => String(v || "").trim()).join("|");
const cabinKey = (c) => [
  String(c.cabin_type || "").trim().toLowerCase(), String(c.deck || "").trim().toLowerCase(),
  Number(c.seat_capacity) || 0, Number(c.price) || 0,
  [...(c.amenities || [])].map((a) => a.toLowerCase()).sort().join(","),
  String(c.description || "").trim(),
  [...(c.view_locations || [])].map((v) => v.toLowerCase()).sort().join(","),
].join("|");
const sameList = (a, b, key) => a.length === b.length && a.every((item, i) => key(item) === key(b[i]));

function ChangedTag() {
  return (
    <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
      Changed
    </span>
  );
}

function SectionTitle({ icon, children, changed }) {
  return (
    <p className="flex items-center text-xs font-semibold text-gray-500">
      <span className="text-[#2563EB] mr-1.5 flex" aria-hidden="true">{icon}</span>
      {children}
      {changed && <ChangedTag />}
    </p>
  );
}

/**
 * Itinerary + cabin types of a partner's cruise add/edit request — the parts
 * of the Add/Edit Cruise form that don't fit the simple field grid. Used by
 * the admin's Partner Request Management and the partner's My Requests.
 * data: the request's cruise_data. oldData: the cruise's current values for an
 * edit request (null otherwise) — sections that differ are tagged "Changed".
 */
export default function CruiseRequestExtras({ data, oldData = null }) {
  const stops = toStops(data?.itinerary);
  const cabins = Array.isArray(data?.cabins) ? data.cabins : [];
  // Child fares (free, or the offer — % / $ off — up to an age) — when the request carries them
  const faresSent = Boolean(data && ("child_free_max_age" in data || "child_offer_max_age" in data));
  const fares = childFaresOf(data);
  const oldFares = oldData ? childFaresOf(oldData) : null;
  const faresChanged = Boolean(oldFares && faresSent && childFareText(fares) !== childFareText(oldFares));
  if (stops.length === 0 && cabins.length === 0 && !faresSent) return null;

  // An edit request only carries a section when the partner actually sent it
  const oldStops = oldData ? toStops(oldData.itinerary) : [];
  const stopsChanged = Boolean(oldData && Array.isArray(data?.itinerary) && !sameList(stops, oldStops, stopKey));
  const cabinsChanged = Boolean(oldData && Array.isArray(data?.cabins) &&
    !sameList(cabins, Array.isArray(oldData.cabins) ? oldData.cabins : [], cabinKey));
  const totalSeats = cabins.reduce((sum, c) => sum + (Number(c.seat_capacity) || 0), 0);

  return (
    <>
      {stops.length > 0 && (
        <div className={`rounded-xl border p-4 ${stopsChanged ? "border-amber-300 bg-amber-50/40" : "border-gray-200 bg-white"}`}>
          <SectionTitle icon={<Route size={14} />} changed={stopsChanged}>Cruise itinerary · {stops.length} {stops.length === 1 ? "port" : "ports"}</SectionTitle>
          <p className="text-sm font-semibold text-gray-800 mt-1.5 break-words">{routeText(stops)}</p>
          {stopsChanged && oldStops.length > 0 && routeText(oldStops) !== routeText(stops) && (
            <p className="text-xs text-amber-700/80 italic mt-0.5 break-words">was: {routeText(oldStops)}</p>
          )}
          <ol className="mt-4">
            {stops.map((stop, i) => {
              const changed = stopsChanged && (!oldStops[i] || stopKey(oldStops[i]) !== stopKey(stop));
              const last = i === stops.length - 1;
              return (
                <li key={`${i}-${stop.port}`} className="relative flex gap-3 pb-4 last:pb-0">
                  {!last && <span className="absolute left-[11px] top-7 bottom-0 w-0.5 bg-blue-100" aria-hidden="true" />}
                  <span className={`relative z-10 w-6 h-6 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0 ring-4 ${
                    i === 0 || last ? "bg-[#1D4ED8] ring-blue-50" : "bg-[#60A5FA] ring-blue-50"}`}>
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                      {portLabel(i, stops.length)}
                      {changed && <span className="ml-1.5 normal-case tracking-normal text-amber-600 font-semibold">• updated</span>}
                    </p>
                    <p className="text-sm font-semibold text-gray-800 break-words">{stop.port}</p>
                    {stop.description && <p className="text-xs leading-relaxed text-gray-500 mt-0.5 break-words">{stop.description}</p>}
                    {stop.programs.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {stop.programs.map((program) => (
                          <span key={program} className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-[#1D4ED8] break-words">
                            {program}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 mt-0.5">No programmes</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {cabins.length > 0 && (
        <div className={`rounded-xl border p-4 ${cabinsChanged ? "border-amber-300 bg-amber-50/40" : "border-gray-200 bg-white"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle icon={<BedDouble size={14} />} changed={cabinsChanged}>Cabins · {cabins.length} {cabins.length === 1 ? "type" : "types"}</SectionTitle>
            {totalSeats > 0 && <span className="text-xs font-semibold text-gray-500">{totalSeats.toLocaleString()} seats in total</span>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
            {cabins.map((cabin, i) => (
              <div key={cabin.id ?? i} className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-gray-800 break-words">{cabin.cabin_type}</p>
                  <p className="text-sm font-bold text-[#1D4ED8] whitespace-nowrap">${Number(cabin.price || 0).toLocaleString()}</p>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {[cabin.deck, `${cabin.seat_capacity} seats`].filter(Boolean).join(" · ")}
                  <span className="text-gray-400"> · per person</span>
                </p>
                {cabin.description && (
                  <p className="text-xs text-gray-600 mt-1.5 leading-snug [overflow-wrap:anywhere]">{cabin.description}</p>
                )}
                {cabin.view_locations?.length > 0 && (
                  <p className="text-xs text-gray-500 mt-1.5 [overflow-wrap:anywhere]">
                    <span className="font-semibold text-gray-600">Cabin View / Location:</span> {cabin.view_locations.join(", ")}
                  </p>
                )}
                {cabin.amenities?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {cabin.amenities.map((amenity) => (
                      <span key={amenity} className="rounded bg-white border border-gray-200 px-1.5 py-0.5 text-[10px] text-gray-600">{amenity}</span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {faresSent && (
        <div className={`rounded-xl border p-4 ${faresChanged ? "border-amber-300 bg-amber-50/40" : "border-gray-200 bg-white"}`}>
          <SectionTitle icon={<Baby size={14} />} changed={faresChanged}>Child fares</SectionTitle>
          <p className="text-sm font-semibold text-gray-800 mt-1.5">{childFareText(fares) || "No child fares"}</p>
          {faresChanged && (
            <p className="text-xs text-amber-700/80 italic mt-0.5">was: {childFareText(oldFares) || "No child fares"}</p>
          )}
        </div>
      )}
    </>
  );
}
