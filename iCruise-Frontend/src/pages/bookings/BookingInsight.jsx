import { useState, useEffect, useCallback } from 'react';
import { Ship, Search, ChevronDown, Calendar, Clock } from 'lucide-react';
import iconTotalBookings from '../../assets/Frame 1000005002.png';
import iconConfirmed from '../../assets/Frame 1000005003.png';
import iconCancelled from '../../assets/Frame 1000005004.png';
import MobileInsightCard from '@/components/mobile_screens/MobileInsightCard';
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const SEARCH_FIELDS = [
  { kind: "Booking ID", get: (b) => b.booking_reference },
  { kind: "Customer", get: (b) => b.traveler_name },
  { kind: "Cruise", get: (b) => b.cruise_name },
];

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const STATUS_TO_PARAM = { Completed: "confirmed", Processing: "pending", Cancelled: "cancelled" };

const STATUS_LABEL = {
  confirmed: "Completed",
  cancelled: "Cancelled",
  cancel_requested: "Pending",
  pending: "Processing",
  pending_payment: "Processing",
  initiated: "Processing",
  cabin_selected: "Processing",
};

export default function BookingInsight({ highlightRef }) {
  const [filterStatus, setFilterStatus] = useState('All');
  const [isStatusFilterOpen, setIsStatusFilterOpen] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const [summary, setSummary] = useState({ total_bookings: 0, completed: 0, pending: 0, cancelled: 0 });
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${BASE}/booking-insights/summary`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Failed to load summary (${r.status})`))))
      .then(setSummary)
      .catch((e) => setError(e.message));
  }, []);

  const loadBookings = useCallback(() => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (filterStatus !== 'All') params.set("status", STATUS_TO_PARAM[filterStatus]);
    if (dateFrom) params.set("start_date", dateFrom);
    if (dateTo) params.set("end_date", dateTo);

    fetch(`${BASE}/booking-insights?${params}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Failed to load bookings (${r.status})`))))
      .then((data) => setBookings(Array.isArray(data) ? data : []))
      .catch((e) => { setError(e.message); setBookings([]); })
      .finally(() => setLoading(false));
  }, [filterStatus, dateFrom, dateTo]);

  useEffect(() => { loadBookings(); }, [loadBookings]);

  const filteredBookings = bookings.filter((b) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      b.booking_reference.toLowerCase().includes(q) ||
      (b.traveler_name || "").toLowerCase().includes(q) ||
      (b.cruise_name || "").toLowerCase().includes(q)
    );
  });

  // Scroll to + glow the highlighted row once data is loaded (declared after filteredBookings to avoid TDZ)
  useEffect(() => {
    if (!highlightRef || loading) return;
    const el = document.getElementById(`insight-row-${highlightRef}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightRef, loading, filteredBookings]);

  const hasDateFilter = dateFrom || dateTo;

  const getStatusStyle = (status) => {
    switch (STATUS_LABEL[status] || status) {
      case 'Completed':  return { background: '#c8f5e1', color: '#1a9e6b' };
      case 'Cancelled':  return { background: '#fdd5d5', color: '#e03131' };
      case 'Processing': return { background: '#fef6c0', color: '#c9a800' };
      case 'Pending':    return { background: '#fef6c0', color: '#c9a800' };
      default:           return { background: '#f1f5f9', color: '#64748b' };
    }
  };

  const statCards = [
    {
      label: 'Total Bookings',
      value: String(summary.total_bookings),
      bg: 'bg-[#D9E0FF]',
      valueColor: 'text-[#0131FF]',
      filter: 'All',
      icon: (
        <div className="relative w-12 h-12 rounded-xl flex items-center justify-center overflow-hidden shrink-0">
          <img src={iconTotalBookings} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <Ship size={22} color="white" className="relative z-10" />
        </div>
      ),
    },
    {
      label: 'Completed',
      value: String(summary.completed),
      bg: 'bg-[#DFFFF4]',
      valueColor: 'text-[#10B981]',
      filter: 'Completed',
      icon: <img src={iconConfirmed} alt="Completed" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: 'Pending',
      value: String(summary.pending),
      bg: 'bg-[#FFF5CA]',
      valueColor: 'text-[#FED11D]',
      filter: 'Processing',
      icon: (
        <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-[#FED11D] shrink-0">
          <Clock size={24} color="white" />
        </div>
      ),
    },
    {
      label: 'Cancelled',
      value: String(summary.cancelled),
      bg: 'bg-[#FDE4E4]',
      valueColor: 'text-[#EF4444]',
      filter: 'Cancelled',
      icon: <img src={iconCancelled} alt="Cancelled" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
  ];

return(
    <>
      <div id="sec-booking-insights" className="mb-6 scroll-mt-24">
        <h2 className="text-2xl font-bold mb-2">Booking Insights</h2>
        <p className="text-[var(--color-text-muted)] text-sm">Manage and view all Partner Booking Insights Details</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-5 mb-8 bg-white py-4 px-6 rounded-xl shadow-sm">
        <SearchSuggest value={search} onChange={setSearch} rows={bookings} fields={SEARCH_FIELDS} className="flex-1 min-w-[180px]">
          {(input) => (
            <div className="flex items-center bg-[var(--color-bg-color)] py-2.5 px-4 rounded-md w-full">
              <Search size={18} color="#94a3b8" className="shrink-0" />
              <input
                className="border-none bg-transparent outline-none ml-2 w-full min-w-0 text-sm"
                type="text"
                aria-label="Search booking insights"
                placeholder="Search by Booking ID/ Customer Name..."
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value.replace(/[^a-zA-Z0-9\-_ ]/g, ""))}
                {...input}
              />
            </div>
          )}
        </SearchSuggest>

        <div className="flex flex-wrap items-start gap-2 sm:gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 relative shrink-0">
          <label className="text-xs sm:text-sm text-[#6B7280] font-medium">Booking Date</label>
          <div
            className="flex items-center justify-between border border-[#2563EB] text-[#2563EB] py-2.5 px-2.5 sm:px-4 rounded-md w-[130px] sm:w-[180px] cursor-pointer font-medium text-sm bg-white select-none"
            onClick={() => setIsDatePickerOpen(prev => !prev)}
          >
            <div className="flex items-center gap-2 overflow-hidden">
              <Calendar size={16} className="shrink-0" />
              <span className="truncate text-xs">{hasDateFilter ? `${dateFrom||'any'} ~ ${dateTo||'any'}` : 'Pick Date'}</span>
            </div>
            <ChevronDown size={16} className="shrink-0" />
          </div>

          {/* Date picker dropdown */}
          {isDatePickerOpen && (
            <div
              className="absolute top-full left-0 mt-2 bg-white border border-[var(--color-border-color)] rounded-xl shadow-lg z-50 p-4 w-[260px] max-w-[calc(100vw-2.5rem)]"
              style={{ minWidth: 260 }}
            >
              <p className="text-xs font-semibold text-[#6B7280] mb-3 uppercase tracking-wide">Filter by Booking Date</p>

              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--color-text-dark)]">From</label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={e => setDateFrom(e.target.value)}
                    className="border border-[var(--color-border-color)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--color-primary-blue)]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--color-text-dark)]">To</label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={e => setDateTo(e.target.value)}
                    className="border border-[var(--color-border-color)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--color-primary-blue)]"
                  />
                </div>
              </div>

              <div className="flex gap-2 mt-4">
                <button
                  className="flex-1 py-2 rounded-md text-sm font-semibold bg-[var(--color-primary-blue)] text-white cursor-pointer border-none"
                  onClick={() => setIsDatePickerOpen(false)}
                >
                  Apply
                </button>
                {hasDateFilter && (
                  <button
                    className="flex-1 py-2 rounded-md text-sm font-semibold bg-[#f1f5f9] text-[var(--color-text-dark)] cursor-pointer border-none"
                    onClick={() => { setDateFrom(''); setDateTo(''); setIsDatePickerOpen(false); }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 shrink-0">
          <label className="text-xs sm:text-sm text-[var(--color-text-muted)] font-medium">Status:</label>
          <div className="relative">
            <div
              className="flex items-center justify-between border border-[#2563EB] text-[#2563EB] py-2.5 px-2.5 sm:px-4 rounded-md w-[110px] sm:w-[160px] cursor-pointer font-medium text-sm bg-white"
              onClick={() => setIsStatusFilterOpen(!isStatusFilterOpen)}
            >
              <span className="truncate">{filterStatus === 'All' ? 'Select an option' : filterStatus}</span>
              <ChevronDown size={16} className="shrink-0" />
            </div>
            {isStatusFilterOpen && (
              <div className="absolute top-full left-0 w-[160px] sm:w-full max-w-[calc(100vw-2.5rem)] bg-white rounded-md shadow-md z-10 mt-1 py-2 border border-[var(--color-border-color)]">
                {['All', 'Completed', 'Processing', 'Cancelled'].map(option => (
                  <div
                    key={option}
                    className="px-4 py-2.5 text-sm text-[var(--color-text-dark)] cursor-pointer transition-colors duration-200 hover:bg-slate-100"
                    onClick={() => { setFilterStatus(option); setIsStatusFilterOpen(false); }}
                  >
                    {option === 'All' ? 'Select an option' : option}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        </div>
      </div>

      {error && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg px-4 py-3">
          {error} — is the backend server running with the latest code?
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 mb-8">
        {statCards.map(card => (
          <div
            key={card.label}
            onClick={() => setFilterStatus(card.filter)}
            className={`p-6 rounded-xl flex flex-row items-center gap-4 overflow-hidden cursor-pointer transition-transform hover:scale-[1.02] ${card.bg} ${filterStatus === card.filter ? "ring-2 ring-offset-1 ring-[#2563EB]" : ""}`}
          >
            <div className="shrink-0">{card.icon}</div>
            <div className="flex flex-col">
              <span className="text-sm text-[#8B8B8B] font-semibold mb-1">{card.label}</span>
              <span className={`text-2xl font-bold ${card.valueColor}`}>{card.value}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Table — desktop only */}
      <div className="hidden md:block bg-white rounded-xl p-6 shadow-sm overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              {['Booking ID', 'Customer Name', 'Cruise Name', 'Travel date', 'Booking Date', 'Status'].map(h => (
                <th key={h} className="p-4 text-left text-[13px] font-semibold text-[var(--color-text-dark)] border-b border-[var(--color-border-color)] bg-[#fafafa]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="p-8 text-center text-sm text-gray-400">Loading bookings…</td></tr>
            ) : filteredBookings.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-sm text-gray-400">No bookings found</td></tr>
            ) : filteredBookings.map((booking) => {
              const isGlowing = highlightRef === booking.booking_reference;
              return (
              <tr
                key={booking.booking_reference}
                id={`insight-row-${booking.booking_reference}`}
                className="hover:bg-[#f8fafc] transition-colors"
                style={isGlowing ? { animation: "insight-row-glow 1s ease-in-out 5" } : undefined}
              >
                <td className="p-4 text-left text-sm border-b border-[#f1f5f9] text-[#1e293b]"><HighlightText text={booking.booking_reference} query={search} /></td>
                <td className="p-4 text-left text-sm border-b border-[#f1f5f9] text-[#1e293b]"><HighlightText text={booking.traveler_name || "—"} query={search} /></td>
                <td className="p-4 text-left text-sm border-b border-[#f1f5f9] text-[#1e293b]"><HighlightText text={booking.cruise_name || "—"} query={search} /></td>
                <td className="p-4 text-left text-sm border-b border-[#f1f5f9] text-[#1e293b]">{booking.departure_date || "—"}</td>
                <td className="p-4 text-left text-sm border-b border-[#f1f5f9] text-[#1e293b]">{booking.booking_date || "—"}</td>
                <td className="p-4 text-left text-sm border-b border-[#f1f5f9]">
                  <span
                    className="inline-flex items-center justify-center text-sm font-bold"
                    style={{
                      ...getStatusStyle(booking.booking_status),
                      padding: '6px 12px',
                      borderRadius: '10px',
                      width: '110px',
                    }}
                  >
                    {STATUS_LABEL[booking.booking_status] || booking.booking_status}
                  </span>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
        <style>{`
          @keyframes insight-row-glow {
            0%, 100% { background: transparent; box-shadow: none; }
            50% {
              background: linear-gradient(90deg, #E0F2FE 0%, #BAE6FD 50%, #E0F2FE 100%);
              box-shadow: 0 0 0 1px rgba(14,116,201,0.45), 0 8px 18px -4px rgba(14,116,201,0.5),
                          0 2px 6px rgba(14,116,201,0.35), inset 0 0 20px rgba(56,189,248,0.55);
            }
          }
        `}</style>
      </div>

      {/* Cards — mobile only */}
      <div className="block md:hidden space-y-3">
        {loading ? (
          <p className="text-center py-8 text-sm text-gray-400">Loading bookings…</p>
        ) : filteredBookings.length === 0 ? (
          <p className="text-center py-8 text-sm text-gray-400">No bookings found</p>
        ) : (
          filteredBookings.map((booking) => (
            <div key={booking.booking_reference} id={`insight-row-${booking.booking_reference}`}>
              <MobileInsightCard
                booking={booking}
                statusLabel={STATUS_LABEL[booking.booking_status] || booking.booking_status}
                statusStyle={getStatusStyle(booking.booking_status)}
                highlight={search}
              />
            </div>
          ))
        )}
      </div>
    </>
  );
}
