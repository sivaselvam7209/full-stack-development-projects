import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import CabinInventoryGrid from "@/components/CabinInventoryGrid";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const MotionDiv = motion.div;

// "cruise — ship" when the ship has its own name, just the cruise name otherwise
const cruiseLabel = (cruise) => {
  const name = cruise.name || `Cruise #${cruise.id}`;
  const ship = (cruise.ship_name || "").trim();
  return ship && ship.toLowerCase() !== name.trim().toLowerCase() ? `${name} — ${ship}` : name;
};

function StatCard({ label, value }) {
  return (
    <div className="bg-[#F8FAFC] border border-gray-100 rounded-2xl px-4 py-3.5">
      <span className="block text-xs text-gray-400 font-medium mb-1">{label}</span>
      <span className="block font-bold text-gray-900 text-sm sm:text-base">{value}</span>
    </div>
  );
}

/**
 * Admin "view partner" popup (Partner Management → eye button): the partner's
 * cruises in a dropdown; picking one shows its seat blocking cabin type by
 * cabin type, with every cabin's code and status.
 * partner: a Partner Management row ({ userId, partnerName, companyName, email, status, access }).
 * Render it keyed by partner.userId so its state starts fresh for each partner.
 */
export default function PartnerCruisesModal({ partner, onClose }) {
  const [details, setDetails] = useState(null); // response of /inventory/partners/{id}/cruises
  const [error, setError] = useState(partner.userId ? "" : "This partner has no login account yet.");
  const [cruiseId, setCruiseId] = useState("");

  useEffect(() => {
    if (!partner.userId) return undefined;
    let cancelled = false;
    fetch(`${BASE}/inventory/partners/${partner.userId}/cruises`, { credentials: "include" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Unable to load this partner's cruises.");
        return data;
      })
      .then((data) => { if (!cancelled) setDetails(data); })
      .catch((e) => { if (!cancelled) setError(e.message || "Unable to load this partner's cruises."); });
    return () => { cancelled = true; };
  }, [partner.userId]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const cruises = details?.cruises || [];
  const loading = !details && !error;
  const name = details?.partner_name || partner.partnerName;
  const subtitle = [details?.company_name ?? partner.companyName, details?.email || partner.email].filter(Boolean).join(" · ");

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-6">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />

      <MotionDiv
        role="dialog"
        aria-modal="true"
        aria-label={`Cruises of ${name}`}
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="relative z-10 bg-white rounded-[24px] shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-gray-100 text-left"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-5 right-5 text-gray-700 hover:text-black p-2 rounded-full hover:bg-gray-100 transition-colors z-20 cursor-pointer"
        >
          <X size={20} />
        </button>

        <div className="p-5 sm:p-8 overflow-y-auto">
          <div className="mb-6 pr-10">
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 break-words">{name}</h2>
            {subtitle && <p className="text-xs sm:text-sm text-gray-400 font-medium mt-0.5 break-all">{subtitle}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <StatCard label="Status" value={details?.status || partner.status || "—"} />
            <StatCard label="Access" value={details?.access || partner.access || "—"} />
            <StatCard label="Cruises" value={details ? cruises.length : "—"} />
          </div>

          {error ? (
            <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-4 py-3">{error}</p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-6">
                <label htmlFor="partner-cruise-select" className="text-xs sm:text-sm font-semibold text-gray-800 shrink-0">
                  Select a cruise
                </label>
                <select
                  id="partner-cruise-select"
                  value={cruiseId}
                  onChange={(e) => setCruiseId(e.target.value)}
                  disabled={loading || cruises.length === 0}
                  className="w-full sm:w-80 border border-gray-900 rounded-xl px-4 py-2 bg-white text-xs sm:text-sm font-medium text-gray-800 outline-none cursor-pointer focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
                >
                  <option value="">
                    {loading ? "Loading cruises…" : cruises.length === 0 ? "No cruises yet" : "Choose a cruise..."}
                  </option>
                  {cruises.map((cruise) => (
                    <option key={cruise.id} value={cruise.id}>{cruiseLabel(cruise)}</option>
                  ))}
                </select>
              </div>

              {details && cruises.length === 0 && (
                <p className="text-sm text-gray-500 bg-[#F8FAFC] border border-gray-100 rounded-xl px-4 py-3">
                  This partner has not listed any cruises yet.
                </p>
              )}

              {/* Seat blocking of the chosen cruise, cabin type by cabin type */}
              {cruiseId && <CabinInventoryGrid cruiseId={Number(cruiseId)} />}
            </>
          )}
        </div>
      </MotionDiv>
    </div>
  );
}
