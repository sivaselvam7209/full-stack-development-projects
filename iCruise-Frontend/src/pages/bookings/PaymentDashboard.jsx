import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import MobilePaymentCard from "@/components/mobile_screens/MobilePaymentCard";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const SEARCH_FIELDS = [
  { kind: "Booking ID", get: (p) => p.booking_reference },
  { kind: "User", get: (p) => p.traveler_name },
  { kind: "Transaction ID", get: (p) => p.transaction_reference },
];

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const statusLabel = (bookingStatus) => {
  const s = (bookingStatus || "").toLowerCase();
  if (s === "confirmed") return "Success";
  if (s === "cancelled") return "Failed";
  return "Pending";
};

export default function PaymentList() {
  const [search, setSearch] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") || "All";

  const setStatusFilter = (newStatus) => {
    setSearchParams((prev) => {
      if (newStatus === "All") {
        prev.delete("status");
      } else {
        prev.set("status", newStatus);
      }
      return prev;
    });
  };

  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${BASE}/payments/reconciliation`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Failed to load payments (${r.status})`))))
      .then((data) => setPayments(Array.isArray(data) ? data : []))
      .catch((e) => { setError(e.message); setPayments([]); })
      .finally(() => setLoading(false));
  }, []);

  const filteredPayment = payments.filter((item) => {
    const q = search.toLowerCase();
    const matchesSearch =
      item.booking_reference.toLowerCase().includes(q) ||
      (item.traveler_name || "").toLowerCase().includes(q) ||
      (item.transaction_reference || "").toLowerCase().includes(q);

    const matchesStatus = statusFilter === "All" || statusLabel(item.booking_status) === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const getStatusStyle = (status) => {
    switch (status) {
      case "Success":
        return "bg-[#DFFFF4] text-[#10B981]";
      case "Pending":
        return "bg-[#FFF5CA] text-[#FED11D]";
      case "Failed":
        return "bg-[#FDE4E4] text-[#EF4444]";
      default:
        return "";
    }
  };

  return (
    <>
      <h1 className="text-2xl font-semibold mt-7">
        Payment Reconciliation Dashboard
      </h1>
      <p className="text-[#8B8B8B] mb-6">
        Manage and view all Your Payment Details
      </p>

      {error && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg px-4 py-3">
          {error} — is the backend server running with the latest code?
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 bg-white p-4 rounded-xl shadow-sm mb-6">
        <SearchSuggest value={search} onChange={setSearch} rows={payments} fields={SEARCH_FIELDS} className="w-full min-w-0">
          {(input) => (
            <div className="flex items-center w-full bg-gray-100 px-3 py-2 rounded-lg">
              <Search size={18} />
              <input
                type="text"
                aria-label="Search payments"
                placeholder="Search by Booking ID / User Name / Transaction ID..."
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
            className="border border-[#2563EB] text-[#2563EB] rounded-lg px-3 py-2 text-sm outline-none"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option>All</option>
            <option>Success</option>
            <option>Pending</option>
            <option>Failed</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4">
        <h2 className="font-semibold mb-4">
          {statusFilter === "All" ? `All Payments (${filteredPayment.length})` : `Filter Results`}
        </h2>

        <div className="hidden md:block overflow-x-auto max-h-[300px]">
          <table className="w-full text-sm">
            <thead className="text-[#000000] border-b">
              <tr>
                <th className="text-left py-3">Booking ID</th>
                <th className="text-left py-3">User Name</th>
                <th className="text-left py-3">Transaction ID</th>
                <th className="text-left py-3">Amount</th>
                <th className="text-left py-3">Status</th>
                <th className="text-left py-3">Matched</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center py-6 text-gray-400">Loading payments…</td></tr>
              ) : filteredPayment.map((item) => (
                <tr key={item.booking_reference} className="border-b last:border-none hover:bg-gray-50">
                  <td className="py-3"><HighlightText text={item.booking_reference} query={search} /></td>
                  <td><HighlightText text={item.traveler_name || "—"} query={search} /></td>
                  <td className="text-xs text-gray-500"><HighlightText text={item.transaction_reference || "—"} query={search} /></td>
                  <td>${item.amount.toFixed(2)}</td>
                  <td>
                    <span className={`px-3 py-1 text-xs rounded-md font-medium ${getStatusStyle(statusLabel(item.booking_status))}`}>
                      {statusLabel(item.booking_status)}
                    </span>
                  </td>
                  <td title={item.match_note}>
                    <span className="font-medium text-gray-800">
                      {statusLabel(item.booking_status) === "Success" ? (item.matched ? "Matched" : "Not yet") :
                       statusLabel(item.booking_status) === "Pending" ? "Pending" :
                       "Not yet"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!loading && filteredPayment.length === 0 && (
            <p className="text-center py-6 text-gray-400">No payments found</p>
          )}
        </div>

        {/* Mobile cards — shown only below md */}
        <div className="block md:hidden space-y-3 max-h-[420px] overflow-y-auto">
          {loading ? (
            <p className="text-center py-6 text-gray-400">Loading payments…</p>
          ) : filteredPayment.length === 0 ? (
            <p className="text-center py-6 text-gray-400">No payments found</p>
          ) : (
            filteredPayment.map((item) => (
              <MobilePaymentCard
                key={item.booking_reference}
                item={item}
                statusText={statusLabel(item.booking_status)}
                statusClass={getStatusStyle(statusLabel(item.booking_status))}
                highlight={search}
              />
            ))
          )}
        </div>
      </div>
    </>
  );
}
