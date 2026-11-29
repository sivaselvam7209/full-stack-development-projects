import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { HiMiniFunnel } from "react-icons/hi2";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// What the search looks in — also what it suggests while typing
const SEARCH_FIELDS = [
  { kind: "Cruise", get: (r) => r.cruiseName },
  { kind: "Partner", get: (r) => r.partner_name },
  { kind: "Company", get: (r) => r.company_name },
  { kind: "Destination", get: (r) => r.Destination },
  { kind: "Port", get: (r) => (Array.isArray(r.cruisePort) ? r.cruisePort : []) },
];

const formatDuration = (d) => {
  if (d == null || d === "") return "—";
  const s = String(d).trim();
  return /^\d+$/.test(s) ? `${s} Days` : s;
};

const formatPrice = (p) => (p == null || p === "" ? "—" : `$${Number(p).toLocaleString()}`);

const isActive = (row) => String(row.Status || "").toLowerCase() === "active";

function StatusBadge({ row }) {
  return (
    <span
      className={`inline-block px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
        isActive(row) ? "bg-[#2563EB] text-white" : "bg-gray-200 text-gray-600"
      }`}
    >
      {isActive(row) ? "Active" : "In active"}
    </span>
  );
}

// Partner cruises stay hidden from the Listings page until the admin sets a
// commission for them — flag those here so they're easy to spot.
function CommissionNote({ row }) {
  if (row.commission_configured !== false) return null;
  return <span className="block mt-1 text-[11px] text-amber-600 font-medium">Commission not set</span>;
}

/**
 * Admin "Partner Listings" — every cruise listed by a partner, with the
 * owning partner and company (GET /admin/partner-listings). Read-only: a
 * partner's cruise is edited or removed from the Listings page.
 */
export default function PartnerListingsTable() {
  const [rows, setRows]               = useState([]);
  const [loading, setLoading]         = useState(true);
  const [loadError, setLoadError]     = useState("");
  const [search, setSearch]           = useState("");
  const [statusFilter, setStatusFilter]   = useState("all");   // all | active | inactive
  const [partnerFilter, setPartnerFilter] = useState("all");   // all | partner_id
  const [showFilters, setShowFilters] = useState(false);
  const filtersRef = useRef(null);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`${BASE}/admin/partner-listings`, { credentials: "include" });
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error(data.detail || "Unable to load partner listings");
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      setRows([]);
      setLoadError(e.message || "Unable to load partner listings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadListings(); }, [loadListings]);

  // Close the Filters popover on outside click
  useEffect(() => {
    if (!showFilters) return;
    const onDown = (e) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target)) setShowFilters(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showFilters]);

  const partners = useMemo(() => {
    const map = new Map();
    rows.forEach((r) => {
      if (r.partner_id != null && !map.has(r.partner_id)) {
        map.set(r.partner_id, r.partner_name || r.company_name || r.partner_email || `Partner #${r.partner_id}`);
      }
    });
    return [...map.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  }, [rows]);

  const filtered = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || [
      r.cruiseName, r.partner_name, r.company_name, r.Destination,
      Array.isArray(r.cruisePort) ? r.cruisePort.join(" ") : r.cruisePort,
      String(r.id),
    ].some((v) => String(v || "").toLowerCase().includes(q));
    const matchesStatus =
      statusFilter === "all" || (statusFilter === "active" ? isActive(r) : !isActive(r));
    const matchesPartner = partnerFilter === "all" || String(r.partner_id) === partnerFilter;
    return matchesSearch && matchesStatus && matchesPartner;
  });

  const activeFilterCount = (statusFilter !== "all" ? 1 : 0) + (partnerFilter !== "all" ? 1 : 0);

  const emptyText = loadError || (rows.length === 0 ? "No partner listings yet" : "No listings match your search");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl shadow-sm px-4 sm:px-6 py-5">
        <h2 className="text-2xl font-semibold text-[#141414]">Partner Listings</h2>
        <p className="text-[#8B8B8B] text-sm mt-1">Manage and view all available cruise packages</p>
      </div>

      {/* Search + Filters */}
      <div className="bg-white rounded-xl shadow-sm px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <SearchSuggest value={search} onChange={setSearch} rows={rows} fields={SEARCH_FIELDS} className="w-full sm:max-w-sm">
          {(input) => (
            <div className="flex items-center bg-gray-100 px-3 py-2 rounded-lg w-full">
              <Search size={18} className="text-gray-400 shrink-0" />
              <input
                type="text"
                aria-label="Search partner listings"
                placeholder="Search by cruise name, route, ID.."
                className="bg-transparent outline-none text-sm ml-2 w-full text-[#8C94A3]"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                {...input}
              />
            </div>
          )}
        </SearchSuggest>

        <div className="relative self-end sm:self-auto" ref={filtersRef}>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-[#141414] hover:bg-gray-50 border border-gray-100"
          >
            <HiMiniFunnel className="text-[#2563EB]" size={18} />
            Filters
            {activeFilterCount > 0 && (
              <span className="ml-1 px-1.5 rounded-full bg-[#2563EB] text-white text-[11px]">{activeFilterCount}</span>
            )}
          </button>

          {showFilters && (
            <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-lg border border-gray-100 p-4 z-30 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none"
                >
                  <option value="all">All</option>
                  <option value="active">Active</option>
                  <option value="inactive">In active</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Partner</label>
                <select
                  value={partnerFilter}
                  onChange={(e) => setPartnerFilter(e.target.value)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none"
                >
                  <option value="all">All partners</option>
                  {partners.map(([id, name]) => (
                    <option key={id} value={String(id)}>{name}</option>
                  ))}
                </select>
              </div>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => { setStatusFilter("all"); setPartnerFilter("all"); }}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm p-4 sm:p-6">
        <h3 className="font-semibold text-lg mb-4">Partner Details ({filtered.length})</h3>
        {/* Desktop */}
        <div className="hidden md:block overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-[#000000] border-b sticky top-0 bg-white">
              <tr>
                <th className="text-left py-3 pr-3">Partner Name</th>
                <th className="text-left py-3 pr-3">Company Name</th>
                <th className="text-left py-3 pr-3">Cruise Name</th>
                <th className="text-left py-3 pr-3">Destination</th>
                <th className="text-left py-3 pr-3">Duration</th>
                <th className="text-left py-3 pr-3">Base Price</th>
                <th className="text-left py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-400">Loading partner listings…</td>
                </tr>
              ) : filtered.map((r) => (
                <tr key={r.id} className="border-b last:border-none hover:bg-gray-50">
                  <td className="py-3 pr-3 font-medium text-[#141414]"><HighlightText text={r.partner_name || "—"} query={search} /></td>
                  <td className="pr-3"><HighlightText text={r.company_name || "—"} query={search} /></td>
                  <td className="pr-3"><HighlightText text={r.cruiseName || "—"} query={search} /></td>
                  <td className="pr-3"><HighlightText text={r.Destination || "—"} query={search} /></td>
                  <td className="pr-3">{formatDuration(r.Duration)}</td>
                  <td className="pr-3 font-semibold">{formatPrice(r.base_price)}</td>
                  <td className="py-2">
                    <StatusBadge row={r} />
                    <CommissionNote row={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && filtered.length === 0 && (
            <p className={`text-center py-6 ${loadError ? "text-red-500" : "text-gray-400"}`}>{emptyText}</p>
          )}
        </div>

        {/* Mobile */}
        <div className="block md:hidden space-y-3 max-h-[480px] overflow-y-auto">
          {loading ? (
            <p className="text-center py-6 text-gray-400">Loading partner listings…</p>
          ) : filtered.length === 0 ? (
            <p className={`text-center py-6 ${loadError ? "text-red-500" : "text-gray-400"}`}>{emptyText}</p>
          ) : filtered.map((r) => (
            <div key={r.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2 text-sm">
              <p className="font-bold text-gray-800 break-words"><HighlightText text={r.cruiseName || "—"} query={search} /></p>
              {[
                ["Partner", r.partner_name],
                ["Company", r.company_name],
                ["Destination", r.Destination],
                ["Duration", formatDuration(r.Duration)],
                ["Base Price", formatPrice(r.base_price)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-2">
                  <span className="text-gray-500 font-medium shrink-0">{label}</span>
                  <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={value || "—"} query={search} /></span>
                </div>
              ))}
              <div className="flex items-start justify-between gap-2">
                <span className="text-gray-500 font-medium">Status</span>
                <span className="text-right"><StatusBadge row={r} /><CommissionNote row={r} /></span>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
