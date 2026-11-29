import { useState, useEffect, useCallback } from "react";
import { Search } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import MobileRefundRequestCard from "@/components/mobile_screens/MobileRefundRequestCard";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// What the search looks in — also what it suggests while typing
const SEARCH_FIELDS = [
  { kind: "Booking ID", get: (r) => r.booking_reference },
  { kind: "Traveler", get: (r) => r.traveler_name },
  { kind: "Cruise", get: (r) => r.cruise_name },
];

export default function RefundCancellationManagement({ onView, refreshSignal, highlightRef }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchRefunds = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (statusFilter !== "All") params.set("status", statusFilter);
      const res = await fetch(`${BASE}/booking-refunds?${params}`, { credentials: "include" });
      setRefunds(res.ok ? await res.json() : []);
    } catch {
      setRefunds([]);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => { fetchRefunds(); }, [fetchRefunds, refreshSignal]);

  useEffect(() => {
    if (!highlightRef || loading) return;
    document.getElementById(`refund-row-${highlightRef}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightRef, loading, refunds]);

  const getBookingStatusStyle = (status) => {
    switch ((status || "").toLowerCase()) {
      case "cancelled": return "text-[#EF4444] font-medium";
      case "confirmed": return "text-[#10B981] font-medium";
      default: return "text-gray-700 font-medium";
    }
  };

  const getRefundStatusStyle = (status) => {
    switch ((status || "").toLowerCase()) {
      case "processing":
      case "pending":
        return "bg-[#FFF5CA] text-[#FED11D]";
      case "rejected":
        return "bg-[#FDE4E4] text-[#EF4444]";
      case "completed":
        return "bg-[#DFFFF4] text-[#10B981]";
      default:
        return "bg-gray-100 text-gray-700";
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm p-4 mt-6">
      <h2 className="text-lg font-semibold mb-1">Refund & Cancellation Management</h2>
      <p className="text-[#8B8B8B] text-sm mb-4">Manage and view all refund and cancellation requests</p>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 mb-4">
        <SearchSuggest value={search} onChange={setSearch} rows={refunds} fields={SEARCH_FIELDS} className="w-full min-w-0">
          {(input) => (
            <div className="flex items-center w-full bg-gray-100 px-3 py-2 rounded-lg">
              <Search size={18} />
              <input
                type="text"
                aria-label="Search refunds and cancellations"
                placeholder="Search by Booking ID / Traveler / Cruise Name..."
                className="bg-transparent outline-none text-sm ml-2 w-full text-[#8C94A3]"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value.replace(/[^a-zA-Z0-9\-_ ]/g, ""))}
                {...input}
              />
            </div>
          )}
        </SearchSuggest>
        <div className="flex items-center gap-2">
          <span className="text-[#6B7280]">Status:</span>
          <select
            className="border text-[#2563EB] rounded-lg px-3 py-2 text-sm outline-none border-[#2563EB]"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All">All</option>
            <option value="Processing">Processing</option>
            <option value="Completed">Completed</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      <div className="hidden md:block overflow-x-auto max-h-[300px]">
        <table className="w-full text-sm">
          <thead className="text-[#000000] border-b">
            <tr>
              <th className="text-left py-3">Booking ID</th>
              <th className="text-left py-3">Traveler</th>
              <th className="text-left py-3">Cruise Name</th>
              <th className="text-left py-3">Booking Status</th>
              <th className="text-left py-3">Refund Status</th>
              <th className="text-left py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="text-center py-6 text-gray-400">Loading…</td></tr>
            ) : refunds.map((item) => (
              <tr
                key={item.id}
                id={`refund-row-${item.booking_reference}`}
                className="border-b last:border-none hover:bg-gray-50"
                style={highlightRef === item.booking_reference ? { animation: "row-glow 1s ease-in-out 5" } : undefined}
              >
                <td className="py-3"><HighlightText text={item.booking_reference} query={search} /></td>
                <td><HighlightText text={item.traveler_name || "—"} query={search} /></td>
                <td><HighlightText text={item.cruise_name || "—"} query={search} /></td>
                <td>
                  <span className={getBookingStatusStyle(item.booking_status)}>
                    {item.booking_status ? item.booking_status.charAt(0).toUpperCase() + item.booking_status.slice(1) : "—"}
                  </span>
                </td>
                <td>
                  <span className={`px-3 py-1 text-xs rounded-md font-semibold ${getRefundStatusStyle(item.refund_status)}`}>
                    {item.refund_status}
                  </span>
                </td>
                <td>
                  <button
                    className="p-2 hover:bg-gray-100 rounded-lg text-gray-500"
                    title="View refund request"
                    onClick={() => onView?.(item)}
                  >
                    <FaRegEdit size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {!loading && refunds.length === 0 && (
          <p className="text-center py-6 text-gray-400">No refund or cancellation requests found</p>
        )}
      </div>

      {/* Mobile cards — shown only below md */}
      <div className="block md:hidden max-h-[420px] overflow-y-auto">
        {loading ? (
          <p className="text-center py-6 text-gray-400">Loading…</p>
        ) : refunds.length === 0 ? (
          <p className="text-center py-6 text-gray-400">No refund or cancellation requests found</p>
        ) : (
          refunds.map((item) => (
            <MobileRefundRequestCard
              key={item.id}
              item={item}
              bookingStatusClass={getBookingStatusStyle(item.booking_status)}
              refundStatusClass={getRefundStatusStyle(item.refund_status)}
              onView={onView}
              highlighted={highlightRef === item.booking_reference}
              highlight={search}
            />
          ))
        )}
      </div>
      <style>{`@keyframes row-glow {
        0%, 100% {
          background: transparent;
          box-shadow: 0 0 0 rgba(14,116,201,0);
        }
        50% {
          background: linear-gradient(90deg, #E0F2FE 0%, #BAE6FD 50%, #E0F2FE 100%);
          box-shadow:
            0 0 0 1px rgba(14,116,201,0.45),
            0 8px 18px -4px rgba(14,116,201,0.5),
            0 2px 6px rgba(14,116,201,0.35),
            inset 0 0 20px rgba(56,189,248,0.55);
        }
      }`}</style>
    </div>
  );
}
