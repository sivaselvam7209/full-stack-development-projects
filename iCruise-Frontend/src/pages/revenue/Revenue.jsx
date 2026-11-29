import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import RevenueByChart from "./RevenueByChart";
import DateFilter from "./DateFilter";
import { ChevronDown, CircleDollarSign, Ship, CalendarDays } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";
import CommissionTable from "../bookings/CommissionManagement";
import RevenueCommissionManagement from "./RevenueCommissionManagement";

import totalbooking from "../../assets/totalbooking.png";
import revenueIcon  from "../../assets/totalrevenue.png";
import earnedIcon   from "../../assets/earned.png";

/* Colored rounded-square icon box — matches the PNG asset style */
const Ico = ({ bg, children }) => (
  <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: bg }}>
    {children}
  </div>
);

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const getWeekNumber = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay() || 7;
  const thursday = new Date(d);
  thursday.setDate(d.getDate() + 4 - day);
  const yearStart = new Date(thursday.getFullYear(), 0, 1);
  return Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7);
};

const fmtNum = (v) => {
  const n = Number(v) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return String(n);
};

const fmtCurrency = (v) => {
  const n = Number(v) || 0;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
};

/* ── Stat Card ── */
function StatCard({ label, value, bg, valueColor, icon }) {
  return (
    <div className="flex items-center gap-3 p-4 rounded-2xl" style={{ backgroundColor: bg }}>
      <div className="shrink-0">{icon}</div>
      <div className="flex flex-col min-w-0">
        <span className="text-xs text-[#8B8B8B] font-medium break-words">{label}</span>
        <span className="text-xl font-bold break-words" style={{ color: valueColor }}>{value}</span>
      </div>
    </div>
  );
}

export default function Revenue() {
  const navigate = useNavigate();
  const location = useLocation();
  const commissionRef = useRef(null);
  const highlightCruise = location.state?.highlightCruise || "";

  useEffect(() => {
    if (sessionStorage.getItem("icruise_role") === "partner") {
      navigate("/partner/revenue-commission", { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll to a section when arriving from the Topbar table search (state.scrollTo)
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 500);
    return () => clearTimeout(t);
  }, [location.state]);

  // Scroll to commission table when redirected from cruise approval
  useEffect(() => {
    if (highlightCruise && commissionRef.current) {
      setTimeout(() => {
        commissionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 400);
    }
  }, [highlightCruise]);

  const [showSmartTrip, setShowSmartTrip] = useState(false);
  const [openSidebar, setOpenSidebar] = useState(false);
  const [timeFilter, setTimeFilter]     = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [cruiseFilter, setCruiseFilter] = useState("");
  const [cruiseList, setCruiseList]     = useState([]);
  const [byPartner, setByPartner]       = useState(false);   // "By Partner" view mode
  const [partnerFilter, setPartnerFilter] = useState("");     // selected Partner.id
  const [partnerList, setPartnerList]   = useState([]);       // [{id, partner_name, ...}]

  const [overview, setOverview]               = useState({ total_bookings: 0, total_revenue: 0, commission_earned: 0 });
  const [monthlyTrend, setMonthlyTrend]       = useState([]);
  const [cruiseBreakdown, setCruiseBreakdown] = useState([]);
  const [cabinBreakdown, setCabinBreakdown]   = useState([]);
  const [travelBreakdown, setTravelBreakdown] = useState([]);
  const [platformStats, setPlatformStats]     = useState(null);
  const [chartsLoading, setChartsLoading]     = useState(true);
  const [commissionData, setCommissionData] = useState([]);

  /* ── Fetch cruise list + platform stats on mount ── */
  useEffect(() => {
    fetch(`${BASE}/revenue/cruise-list`, { credentials: "include" })
      .then((r) => r.ok ? r.json() : []).then(setCruiseList).catch(() => {});
    fetch(`${BASE}/admin/partners`, { credentials: "include" })
      .then((r) => r.ok ? r.json() : []).then((d) => setPartnerList(Array.isArray(d) ? d : [])).catch(() => {});
    fetch(`${BASE}/revenue/platform-stats`, { credentials: "include" })
      .then((r) => r.ok ? r.json() : null).then((d) => d && setPlatformStats(d)).catch(() => {});
  }, []);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    if (!timeFilter) {
      params.append("filter_type", "all");
    } else if (timeFilter === "This Month") {
      params.append("filter_type", "monthly");
    } else {
      params.append("filter_type", timeFilter.toLowerCase());
      const refDate = selectedDate ? new Date(selectedDate) : new Date();
      if (timeFilter === "Daily")        params.append("date", selectedDate || refDate.toISOString().split("T")[0]);
      else if (timeFilter === "Weekly") { params.append("week", getWeekNumber(refDate)); params.append("year_for_week", refDate.getFullYear()); }
      else if (timeFilter === "Monthly") { params.append("month", refDate.getMonth() + 1); params.append("year", refDate.getFullYear()); }
      else if (timeFilter === "Yearly")   params.append("year_only", refDate.getFullYear());
    }
    if (byPartner) {
      if (partnerFilter) params.append("partner_id", partnerFilter);
    } else if (cruiseFilter) {
      params.append("cruise_name", cruiseFilter);
    }
    return params;
  }, [timeFilter, selectedDate, cruiseFilter, byPartner, partnerFilter]);

  const fetchData = useCallback(async () => {
    setChartsLoading(true);
    const params = buildParams();
    try {
      const [overviewRes, cruiseRes, cabinRes, travelRes, trendRes, commissionRes] = await Promise.all([
        fetch(`${BASE}/revenue/overview?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/cruise-breakdown?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/cabin-type-breakdown?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/travel-type-breakdown?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/monthly-trend?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/commission-by-partner?${params}`, { credentials: "include" }),
      ]);
      if (overviewRes.ok) setOverview(await overviewRes.json());
      if (cruiseRes.ok)  setCruiseBreakdown(await cruiseRes.json());
      if (cabinRes.ok)   setCabinBreakdown(await cabinRes.json());
      if (travelRes.ok)  setTravelBreakdown(await travelRes.json());
      if (commissionRes.ok) setCommissionData(await commissionRes.json());
      if (trendRes.ok) {
        const data = await trendRes.json();
        setMonthlyTrend(Array.isArray(data) ? data.map((p) => ({ name: p.month_name, revenue: p.revenue, bookings: p.bookings })) : []);
      }
    } catch { /* keep previous values */ }
    finally { setChartsLoading(false); }
  }, [buildParams]);

  useEffect(() => { fetchData(); }, [fetchData]);

  /* ── Live update specifically for the commission pie chart ── */
  useEffect(() => {
    const fetchCommissionOnly = async () => {
      const params = buildParams();
      try {
        const res = await fetch(`${BASE}/revenue/commission-by-partner?${params}`, { credentials: "include" });
        if (res.ok) {
          setCommissionData(await res.json());
        }
      } catch {
        /* ignore polling errors */
      }
    };

    // Poll every 5 seconds
    const interval = setInterval(fetchCommissionOnly, 5000);
    return () => clearInterval(interval);
  }, [buildParams]);

  /* ── Derived KPI values ── */
  const sortedByBookings = useMemo(() => [...cruiseBreakdown].sort((a, b) => b.bookings - a.bookings), [cruiseBreakdown]);
  const avgBookings      = sortedByBookings.reduce((s, c) => s + c.bookings, 0) / (sortedByBookings.length || 1);
  const highDemandCount  = sortedByBookings.filter((c) => c.bookings >= avgBookings).length;
  const lowDemandCount   = sortedByBookings.filter((c) => c.bookings <  avgBookings).length;
  const popularMonth     = monthlyTrend.reduce((max, m) => m.bookings > (max?.bookings || 0) ? m : max, null)?.name || "—";

  /* ── Stat cards ── */
  const row1 = [
    {
      label: "Total Bookings",
      value: fmtNum(overview.total_bookings),
      bg: "#FEF9C3", valueColor: "#D97706",
      icon: <img src={totalbooking} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Total Revenue",
      value: fmtCurrency(overview?.total_revenue ?? 0),
      bg: "#D1FAE5", valueColor: "#059669",
      icon: <img src={revenueIcon} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Highly Demand Cruises",
      value: String(highDemandCount),
      bg: "#FEE2E2", valueColor: "#DC2626",
      icon: <img src={earnedIcon} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Low Demand Cruises",
      value: String(lowDemandCount),
      bg: "#DBEAFE", valueColor: "#2563EB",
      icon: <Ico bg="#2563EB"><CircleDollarSign size={22} color="white" /></Ico>,
    },
    {
      label: "Popular Month",
      value: popularMonth,
      bg: "#EDE9FE", valueColor: "#7C3AED",
      icon: <Ico bg="#7C3AED"><CircleDollarSign size={22} color="white" /></Ico>,
    },
  ];

  const row2 = [
    {
      label: "Total Visitors",
      value: fmtNum(platformStats?.total_visitors ?? 0),
      bg: "#FEF9C3", valueColor: "#D97706",
      icon: <img src={totalbooking} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Planner Stats",
      value: fmtNum(platformStats?.planner_sessions ?? 0),
      bg: "#D1FAE5", valueColor: "#059669",
      icon: <img src={revenueIcon} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Itinerary Generations",
      value: fmtNum(platformStats?.itinerary_generations ?? 0),
      bg: "#FEE2E2", valueColor: "#DC2626",
      icon: <img src={earnedIcon} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Booking Initiations",
      value: fmtNum(platformStats?.booking_initiations ?? 0),
      bg: "#DBEAFE", valueColor: "#2563EB",
      icon: <Ico bg="#2563EB"><CircleDollarSign size={22} color="white" /></Ico>,
    },
    {
      label: "Completed Bookings",
      value: fmtNum(platformStats?.completed_bookings ?? 0),
      bg: "#EDE9FE", valueColor: "#7C3AED",
      icon: <Ico bg="#7C3AED"><CircleDollarSign size={22} color="white" /></Ico>,
    },
  ];

  return (
    <div className="flex h-dvh md:h-screen bg-[#F3F4F8]">
      <div className="hidden lg:block w-64 bg-white">
        <Sidebar setShowSmartTrip={setShowSmartTrip} />
      </div>
      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50 w-64 bg-white">
            <Sidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col overflow-y-auto min-w-0">
        <Topbar setOpenSidebar={setOpenSidebar} setShowSmartTrip={setShowSmartTrip} />
        <div className="p-6">
          {showSmartTrip ? (
            <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
          ) : (
            <>
              <h1 className="text-2xl font-semibold text-[#111827]">Revenue & Commission</h1>
              <p className="text-[#8B8B8B] text-sm mb-5">Manage and view all Your Revenue & Commission Details</p>

              {/* ── Filter bar ── */}
              <div className="flex flex-wrap items-center gap-3 mb-6">
                {/* Time filter */}
                <div className="relative">
                  <select
                    value={timeFilter}
                    onChange={(e) => setTimeFilter(e.target.value)}
                    className="appearance-none bg-white border border-[#E5E7EB] text-[#374151] text-sm font-medium px-4 py-2.5 pr-9 rounded-lg cursor-pointer shadow-sm"
                  >
                    <option value="">All Time</option>
                    <option value="This Month">This Month</option>
                    <option>Daily</option>
                    <option>Weekly</option>
                    <option>Monthly</option>
                    <option>Yearly</option>
                  </select>
                  <ChevronDown className="absolute right-2.5 top-3 h-4 w-4 text-[#374151] pointer-events-none" />
                </div>

                {/* Cruise / By-Partner filter */}
                <div className="relative">
                  <select
                    value={byPartner ? "__partner__" : cruiseFilter}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "__partner__") {
                        setByPartner(true);
                        setCruiseFilter("");
                      } else {
                        setByPartner(false);
                        setPartnerFilter("");
                        setCruiseFilter(v);
                      }
                    }}
                    className="appearance-none bg-white border border-[#E5E7EB] text-[#374151] text-sm font-medium px-4 py-2.5 pr-9 rounded-lg cursor-pointer shadow-sm"
                  >
                    <option value="">All Cruises</option>
                    <option value="__partner__">By Partner</option>
                    {cruiseList.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-3 h-4 w-4 text-[#374151] pointer-events-none" />
                </div>

                {/* Second dropdown — partner names (only in By Partner mode) */}
                {byPartner && (
                  <div className="relative">
                    <select
                      value={partnerFilter}
                      onChange={(e) => setPartnerFilter(e.target.value)}
                      className="appearance-none bg-white border border-[#E5E7EB] text-[#374151] text-sm font-medium px-4 py-2.5 pr-9 rounded-lg cursor-pointer shadow-sm"
                    >
                      <option value="">Select partner…</option>
                      {partnerList.map((p) => (
                        <option key={p.id} value={p.id}>{p.partner_name}{p.company_name ? ` (${p.company_name})` : ""}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-3 h-4 w-4 text-[#374151] pointer-events-none" />
                  </div>
                )}

                {["Daily", "Weekly", "Monthly", "Yearly"].includes(timeFilter) && (
                  <DateFilter onDateChange={setSelectedDate} initialDate={selectedDate} />
                )}
              </div>

              {/* ── Row 1: 5 stat cards ── */}
              <div className="bg-white rounded-2xl shadow-sm p-4 mb-4">
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
                  {row1.map((c) => <StatCard key={c.label} {...c} />)}
                </div>
              </div>

              {/* ── Row 2: 5 stat cards ── */}
              <div className="bg-white rounded-2xl shadow-sm p-4 mb-6">
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
                  {row2.map((c) => <StatCard key={c.label} {...c} />)}
                </div>
              </div>

              {/* ── 7 Charts ── */}
              <RevenueByChart
                cruiseData={cruiseBreakdown}
                cabinData={cabinBreakdown}
                travelData={travelBreakdown}
                monthlyData={monthlyTrend}
                commissionData={commissionData}
                loading={chartsLoading}
              />

              {/* ── Commission table ── */}
              <div id="commission" className="mt-6 scroll-mt-24" ref={commissionRef}>
                {highlightCruise && (
                  <div className="mb-3 flex items-center gap-2 bg-blue-50 border border-blue-200 text-blue-700 text-sm px-4 py-2.5 rounded-xl">
                    <span className="font-semibold">Cruise approved!</span>
                    <span>Set the commission rate for <strong>{highlightCruise}</strong> below.</span>
                  </div>
                )}
                <CommissionTable highlightCruise={highlightCruise} />
              </div>

              {/* ── Revenue & Commission Management (per-booking payouts) ── */}
              <div id="revenue-commission-management" className="mt-6 scroll-mt-24">
                <RevenueCommissionManagement />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
