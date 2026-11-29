import { useEffect, useRef, useState } from "react";
import { Search, ChevronDown } from "lucide-react";
import Sidebar from "@/components/partner/Sidebar";
import Topbar from "@/components/Topbar";
import CabinInventoryGrid from "@/components/CabinInventoryGrid";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

function CruiseSelect({ cruises, selected, onSelect, loading }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className="relative flex-1 min-w-0" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full flex items-center gap-3 bg-[#F3F4F6] rounded-xl px-4 py-3 text-left outline-none cursor-pointer"
      >
        <Search size={20} className="text-gray-500 shrink-0" />
        <span className={`flex-1 min-w-0 truncate text-sm font-medium ${selected ? "text-[#141414]" : "text-gray-400"}`}>
          {selected ? selected.cruiseName : loading ? "Loading your cruises…" : "Choose a cruise"}
        </span>
        <ChevronDown size={16} className={`text-[#141414] shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute z-20 mt-2 w-full max-h-72 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-lg"
        >
          {cruises.length === 0 ? (
            <li className="px-5 py-3 text-sm text-gray-400">
              {loading ? "Loading…" : "You have no cruises yet."}
            </li>
          ) : cruises.map((cruise) => (
            <li key={cruise.id} role="option" aria-selected={selected?.id === cruise.id}>
              <button
                type="button"
                onClick={() => { onSelect(cruise); setOpen(false); }}
                className={`w-full text-left px-5 py-3 text-sm hover:bg-gray-100 cursor-pointer ${
                  selected?.id === cruise.id ? "bg-[#E6F1FF] text-[#2563EB] font-semibold" : ""
                }`}
              >
                {cruise.cruiseName}
                {cruise.Destination && <span className="text-gray-400 font-normal"> — {cruise.Destination}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Partner "Cruise Details": pick one of your cruises to see its cabin types
 * and which cabins are available, on hold or booked.
 */
export default function CruiseDetails() {
  const [showSmartTrip, setShowSmartTrip] = useState(false);
  const [openSidebar, setOpenSidebar] = useState(false);
  const [cruises, setCruises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedCruise, setSelectedCruise] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${BASE}/partner/cruises`, { credentials: "include" });
        if (res.status === 401) { window.location.href = "/admin-partner-login"; return; }
        const data = await res.json().catch(() => []);
        if (!res.ok) throw new Error(data.detail || "Unable to load your cruises.");
        if (!cancelled) setCruises(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) setLoadError(err.message || "Unable to load your cruises.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="flex min-h-screen w-full bg-[#f7f9fa] overflow-x-clip">
      <div className="hidden lg:block bg-white shrink-0 border-r border-gray-200">
        <Sidebar setShowSmartTrip={setShowSmartTrip} />
      </div>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50">
            <Sidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 w-full flex flex-col">
        <Topbar setOpenSidebar={setOpenSidebar} setShowSmartTrip={setShowSmartTrip} />

        {showSmartTrip ? (
          <div className="p-4 md:p-6">
            <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
          </div>
        ) : (
          <main className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1 max-w-7xl w-full mx-auto">
            <div>
              <h1 className="text-2xl font-semibold mb-1">Cruise Details</h1>
              <p className="text-[#8B8B8B] text-sm">
                Select any cruise to see its cabin and seat details — every cabin type, each cabin in it, and whether it is
                available, on hold or booked.
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-8">
              <h2 className="text-base font-semibold text-[#141414] whitespace-nowrap">Select a cruise</h2>
              <CruiseSelect
                cruises={cruises}
                selected={selectedCruise}
                onSelect={setSelectedCruise}
                loading={loading}
              />
            </div>

            {loadError && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-4 py-3">{loadError}</p>
            )}

            {selectedCruise ? (
              <CabinInventoryGrid cruiseId={selectedCruise.id} />
            ) : !loadError && (
              <div className="bg-white border border-dashed border-gray-300 rounded-2xl p-10 text-center">
                <p className="text-sm font-medium text-gray-600">Choose a cruise to see its cabins.</p>
                <p className="text-xs text-gray-400 mt-1">
                  Each cabin type is listed with every cabin and whether it is available, on hold or booked.
                </p>
              </div>
            )}
          </main>
        )}
      </div>
    </div>
  );
}
