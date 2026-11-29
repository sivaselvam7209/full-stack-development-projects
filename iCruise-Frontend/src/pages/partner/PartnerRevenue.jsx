import { useState, useEffect, useCallback, useMemo, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import DateFilter from "../revenue/DateFilter";
import { ChevronDown, Ship, CircleDollarSign, CalendarDays } from "lucide-react";
import PartnerSidebar from "@/components/partner/Sidebar";
import Topbar from "@/components/Topbar";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ComposedChart, Area, Line,
  PieChart, Pie, Cell,
} from "recharts";

import totalbooking from "../../assets/totalbooking.png";
import revenueIcon from "../../assets/totalrevenue.png";
import earnedIcon  from "../../assets/earned.png";

/* Colored rounded-square icon box — matches the PNG asset style */
const Ico = ({ bg, children }) => (
  <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: bg }}>
    {children}
  </div>
);

const BASE = import.meta.env.VITE_API_BASE_URL || "";

function SafeContainer({ height, width = "100%", children }) {
  const divRef = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = divRef.current;
    if (!el) return;
    const measured = el.getBoundingClientRect().width;
    if (measured > 0) setW(Math.floor(measured));
    const ro = new ResizeObserver(([entry]) => {
      const cw = Math.floor(entry.contentRect.width);
      if (cw > 0) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={divRef} style={{ width, height }}>
      {w > 0 && <ResponsiveContainer width={w} height={height}>{children}</ResponsiveContainer>}
    </div>
  );
}

const getWeekNumber = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay() || 7;
  const thursday = new Date(d);
  thursday.setDate(d.getDate() + 4 - day);
  const yearStart = new Date(thursday.getFullYear(), 0, 1);
  return Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7);
};

const fmt = (amount) => {
  const n = Number(amount) || 0;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
};

const PIE_COLORS = ["#2563EB","#10B981","#F59E0B","#EF4444","#A855F7","#F54900","#06B6D4","#84CC16","#EC4899","#6366F1"];

export default function PartnerRevenue() {
  const location = useLocation();
  const [showSmartTrip, setShowSmartTrip] = useState(false);
  const [openSidebar, setOpenSidebar] = useState(false);
  const [timeFilter, setTimeFilter] = useState("");
  const [selectedDate, setSelectedDate] = useState("");

  // Scroll to a chart/table when arriving from the Topbar table search
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 450);
    return () => clearTimeout(t);
  }, [location.state]);

  const [overview, setOverview] = useState({ total_bookings: 0, total_revenue: 0, commission_earned: 0 });
  const [periodSummary, setPeriodSummary] = useState(null);
  const [monthlyTrend, setMonthlyTrend] = useState([]);   // last six months — the growth chart
  const [periodMonths, setPeriodMonths] = useState([]);   // the months in the selected period
  const [cruiseBreakdown, setCruiseBreakdown] = useState([]);
  const [chartsLoading, setChartsLoading] = useState(true);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    if (!timeFilter) { params.append("filter_type", "all"); return params; }
    if (timeFilter === "This Month") { params.append("filter_type", "monthly"); return params; }
    params.append("filter_type", timeFilter.toLowerCase());
    const refDate = selectedDate ? new Date(selectedDate) : new Date();
    if (timeFilter === "Daily") {
      params.append("date", selectedDate || refDate.toISOString().split("T")[0]);
    } else if (timeFilter === "Weekly") {
      params.append("week", getWeekNumber(refDate));
      params.append("year_for_week", refDate.getFullYear());
    } else if (timeFilter === "Monthly") {
      params.append("month", refDate.getMonth() + 1);
      params.append("year", refDate.getFullYear());
    } else if (timeFilter === "Yearly") {
      params.append("year_only", refDate.getFullYear());
    }
    return params;
  }, [timeFilter, selectedDate]);

  const fetchData = useCallback(async () => {
    setChartsLoading(true);
    const params = buildParams();
    try {
      const [overviewRes, cruiseRes, periodRes, monthsRes] = await Promise.all([
        fetch(`${BASE}/revenue/overview?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/cruise-breakdown?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/period-summary?${params}`, { credentials: "include" }),
        fetch(`${BASE}/revenue/monthly-trend?${params}`, { credentials: "include" }),
      ]);
      if (overviewRes.ok) setOverview(await overviewRes.json());
      if (cruiseRes.ok) setCruiseBreakdown(await cruiseRes.json());
      if (periodRes.ok) setPeriodSummary(await periodRes.json());
      if (monthsRes.ok) {
        const data = await monthsRes.json();
        setPeriodMonths(Array.isArray(data) ? data.map((p) => ({ name: p.month_name, revenue: p.revenue, bookings: p.bookings })) : []);
      }
    } catch { /* keep previous values */ }
    finally { setChartsLoading(false); }
  }, [buildParams]);

  useEffect(() => {
    fetch(`${BASE}/revenue/monthly-trend`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => Array.isArray(d) && setMonthlyTrend(d.map((p) => ({ name: p.month_name, revenue: p.revenue, bookings: p.bookings }))))
      .catch(() => {});
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  /* ── Derived values for stat cards ── */
  const sortedByBookings = useMemo(() => [...cruiseBreakdown].sort((a, b) => b.bookings - a.bookings), [cruiseBreakdown]);
  const avgBookings = sortedByBookings.reduce((s, c) => s + c.bookings, 0) / (sortedByBookings.length || 1);
  const highDemandCount = sortedByBookings.filter((c) => c.bookings >= avgBookings).length;
  const lowDemandCount  = sortedByBookings.filter((c) => c.bookings < avgBookings).length;
  // …in the selected period
  const popularMonth    = periodMonths.reduce((max, m) => m.bookings > (max?.bookings || 0) ? m : max, null)?.name || "—";

  /* ── Period label shown next to the date picker ── */
  const periodLabel = useMemo(() => {
    if (!timeFilter || timeFilter === "This Month") {
      if (timeFilter === "This Month") {
        const now = new Date();
        return now.toLocaleString("en-US", { month: "long", year: "numeric" });
      }
      return "";
    }
    if (!selectedDate) return "";
    const d = new Date(selectedDate);
    if (timeFilter === "Daily")
      return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    if (timeFilter === "Weekly") {
      const wn = getWeekNumber(d);
      const wStart = new Date(d);
      wStart.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const wEnd = new Date(wStart);
      wEnd.setDate(wStart.getDate() + 6);
      return `Week ${wn} · ${wStart.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${wEnd.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
    }
    if (timeFilter === "Monthly")
      return d.toLocaleString("en-US", { month: "long", year: "numeric" });
    if (timeFilter === "Yearly")
      return String(d.getFullYear());
    return "";
  }, [timeFilter, selectedDate]);

  const revenueCardLabel = !timeFilter ? "Total Revenue"
    : timeFilter === "This Month" ? "Month Revenue"
    : timeFilter === "Daily"   ? "Day Revenue"
    : timeFilter === "Weekly"  ? "Week Revenue"
    : timeFilter === "Monthly" ? "Month Revenue"
    : "Year Revenue";

  /* ── Revenue & Growth chart data ── */
  const growthChartData = useMemo(() =>
    monthlyTrend.map((item, i) => {
      const prev = i > 0 ? monthlyTrend[i - 1].revenue : null;
      const growth = prev && prev > 0 ? parseFloat(((item.revenue - prev) / prev * 100).toFixed(1)) : 0;
      return { name: item.name.slice(0, 3), revenue: item.revenue, growth };
    }), [monthlyTrend]);

  /* ── Occupancy % by Month — the months in the selected period ── */
  const totalBookingsSum = periodMonths.reduce((s, m) => s + m.bookings, 0) || 1;
  const occupancyData = useMemo(() =>
    periodMonths
      // Only months that actually had bookings — a 0% slice has no arc, so it
      // has nowhere to put its label but on top of every other 0% label.
      .filter((m) => m.bookings > 0)
      .map((m) => ({
        name: m.name.slice(0, 3),
        value: parseFloat(((m.bookings / totalBookingsSum) * 100).toFixed(1)),
      })), [periodMonths, totalBookingsSum]);

  /* ── Revenue By Demand Level ── */
  const demandLevelData = useMemo(() => {
    const len = sortedByBookings.length;
    if (!len) return [];
    const third = Math.ceil(len / 3);
    const sumRev = (arr) => arr.reduce((s, r) => s + r.revenue, 0);
    return [
      { level: "High",   revenue: sumRev(sortedByBookings.slice(0, third)) },
      { level: "Medium", revenue: sumRev(sortedByBookings.slice(third, 2 * third)) },
      { level: "Low",    revenue: sumRev(sortedByBookings.slice(2 * third)) },
    ];
  }, [sortedByBookings]);

  /* ── Top 6 / Bottom 6 for demand bars ── */
  const highDemandBars = sortedByBookings.slice(0, 6).map((r) => ({ name: r.category, value: r.bookings }));
  const lowDemandBars  = [...sortedByBookings].reverse().slice(0, 6).map((r) => ({ name: r.category, value: r.bookings }));

  const statCards = [
    {
      label: "Total Bookings",
      value: overview.total_bookings >= 1000 ? `${(overview.total_bookings / 1000).toFixed(1)}k` : String(overview.total_bookings),
      bg: "#FEF9C3", valueColor: "#D97706",
      icon: <img src={totalbooking} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "High Demand Cruises",
      value: String(highDemandCount),
      bg: "#FEE2E2", valueColor: "#DC2626",
      icon: <Ico bg="#EF4444"><Ship size={22} color="white" /></Ico>,
    },
    {
      label: "Low Demand Cruises",
      value: String(lowDemandCount),
      bg: "#DBEAFE", valueColor: "#2563EB",
      icon: <Ico bg="#2563EB"><Ship size={22} color="white" /></Ico>,
    },
    {
      label: "Popular Month",
      value: popularMonth,
      bg: "#EDE9FE", valueColor: "#7C3AED",
      icon: <Ico bg="#7C3AED"><CalendarDays size={22} color="white" /></Ico>,
    },
    {
      label: revenueCardLabel,
      value: fmt(overview.total_revenue),
      bg: "#D1FAE5", valueColor: "#059669",
      icon: <img src={revenueIcon} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Monthly Revenue",
      value: fmt(periodSummary?.monthly_revenue ?? 0),
      bg: "#FEF9C3", valueColor: "#D97706",
      icon: <Ico bg="#D97706"><CircleDollarSign size={22} color="white" /></Ico>,
    },
    {
      label: "Weekly Sales",
      value: fmt(periodSummary?.weekly_revenue ?? 0),
      bg: "#FFE4E6", valueColor: "#E11D48",
      icon: <img src={earnedIcon} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />,
    },
    {
      label: "Daily Sales",
      value: fmt(periodSummary?.daily_revenue ?? 0),
      bg: "#EDE9FE", valueColor: "#7C3AED",
      icon: <Ico bg="#7C3AED"><CircleDollarSign size={22} color="white" /></Ico>,
    },
  ];

  return (
    <div className="flex h-dvh md:h-screen bg-gray-100">
      <div className="hidden lg:block w-64 bg-white">
        <PartnerSidebar setShowSmartTrip={setShowSmartTrip} />
      </div>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50 w-64 bg-white">
            <PartnerSidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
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
              <h1 className="text-2xl font-semibold mb-1">Revenue & Commission</h1>
              <p className="text-[#8B8B8B] text-sm mb-1">Manage and view all Your Revenue & Commission Details</p>
              <p className="text-[#8B8B8B] text-xs mb-6">
                Revenue counts payouts iCruise has sent to your bank — after each sailing returns, on the weekly payout.
                Bookings still awaiting payout are under Bookings → Earnings &amp; Payouts.
              </p>

              {/* ── Filter bar ── */}
              <div className="mb-6">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <select
                      value={timeFilter}
                      onChange={(e) => { setTimeFilter(e.target.value); setSelectedDate(""); }}
                      className="appearance-none bg-white border border-[#E5E7EB] text-[#374151] text-sm font-medium px-4 py-2 pr-8 rounded-lg shadow-sm cursor-pointer"
                    >
                      <option value="">All Time</option>
                      <option value="This Month">This Month</option>
                      <option>Daily</option>
                      <option>Weekly</option>
                      <option>Monthly</option>
                      <option>Yearly</option>
                    </select>
                    <ChevronDown className="absolute right-2.5 top-2.5 h-4 w-4 text-[#374151] pointer-events-none" />
                  </div>
                  {["Daily", "Weekly", "Monthly", "Yearly"].includes(timeFilter) && (
                    <DateFilter onDateChange={setSelectedDate} initialDate={selectedDate} />
                  )}
                  {periodLabel && (
                    <span className="text-xs font-medium text-blue-700 bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-100">
                      {periodLabel}
                    </span>
                  )}
                </div>
                {timeFilter && !["", "This Month"].includes(timeFilter) && (
                  <p className="text-xs text-gray-400 mt-1.5 ml-1">
                    {timeFilter === "Daily"   && "Pick a specific date to view that day's stats"}
                    {timeFilter === "Weekly"  && "Pick any date — stats show for that full week"}
                    {timeFilter === "Monthly" && "Pick any date — stats show for that entire month"}
                    {timeFilter === "Yearly"  && "Pick any date — stats show for that full year"}
                  </p>
                )}
              </div>

              {/* ── Row 1: 4 stat cards ── */}
              <div className="bg-white rounded-2xl shadow-sm p-4 mb-4">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                  {statCards.slice(0, 4).map((card) => (
                    <div key={card.label} className="p-4 rounded-2xl flex flex-row items-center gap-3" style={{ backgroundColor: card.bg }}>
                      <div className="shrink-0">{card.icon}</div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs text-[#8B8B8B] font-medium break-words">{card.label}</span>
                        <span className="text-xl font-bold break-words" style={{ color: card.valueColor }}>{card.value}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* ── Row 2: 4 stat cards ── */}
              <div className="bg-white rounded-2xl shadow-sm p-4 mb-6">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                  {statCards.slice(4).map((card) => (
                    <div key={card.label} className="p-4 rounded-2xl flex flex-row items-center gap-3" style={{ backgroundColor: card.bg }}>
                      <div className="shrink-0">{card.icon}</div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs text-[#8B8B8B] font-medium break-words">{card.label}</span>
                        <span className="text-xl font-bold break-words" style={{ color: card.valueColor }}>{card.value}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* ── High + Low Demand Cruises side by side ── */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6" style={{ minWidth: 0 }}>
                <DemandBar title="High Demand Cruises" data={highDemandBars} color="#2563EB" loading={chartsLoading} />
                <DemandBar title="Low Demand Cruises"  data={lowDemandBars}  color="#2563EB" loading={chartsLoading} />
              </div>

              {/* ── 3 charts row ── */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6" style={{ minWidth: 0 }}>
                {/* Revenue & Growth by Month */}
                <div id="sec-revenue-growth" className="bg-white rounded-xl p-5 shadow-sm min-w-0 scroll-mt-24">
                  <h3 className="font-semibold text-sm text-gray-800 mb-1">Revenue &amp; Sum of Growth % by Month</h3>
                  <p className="text-xs text-gray-400 mb-4">Monthly revenue trend with growth rate</p>
                  {growthChartData.length === 0 ? (
                    <Empty />
                  ) : (
                    <SafeContainer height={220}>
                      <ComposedChart data={growthChartData} margin={{ top: 4, right: 8, left: 16, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f4f8" />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#6B7280" }} label={{ value: "Month", position: "center", dy: 22, fontSize: 11, fill: "#6B7280" }} />
                        <YAxis yAxisId="rev" tick={{ fontSize: 10, fill: "#6B7280" }} tickFormatter={(v) => fmt(v)} label={{ value: "Total Revenue", angle: -90, position: "center", dx: -28, fontSize: 11, fill: "#6B7280" }} />
                        <YAxis yAxisId="pct" orientation="right" tick={{ fontSize: 10, fill: "#6B7280" }} unit="%" />
                        <Tooltip formatter={(v, name) => name === "growth" ? [`${v}%`, "Growth %"] : [fmt(v), "Revenue"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                        <Area yAxisId="rev" type="monotone" dataKey="revenue" fill="#DBEAFE" stroke="#2563EB" strokeWidth={2} name="Total Revenue" />
                        <Line yAxisId="pct" type="monotone" dataKey="growth" stroke="#1E293B" strokeWidth={2} dot={false} name="Growth %" />
                      </ComposedChart>
                    </SafeContainer>
                  )}
                </div>

                {/* Occupancy % by Month */}
                <div id="sec-occupancy" className="bg-white rounded-xl p-5 shadow-sm min-w-0 scroll-mt-24">
                  <h3 className="font-semibold text-sm text-gray-800 mb-1">Occupancy % by Month</h3>
                  <p className="text-xs text-gray-400 mb-4">Booking share across months</p>
                  {occupancyData.length === 0 ? (
                    <Empty />
                  ) : (
                    <SafeContainer height={230}>
                      <PieChart margin={{ top: 20, right: 34, left: 34, bottom: 20 }}>
                        <Pie
                          data={occupancyData}
                          cx="50%" cy="50%"
                          innerRadius={42} outerRadius={62}
                          dataKey="value" nameKey="name" paddingAngle={2}
                          label={(props) => {
                            const { cx: pcx, cy: pcy, midAngle, outerRadius: r, name, value } = props;
                            const RADIAN = Math.PI / 180;
                            // Smaller text as more slices compete for room around the circle —
                            // up to 12 months' worth of labels still need to stay legible.
                            const fontSize = occupancyData.length > 8 ? 9 : occupancyData.length > 5 ? 10 : 11;
                            const lx = pcx + (r + 16) * Math.cos(-midAngle * RADIAN);
                            const ly = pcy + (r + 16) * Math.sin(-midAngle * RADIAN);
                            return (
                              <text x={lx} y={ly} fill="#374151" fontSize={fontSize} textAnchor={lx > pcx ? "start" : "end"} dominantBaseline="central">
                                {name} {value}%
                              </text>
                            );
                          }}
                          labelLine={(props) => {
                            const { cx: pcx, cy: pcy, midAngle, outerRadius: r } = props;
                            const RADIAN = Math.PI / 180;
                            const x1 = pcx + r * Math.cos(-midAngle * RADIAN);
                            const y1 = pcy + r * Math.sin(-midAngle * RADIAN);
                            const x2 = pcx + (r + 12) * Math.cos(-midAngle * RADIAN);
                            const y2 = pcy + (r + 12) * Math.sin(-midAngle * RADIAN);
                            return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#9CA3AF" strokeWidth={1} />;
                          }}
                        >
                          {occupancyData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                        </Pie>
                        <Tooltip formatter={(v) => [`${v}%`, "Share"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                      </PieChart>
                    </SafeContainer>
                  )}
                </div>

                {/* Revenue By Demand Level */}
                <div id="sec-demand" className="bg-white rounded-xl p-5 shadow-sm min-w-0 scroll-mt-24">
                  <h3 className="font-semibold text-sm text-gray-800 mb-1">Revenue By Demand Level</h3>
                  <p className="text-xs text-gray-400 mb-4">Revenue grouped by cruise demand tier</p>
                  {demandLevelData.length === 0 ? (
                    <Empty />
                  ) : (
                    <SafeContainer height={220}>
                      <BarChart data={demandLevelData} margin={{ top: 16, right: 8, left: 16, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f4f8" />
                        <XAxis dataKey="level" tick={{ fontSize: 11, fill: "#374151" }} label={{ value: "Demand Level", position: "center", dy: 20, fontSize: 11, fill: "#6B7280" }} />
                        <YAxis tick={{ fontSize: 10, fill: "#6B7280" }} tickFormatter={fmt} label={{ value: "Total Revenue", angle: -90, position: "center", dx: -28, fontSize: 11, fill: "#6B7280" }} />
                        <Tooltip formatter={(v) => [fmt(v), "Revenue"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                        <Bar dataKey="revenue" radius={[6, 6, 0, 0]} label={{ position: "top", fontSize: 10, fill: "#6B7280", formatter: fmt }}>
                          {demandLevelData.map((_, i) => <Cell key={i} fill={["#2563EB","#2563EB","#2563EB"][i]} />)}
                        </Bar>
                      </BarChart>
                    </SafeContainer>
                  )}
                </div>
              </div>

            </>
          )}
        </div>
      </div>
    </div>
  );
}


/* ── Horizontal bar chart for demand sections ── */
function DemandBar({ title, data, color, loading }) {
  const h = Math.max(160, data.length * 44);
  return (
    <div className="bg-white rounded-xl p-5 shadow-sm min-w-0">
      <h3 className="font-semibold text-sm text-gray-800 mb-4">{title}</h3>
      {loading ? (
        <Empty />
      ) : data.length === 0 ? (
        <Empty />
      ) : (
        <SafeContainer height={h + 34}>
          <BarChart data={data} layout="vertical" margin={{ top: 2, right: 40, left: 20, bottom: 26 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f4f8" />
            <XAxis
              type="number"
              tick={{ fontSize: 10, fill: "#6B7280" }}
              label={{ value: "Booking Count", position: "center", dy: 18, fontSize: 11, fill: "#6B7280" }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={110}
              tick={{ fontSize: 11, fill: "#374151" }}
              tickFormatter={(v) => v.length > 15 ? v.slice(0, 13) + "…" : v}
              label={{ value: "Cruise Name", angle: -90, position: "center", dx: -36, fontSize: 11, fill: "#6B7280" }}
            />
            <Tooltip formatter={(v) => [v, "Bookings"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
            <Bar dataKey="value" fill={color} radius={[0, 6, 6, 0]}
              label={{ position: "right", fontSize: 11, fill: "#6B7280" }} />
          </BarChart>
        </SafeContainer>
      )}
    </div>
  );
}

function Empty() {
  return <div className="flex items-center justify-center h-40 text-sm text-gray-400">No data available</div>;
}
