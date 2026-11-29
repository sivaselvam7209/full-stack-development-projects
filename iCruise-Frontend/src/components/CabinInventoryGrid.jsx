import { useCallback, useEffect, useState } from "react";
import { fetchCabinOverview } from "../utils/cabinInventory";

const REFRESH_MS = 20000;

// Same three states the traveler seat map uses
const UNIT_STYLES = {
  available: "bg-white text-[#3C3C3C] border-gray-200",
  held:      "bg-amber-50 text-amber-700 border-amber-300",
  booked:    "bg-[#E4E8F0] text-[#475569] border-[#D5DBE6]",
};

const LEGEND = [
  ["available", "Available"],
  ["held", "On hold"],
  ["booked", "Booked"],
];

function unitTitle(unit) {
  if (unit.status === "booked") {
    return ["Booked", unit.booking_reference, unit.traveler_name].filter(Boolean).join(" · ");
  }
  if (unit.status === "held") {
    return unit.booking_reference ? `On hold · ${unit.booking_reference} (awaiting payment)` : "On hold — a traveler is booking this cabin";
  }
  return "Available";
}

function CabinCategoryCard({ category }) {
  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3 flex-wrap min-w-0">
          <h3 className="text-[15px] font-semibold text-[#141414] break-words">{category.name}</h3>
          {category.deck && (
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#2563EB] bg-[#E6F1FF] px-2.5 py-0.5 rounded">
              {category.deck}
            </span>
          )}
        </div>
        <p className="text-xs text-gray-500">
          {category.available} available · {category.held} held · {category.booked} booked · {category.total} total
        </p>
      </div>

      {category.amenities?.length > 0 && (
        <p className="text-xs text-gray-400 mt-1">{category.amenities.join(" · ")}</p>
      )}

      {category.units.length === 0 ? (
        <p className="text-xs text-gray-400 mt-3">No cabins set up for this type yet.</p>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2 mt-3">
          {category.units.map((unit) => (
            <div
              key={unit.id}
              title={unitTitle(unit)}
              className={`text-center text-xs font-medium py-2 px-1 rounded-lg border ${UNIT_STYLES[unit.status] || UNIT_STYLES.available}`}
            >
              {unit.code}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Cabin / seat-blocking view of one cruise: every cabin type with its cabins
 * and which of them are available, on hold or booked. Used by the partner
 * "Cruise Details" page and the admin "view partner" popup.
 */
export default function CabinInventoryGrid({ cruiseId }) {
  // Tagged with its cruise so switching cruises never shows the old cruise's cabins
  const [loaded, setLoaded] = useState({ cruiseId: null, data: null, error: "" });

  const load = useCallback(async () => {
    if (!cruiseId) return;
    try {
      const data = await fetchCabinOverview(cruiseId);
      setLoaded({ cruiseId, data, error: "" });
    } catch (err) {
      setLoaded((prev) => ({
        cruiseId,
        data: prev.cruiseId === cruiseId ? prev.data : null,
        error: err.message || "Unable to load cabin details.",
      }));
    }
  }, [cruiseId]);

  useEffect(() => {
    if (!cruiseId) return undefined;
    load();
    const timer = setInterval(load, REFRESH_MS);   // holds and bookings change live
    return () => clearInterval(timer);
  }, [cruiseId, load]);

  if (!cruiseId) return null;

  const current = loaded.cruiseId === cruiseId ? loaded : { data: null, error: "" };
  if (!current.data) {
    return (
      <p className={`text-sm py-6 text-center ${current.error ? "text-red-500" : "text-gray-400"}`}>
        {current.error || "Loading cabin details…"}
      </p>
    );
  }

  const { categories = [] } = current.data;
  if (categories.length === 0) {
    return (
      <div className="bg-white border border-dashed border-gray-300 rounded-2xl p-8 text-center">
        <p className="text-sm font-medium text-gray-600">No cabins have been added to this cruise yet.</p>
        <p className="text-xs text-gray-400 mt-1">Cabin types and seat capacity are set in the cruise listing.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-[11px] text-gray-500">
        {LEGEND.map(([status, label]) => (
          <span key={status} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-5 rounded border ${UNIT_STYLES[status]}`} />
            {label}
          </span>
        ))}
      </div>
      {current.error && (
        <p className="text-xs text-amber-600">Couldn&apos;t refresh just now — showing the last loaded status.</p>
      )}
      {categories.map((category) => (
        <CabinCategoryCard key={category.cabin_id} category={category} />
      ))}
    </div>
  );
}
