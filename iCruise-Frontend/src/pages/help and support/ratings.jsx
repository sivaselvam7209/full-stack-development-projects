import React, { useCallback, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  Ship,
  CheckCircle2,
  Star,
  ClipboardClock
} from 'lucide-react';
import ReviewDetailsModal from './ReviewDetails';

const BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
const DISTRIBUTION_KEYS = {
  5: "five_star",
  4: "four_star",
  3: "three_star",
  2: "two_star",
  1: "one_star",
};

export default function RatingsAndReviews({ scope = "admin" }) {
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedCruise, setSelectedCruise] = useState('Choose Cruise');
  const [selectedRating, setSelectedRating] = useState('Choose Rating');
  const [showAll, setShowAll] = useState(false);
  const [openModal, setOpenModal] = useState(false);
  const [selectedReview, setSelectedReview] = useState(null);

  // Admin: a selected date means "all reviews up to the end of that local day";
  // sent as the exact UTC instant the next local day starts
  const adminUntil = scope === "admin" && selectedDate
    ? (() => { const [y, m, d] = selectedDate.split("-").map(Number); return new Date(y, m - 1, d + 1).toISOString(); })()
    : "";

  const fetchRatings = useCallback(async () => {
    setError("");
    try {
      const query = adminUntil ? `?until=${encodeURIComponent(adminUntil)}` : "";
      const response = await fetch(`${BASE}/ratings/${scope}${query}`, { credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Unable to load ratings");
      setDashboardData(data);
    } catch (error) {
      console.error("Error fetching admin ratings:", error);
      setError(error.message || "Unable to load ratings");
    } finally {
      setLoading(false);
    }
  }, [scope, adminUntil]);

  React.useEffect(() => {
    fetchRatings();
  }, [fetchRatings]);

  // Admin: reload the moment a traveler submits a review (live push)
  const fetchRatingsRef = React.useRef(fetchRatings);
  fetchRatingsRef.current = fetchRatings;
  React.useEffect(() => {
    if (scope !== "admin") return undefined;
    let cancelled = false;
    let retryTimer = null;
    let socket = null;
    const connect = () => {
      if (cancelled) return;
      socket = new WebSocket(BASE.replace(/^http/, "ws") + "/notification/events/ws");
      socket.onopen = () => { if (cancelled) socket.close(); };
      socket.onmessage = (evt) => {
        try {
          if (JSON.parse(evt.data)?.type === "rating_created") fetchRatingsRef.current();
        } catch { /* ignore non-JSON */ }
      };
      socket.onclose = () => { if (!cancelled) retryTimer = setTimeout(connect, 3000); };
      socket.onerror = () => socket.close();
    };
    connect();
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      if (socket && socket.readyState === WebSocket.OPEN) socket.close();
    };
  }, [scope]);

  // Filter reviews
  const filteredReviews = (dashboardData?.recent_reviews || []).filter((item) => {
    const matchCruise =
      selectedCruise === "Choose Cruise" ||
      (item.cruise_name && item.cruise_name.toLowerCase().includes(selectedCruise.toLowerCase()));
    const matchRating =
      selectedRating === "Choose Rating" ||
      item.overall_rating.toString() === selectedRating.charAt(0);
    // Admin: the server already returns only reviews up to the selected date
    const matchDate = !selectedDate || scope === "admin" || new Date(item.created_at).toISOString().slice(0, 10) === selectedDate;
    return matchCruise && matchRating && matchDate;
  });
  const cruiseOptions = [...new Set((dashboardData?.recent_reviews || []).map((item) => item.cruise_name).filter(Boolean))].sort();
  const visibleReviews = showAll ? filteredReviews : filteredReviews.slice(0, 5);
  // Admin Ratings & Reviews only: no dates after today (local system date)
  const adminMaxDate = scope === "admin"
    ? (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })()
    : undefined;
  return (
    <div dir="ltr" lang="en" className="min-h-screen bg-[#F8FAFC] p-6 text-left font-sans text-slate-800 lg:p-10">
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Header Title */}
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Ratings & Reviews
        </h1>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center gap-6 text-sm text-slate-500">
          {/* Date Picker Button */}
          <div className="flex items-center gap-2">
            <span>Date Range:</span>
            <label className="flex items-center gap-2.5 px-4 py-2 border border-blue-500 rounded-lg text-blue-600 bg-white font-medium hover:bg-blue-50 transition cursor-pointer">
              <Calendar className="w-4 h-4" />
              <input
                type="date"
                value={selectedDate}
                max={adminMaxDate}
                onChange={(event) => {
                  const value = event.target.value;
                  // Admin: ignore a future date typed in by hand
                  if (adminMaxDate && value && value > adminMaxDate) return;
                  setSelectedDate(value);
                }}
                className="bg-transparent outline-none text-blue-600"
                aria-label="Filter reviews by submission date"
              />
            </label>
          </div>

          {/* Cruise Filter */}
          <div className="flex items-center gap-2">
            <span>Cruise:</span>
            <div className="relative">
              <select
                value={selectedCruise}
                onChange={(e) => setSelectedCruise(e.target.value)}
                className="appearance-none border border-blue-500 rounded-lg px-4 py-2 pr-9 bg-white text-blue-600 font-medium cursor-pointer hover:bg-blue-50 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option>Choose Cruise</option>
                {cruiseOptions.map((name) => <option key={name}>{name}</option>)}
              </select>
              <ChevronDown className="w-4 h-4 text-blue-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Rating Filter */}
          <div className="flex items-center gap-2">
            <span>Rating:</span>
            <div className="relative">
              <select
                value={selectedRating}
                onChange={(e) => setSelectedRating(e.target.value)}
                className="appearance-none border border-blue-500 rounded-lg px-4 py-2 pr-9 bg-white text-blue-600 font-medium cursor-pointer hover:bg-blue-50 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option>Choose Rating</option>
                <option>5 Stars</option>
                <option>4 Stars</option>
                <option>3 Stars</option>
                <option>2 Stars</option>
                <option>1 Star</option>
              </select>
              <ChevronDown className="w-4 h-4 text-blue-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Top Metric Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Total Reviews */}
          <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm">
              <Ship className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-slate-500 font-medium">Total Reviews</div>
              <div className="text-3xl font-bold text-blue-600">{dashboardData?.summary?.total_reviews || 0}</div>
            </div>
          </div>

          {/* Card 2: Average Rating */}
          <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-500 flex items-center justify-center text-white shadow-sm">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-slate-500 font-medium">Average Rating</div>
              <div className="text-3xl font-bold text-emerald-600">{dashboardData?.summary?.average_rating?.toFixed(1) || "0.0"}/5</div>
            </div>
          </div>

          {/* Card 3: 5 Star Ratings */}
          <div className="bg-amber-50/70 border border-amber-100 rounded-xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-400 flex items-center justify-center text-white shadow-sm">
              <ClipboardClock className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-slate-500 font-medium">5 Star Ratings</div>
              <div className="text-3xl font-bold text-amber-500">{dashboardData?.summary?.five_star_reviews || 0}</div>
            </div>
          </div>
        </div>


        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800 mb-6">
            Rating Distribution
          </h2>

          <div className="relative pl-6">

            <span className="absolute -left-3 top-1/2 -translate-y-1/2 -rotate-90 text-xs text-slate-400 font-medium">
              Ratings
            </span>


            <div className="space-y-3.5 max-w-xl">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = dashboardData?.distribution?.[DISTRIBUTION_KEYS[star]] || 0;
                const total = dashboardData?.summary?.total_reviews || 1;
                const percentage = Math.round((count / total) * 100);

                return (
                  <div key={star} className="flex items-center gap-4 text-xs">
                    <div className="flex items-center gap-1 w-6 text-slate-700 font-semibold justify-end">
                      <span>{star}</span>
                      <Star className="w-3.5 h-3.5 fill-slate-800 text-slate-800" />
                    </div>
                    <div className="flex-1 bg-slate-100 h-5 rounded-md overflow-hidden relative">
                      <div
                        className="bg-blue-600 h-full rounded-md transition-all duration-500"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <span className="w-8 text-right font-medium text-slate-400 text-xs">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>


        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">
              Recent Reviews
            </h2>
            <button onClick={() => setShowAll((value) => !value)} className="text-xs font-semibold text-blue-600 hover:underline">
              {showAll ? "Show Recent" : "View All"}
            </button>
          </div>


          <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden relative">

            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1 h-12 bg-blue-600 rounded-l" />

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-100 text-slate-700 font-semibold">
                    <th className="py-3 px-6">Traveler</th>
                    <th className="py-3 px-6">Cruise</th>
                    <th className="py-3 px-6">Rating</th>
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-6">Review</th>
                    <th className="py-3 px-6">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600">
                  {visibleReviews.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50 transition">
                      <td className="py-3.5 px-6 font-medium text-slate-800">
                        {item.traveler_name}
                      </td>
                      <td className="py-3.5 px-6">{item.cruise_name}</td>
                      <td className="py-3.5 px-6">
                        <span className="flex items-center gap-1 font-semibold text-slate-800">
                          {item.overall_rating}
                          <Star className="w-3.5 h-3.5 fill-slate-800 text-slate-800 inline" />
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-slate-500">
                        {new Date(item.created_at).toLocaleDateString("en-GB", { day: 'numeric', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="py-3.5 px-6 font-medium text-slate-700 truncate max-w-[200px]" title={item.likes_feedback}>
                        {item.likes_feedback}
                      </td>
                      <td className="py-3.5 px-6">
                       <button
                          onClick={() => {
                            setSelectedReview(item);
                            setOpenModal(true);
                          }}
                          className="underline text-slate-500 hover:text-blue-600 transition"
                        >
                          View Review
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!loading && !error && visibleReviews.length === 0 && (
                    <tr><td colSpan={6} className="py-10 px-6 text-center text-slate-400">No reviews match the selected filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

      </div>
      <ReviewDetailsModal
        open={openModal}
        setOpen={setOpenModal}
        data={selectedReview}
      />
      {loading && <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center"><div className="bg-white shadow-lg rounded-xl px-5 py-3 text-sm text-slate-600">Loading ratings…</div></div>}
      {error && <div role="alert" className="max-w-6xl mx-auto mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
    </div>
  );
}
