import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import MobileBookingCard from "@/components/mobile_screens/MobileBookingCard";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";
import BookingDetailsModal from "./BookingDetailsModal";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const STATUS_OPTIONS = ["Confirmed", "Pending", "Cancelled"];

// What the search looks in — also what it suggests while typing
const SEARCH_FIELDS = [
  { kind: "Booking ID", get: (b) => b.booking_reference },
  { kind: "Traveler", get: (b) => b.traveler_name },
  { kind: "Cruise", get: (b) => b.cruise_name },
];

const statusLabel = (s) => {
  if (!s) return "—";
  const labels = { confirmed: "Confirmed", pending: "Pending", pending_payment: "Pending", cancelled: "Cancelled" };
  return labels[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
};

const getStatusStyle = (status) => {
  switch ((status || "").toLowerCase()) {
    case "confirmed":       return "bg-[#DFFFF4] text-[#10B981]";
    case "pending":
    case "pending_payment": return "bg-[#FFF5CA] text-[#D4A800]";
    case "cancelled":       return "bg-[#FDE4E4] text-[#EF4444]";
    default:                return "bg-gray-50 text-gray-500";
  }
};

/**
 * "Booking Management Dashboard" table, shared by the partner and admin
 * Bookings pages. GET /booking-summary/all is role-scoped server-side: a
 * partner gets the bookings on their own cruises, an admin gets every booking.
 *
 * highlightRef:      booking reference to glow (notification click-through)
 * scrollToHighlight: also scroll that row into view (admin page; on the partner
 *                    page the Booking Insights table below owns the scroll)
 * rowIdPrefix:       DOM id prefix of each row
 * refreshSignal:     bump to reload the list (live notification arrived)
 */
export default function PartnerBookingManagement({
  highlightRef = null,
  scrollToHighlight = false,
  rowIdPrefix = "partner-booking-row-",
  refreshSignal = 0,
}) {
  const [bookings, setBookings]         = useState([]);
  const [loading, setLoading]           = useState(true);
  const [loadError, setLoadError]       = useState("");
  const [search, setSearch]             = useState("");
  const [searchError, setSearchError]   = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [viewBooking, setViewBooking]   = useState(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`${BASE}/booking-summary/all?limit=1000`, { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Unable to load bookings");
      setBookings(Array.isArray(data.bookings) ? data.bookings : []);
    } catch (e) {
      setBookings([]);
      setLoadError(e.message || "Unable to load bookings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadBookings(); }, [loadBookings, refreshSignal]);

  useEffect(() => {
    if (!scrollToHighlight || !highlightRef || loading) return;
    const scrollTarget = () => {
      const el = document.getElementById(`${rowIdPrefix}${highlightRef}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return true;
      }
      return false;
    };
    if (!scrollTarget()) {
      const timer = setTimeout(scrollTarget, 300);
      return () => clearTimeout(timer);
    }
  }, [scrollToHighlight, highlightRef, loading, rowIdPrefix]);

  const filteredBookings = bookings.filter((item) => {
    const q = search.toLowerCase();
    const matchesSearch =
      (item.booking_reference || "").toLowerCase().includes(q) ||
      (item.traveler_name     || "").toLowerCase().includes(q) ||
      (item.cruise_name       || "").toLowerCase().includes(q);

    const bStatus = (item.booking_status || "").toLowerCase();
    const matchesStatus =
      !statusFilter ||
      bStatus === statusFilter.toLowerCase() ||
      (statusFilter === "Pending" && (bStatus === "pending" || bStatus === "pending_payment"));

    return matchesSearch && matchesStatus;
  });

  const emptyText = loadError || (bookings.length === 0 ? "No bookings yet" : "No bookings found");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-[#141414]">Booking Management Dashboard</h1>
        <p className="text-[#8B8B8B] text-sm mt-1">Manage and view all Booking Details</p>
      </div>

      {/* Search + Status filter */}
      <div className="bg-white rounded-xl shadow-sm px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-col w-full sm:max-w-md">
          <SearchSuggest value={search} onChange={setSearch} rows={bookings} fields={SEARCH_FIELDS} className="w-full">
            {(input) => (
              <div className="flex items-center bg-gray-100 px-3 py-2 rounded-lg w-full">
                <Search size={18} className="text-gray-400 shrink-0" />
                <input
                  type="text"
                  aria-label="Search bookings"
                  placeholder="Search by Booking ID / User Name / Cruise Name..."
                  className="bg-transparent outline-none text-sm ml-2 w-full text-[#8C94A3]"
                  maxLength={100}
                  value={search}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setSearchError(/^[a-zA-Z0-9\-_ ]*$/.test(raw) ? "" : "Special characters are not allowed");
                    setSearch(raw.replace(/[^a-zA-Z0-9\-_ ]/g, ""));
                  }}
                  {...input}
                />
              </div>
            )}
          </SearchSuggest>
          {searchError && <p className="text-xs text-red-500 mt-1 ml-1">{searchError}</p>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[#6B7280] text-sm">Status:</span>
          <select
            className="border border-[#2563EB] text-[#2563EB] rounded-lg px-3 py-2 text-sm outline-none bg-white cursor-pointer min-w-[150px]"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="" className="text-[#000000]">Select an option</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s} className="text-[#000000]">{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Bookings table */}
      <div className="bg-white rounded-xl shadow-sm p-4 sm:p-6">
        <h2 className="font-semibold mb-4">
          {statusFilter ? `Filter Results (${filteredBookings.length})` : `All Bookings (${filteredBookings.length})`}
        </h2>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-[#000000] border-b sticky top-0 bg-white">
              <tr>
                <th className="text-left py-3 pr-3">Booking ID</th>
                <th className="text-left py-3 pr-3">Traveler Name</th>
                <th className="text-left py-3 pr-3">No of Guests</th>
                <th className="text-left py-3 pr-3">Cruise Name</th>
                <th className="text-left py-3 pr-3">Status</th>
                <th className="text-left py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-400">Loading bookings…</td>
                </tr>
              ) : filteredBookings.map((item, index) => {
                const isBlinking = highlightRef && highlightRef === item.booking_reference;
                return (
                  <tr
                    key={item.booking_reference || index}
                    id={`${rowIdPrefix}${item.booking_reference}`}
                    className="border-b last:border-none hover:bg-gray-50"
                    style={isBlinking ? { animation: "partner-row-glow 1s ease-in-out 5" } : undefined}
                  >
                    <td className="py-3 pr-3"><HighlightText text={item.booking_reference || "—"} query={search} /></td>
                    <td className="pr-3"><HighlightText text={item.traveler_name || "—"} query={search} /></td>
                    <td className="pr-3">{item.number_of_guests || "—"}</td>
                    <td className="pr-3"><HighlightText text={item.cruise_name || "—"} query={search} /></td>
                    <td className="pr-3">
                      <span className={`px-3 py-1 text-xs rounded-md font-medium ${getStatusStyle(item.booking_status)}`}>
                        {statusLabel(item.booking_status)}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setViewBooking(item)}
                        className="px-4 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <style>{`@keyframes partner-row-glow {
            0%, 100% { background: transparent; }
            50% { background: linear-gradient(90deg, #E0F2FE 0%, #BAE6FD 50%, #E0F2FE 100%); }
          }`}</style>

          {!loading && filteredBookings.length === 0 && (
            <p className={`text-center py-6 ${loadError ? "text-red-500" : "text-gray-400"}`}>{emptyText}</p>
          )}
        </div>

        {/* Mobile cards */}
        <div className="block md:hidden space-y-3 max-h-[420px] overflow-y-auto">
          {loading ? (
            <p className="text-center py-6 text-gray-400">Loading bookings…</p>
          ) : filteredBookings.length === 0 ? (
            <p className={`text-center py-6 ${loadError ? "text-red-500" : "text-gray-400"}`}>{emptyText}</p>
          ) : (
            filteredBookings.map((item, index) => (
              <MobileBookingCard
                key={item.booking_reference || index}
                item={item}
                statusText={statusLabel(item.booking_status)}
                statusClass={getStatusStyle(item.booking_status)}
                highlighted={highlightRef && highlightRef === item.booking_reference}
                onView={() => setViewBooking(item)}
                showGuests
                highlight={search}
              />
            ))
          )}
        </div>
      </div>

      <BookingDetailsModal booking={viewBooking} onClose={() => setViewBooking(null)} />
    </div>
  );
}
