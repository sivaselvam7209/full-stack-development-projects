import React, { useState, useLayoutEffect, useRef } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell,
  ComposedChart, Area, Line,
} from "recharts";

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

const COLORS = ["#2563EB", "#123A89", "#F54900", "#a855f7", "#10B981", "#F59E0B", "#EF4444", "#06B6D4", "#84CC16", "#EC4899"];

const fmtCurrency = (v) => {
  const n = Number(v) || 0;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
};

const fmtRev = (v) => {
  const n = Number(v) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}k`;
  return String(n);
};

const withColors = (rows) => rows.map((r, i) => ({ ...r, color: COLORS[i % COLORS.length] }));
const withPercents = (rows) => {
  const total = rows.reduce((s, r) => s + (r.value || 0), 0) || 1;
  return rows.map((r) => ({ ...r, percent: Math.round((r.value / total) * 100) }));
};

const EmptyState = () => (
  <div className="flex-1 flex items-center justify-center text-sm text-gray-400">No data for this period</div>
);

const ScrollableLegend = ({ data, renderValue }) => (
  <div className="mt-2 max-h-[90px] overflow-y-auto pr-1 space-y-1.5">
    {data.map((entry, i) => (
      <div key={i} className="flex items-center gap-2 text-xs">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
        <span className="flex-1 truncate text-slate-600">{entry.name}</span>
        <span className="font-semibold text-slate-700 shrink-0">
          {renderValue ? renderValue(entry) : `${entry.percent}%`}
        </span>
      </div>
    ))}
  </div>
);

/* ── Wrapped label for vertical bar X-axis ── */
const WrappedNameTick = ({ x, y, payload }) => {
  const words = (payload.value || "").split(" ");
  return (
    <g transform={`translate(${x},${y})`}>
      {words.map((word, i) => (
        <text key={i} x={0} y={0} dy={14 + i * 13} textAnchor="middle" fill="#334155" fontSize={11} fontWeight={500}>
          {word}
        </text>
      ))}
    </g>
  );
};

/* ── Above-bar value label for vertical bars ── */
const ValueLabel = ({ x, y, width, value }) => {
  if (!value) return null;
  return (
    <text x={x + width / 2} y={y - 5} textAnchor="middle" fill="#64748b" fontSize={11} fontWeight={600}>
      {fmtRev(value)}
    </text>
  );
};

const BAR_WIDTH = 80;

export default function RevenueByChart({
  cruiseData = [],
  cabinData = [],
  travelData = [],
  monthlyData = [],
  commissionData = [],
  loading = false
}) {
  /* ── Row 1 data ── */
  const revenueBar  = cruiseData.map((c) => ({ name: c.category, revenue: c.revenue }));
  const topDest     = [...cruiseData].sort((a, b) => b.revenue - a.revenue).slice(0, 8)
    .map((c) => ({ name: c.category, revenue: c.revenue }));
  const cabinPie    = withPercents(withColors(cabinData.map((c) => ({ name: c.category, value: c.revenue }))));

  /* ── Row 2 data ── */
  const bookingBar  = [...cruiseData].sort((a, b) => b.bookings - a.bookings).slice(0, 6)
    .map((c) => ({ name: c.category, bookings: c.bookings }));

  /* Trending: top 6 cruises by revenue, showing both revenue and bookings as area+line */
  const trendingDest = [...cruiseData].sort((a, b) => b.revenue - a.revenue).slice(0, 6)
    .map((c) => ({ name: c.category, revenue: c.revenue, bookings: c.bookings }));

  /* Occupancy % by Month — each month's share of the bookings in the selected period */
  const monthPie    = withPercents(withColors(
    monthlyData.map((m) => ({ name: m.name, value: m.bookings })).filter((m) => m.value > 0)
  ));

  /* ── Row 3: Total Commission by Partner ── */
  const commissionPie = withPercents(withColors(
    commissionData
      .map((c) => ({ name: c.partner_name, value: c.commission_amount, rate: c.commission_rate }))
      .filter(c => c.value > 0)
  ));

  const revBarWidth     = revenueBar.length  > 5 ? revenueBar.length  * BAR_WIDTH : undefined;
  const bookingBarWidth = bookingBar.length  > 5 ? bookingBar.length  * BAR_WIDTH : undefined;

  return (
    <div className="w-full space-y-4">

      {/* ── Row 1 ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* 1. Revenue generated by Cruise — vertical bar */}
        <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col h-[380px]">
          <h4 className="font-semibold text-sm text-[#0F172A] mb-1">Revenue generated by Cruise</h4>
          <p className="text-xs text-gray-400 mb-3">Confirmed bookings revenue per cruise</p>
          <div className="flex flex-row flex-1 min-h-0">
            <div className="text-xs text-slate-600 font-semibold [writing-mode:vertical-lr] rotate-180 mr-1 select-none text-center">
              Total Revenue
            </div>
            <div className="flex-1 flex flex-col min-w-0">
              <div className="flex-1 overflow-x-auto">
                {loading || revenueBar.length === 0 ? <EmptyState /> : (
                  <SafeContainer width={revBarWidth ?? "100%"} height={240}>
                    <BarChart data={revenueBar} margin={{ top: 20, right: 8, left: -10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} interval={0} height={55} tick={<WrappedNameTick />} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 10 }} tickFormatter={fmtRev} />
                      <Tooltip formatter={(v) => [fmtCurrency(v), "Revenue"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                      <Bar dataKey="revenue" fill="#2563EB" radius={[4, 4, 0, 0]} barSize={50} label={<ValueLabel />} />
                    </BarChart>
                  </SafeContainer>
                )}
              </div>
              <div className="text-center text-xs font-semibold text-slate-600 mt-1">Cruise</div>
            </div>
          </div>
        </div>

        {/* 2. Top Destination by Revenue — horizontal bar */}
        <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col h-[380px]">
          <h4 className="font-semibold text-sm text-[#0F172A] mb-1">Top Destination by Revenue</h4>
          <p className="text-xs text-gray-400 mb-3">Highest revenue destinations</p>
          <div className="flex flex-row flex-1 min-h-0">
            <div className="text-xs text-slate-600 font-semibold [writing-mode:vertical-lr] rotate-180 mr-1 select-none text-center">
              Destination
            </div>
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="flex-1 min-h-0" style={{ minHeight: 200 }}>
                {loading || topDest.length === 0 ? <EmptyState /> : (
                  <SafeContainer height={240}>
                    <BarChart layout="vertical" data={topDest} margin={{ top: 4, right: 55, left: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                      <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 10 }} tickFormatter={fmtRev} />
                      <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={90} tick={{ fill: "#374151", fontSize: 10 }} tickFormatter={(v) => v.length > 12 ? v.slice(0, 11) + "…" : v} />
                      <Tooltip formatter={(v) => [fmtCurrency(v), "Revenue"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                      <Bar dataKey="revenue" fill="#2563EB" radius={[0, 4, 4, 0]} barSize={22}
                        label={{ position: "right", fontSize: 10, fill: "#64748b", formatter: fmtRev }} />
                    </BarChart>
                  </SafeContainer>
                )}
              </div>
              <div className="text-center text-xs font-semibold text-slate-600 mt-1">Total Revenue</div>
            </div>
          </div>
        </div>

        {/* 3. Revenue by Cabin Type — pie */}
        <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col h-[380px]">
          <h4 className="font-semibold text-sm text-[#0F172A] mb-1">Revenue by Cabin Type</h4>
          <p className="text-xs text-gray-400 mb-3">Revenue share by cabin category</p>
          {loading || cabinPie.length === 0 ? <EmptyState /> : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 min-h-0" style={{ minHeight: 200 }}>
                <SafeContainer height={220}>
                  <PieChart>
                    <Pie data={cabinPie} cx="50%" cy="50%" outerRadius={85} dataKey="value" paddingAngle={1}>
                      {cabinPie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => [fmtCurrency(v), "Revenue"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                  </PieChart>
                </SafeContainer>
              </div>
              <ScrollableLegend data={cabinPie} />
            </div>
          )}
        </div>

      </div>

      {/* ── Row 2 ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* 4. Total Booking count by cruise — vertical bar */}
        <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col h-[380px]">
          <h4 className="font-semibold text-sm text-[#0F172A] mb-1">Total Booking count by cruise</h4>
          <p className="text-xs text-gray-400 mb-3">Bookings volume per cruise</p>
          <div className="flex flex-row flex-1 min-h-0">
            <div className="text-xs text-slate-600 font-semibold [writing-mode:vertical-lr] rotate-180 mr-1 select-none text-center">
              Total Booking Count
            </div>
            <div className="flex-1 flex flex-col min-w-0">
              <div className="flex-1 overflow-x-auto">
                {loading || bookingBar.length === 0 ? <EmptyState /> : (
                  <SafeContainer width={bookingBarWidth ?? "100%"} height={240}>
                    <BarChart data={bookingBar} margin={{ top: 20, right: 8, left: -10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} interval={0} height={55} tick={<WrappedNameTick />} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 10 }} />
                      <Tooltip formatter={(v) => [v, "Bookings"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                      <Bar dataKey="bookings" fill="#2563EB" radius={[4, 4, 0, 0]} barSize={50}
                        label={{ position: "top", fontSize: 10, fill: "#64748b" }} />
                    </BarChart>
                  </SafeContainer>
                )}
              </div>
              <div className="text-center text-xs font-semibold text-slate-600 mt-1">Cruise</div>
            </div>
          </div>
        </div>

        {/* 5. Trending Destination by Revenue and Booking Count — area+line */}
        <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col h-[380px]">
          <h4 className="font-semibold text-sm text-[#0F172A] mb-1">Trending Destination by Revenue and Booking Count</h4>
          <div className="flex items-center gap-4 mb-2">
            <span className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6] inline-block" /> Total Revenue
            </span>
            <span className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1E3A8A] inline-block" /> Total Booking Count
            </span>
          </div>
          <div className="flex flex-row flex-1 min-h-0">
            <div className="text-xs text-slate-600 font-semibold [writing-mode:vertical-lr] rotate-180 mr-1 select-none text-center">
              Total Revenue
            </div>
            <div className="flex-1 flex flex-col min-w-0">
              <div className="flex-1 min-h-0" style={{ minHeight: 200 }}>
                {loading || trendingDest.length === 0 ? <EmptyState /> : (
                  <SafeContainer height={240}>
                    <ComposedChart data={trendingDest} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                        <defs>
                          <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor="#3B82F6" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.05} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 10 }} tickFormatter={(v) => v.length > 10 ? v.slice(0, 9) + "…" : v} />
                        <YAxis yAxisId="rev" axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 10 }} tickFormatter={fmtRev} />
                        <YAxis yAxisId="bk"  orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 10 }} />
                        <Tooltip formatter={(v, name) => name === "bookings" ? [v, "Bookings"] : [fmtCurrency(v), "Revenue"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                        <Area yAxisId="rev" type="linear" dataKey="revenue"  stroke="#3B82F6" strokeWidth={2} fill="url(#revGrad)" dot={false} name="revenue" />
                      <Line yAxisId="bk"  type="linear" dataKey="bookings" stroke="#1E3A8A" strokeWidth={2} dot={{ r: 3, fill: "#1E3A8A" }} name="bookings" />
                    </ComposedChart>
                  </SafeContainer>
                )}
              </div>
              <div className="text-center text-xs font-semibold text-slate-600 mt-1">Destination</div>
            </div>
          </div>
        </div>

        {/* 6. Occupancy % by Month — donut pie (follows the filters) */}
        <div id="sec-occupancy" className="bg-white rounded-2xl shadow-sm p-5 flex flex-col h-[380px] scroll-mt-24">
          <h4 className="font-semibold text-sm text-[#0F172A] mb-1">Occupancy % by Month</h4>
          <p className="text-xs text-gray-400 mb-3">Booking share across months</p>
          {loading || monthPie.length === 0 ? <EmptyState /> : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 min-h-0" style={{ minHeight: 200 }}>
                <SafeContainer height={220}>
                  <PieChart>
                    <Pie data={monthPie} cx="50%" cy="50%" innerRadius={55} outerRadius={90} dataKey="value" paddingAngle={1}>
                      {monthPie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v, n, p) => [`${p.payload.percent}%`, p.payload.name]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                  </PieChart>
                </SafeContainer>
              </div>
              <ScrollableLegend data={monthPie} />
            </div>
          )}
        </div>

      </div>

      {/* ── Row 3: Total Commission by Partner (7th chart) ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col h-[380px]">
          <h4 className="font-semibold text-sm text-[#0F172A] mb-1">Total Commission by Partner</h4>
          <p className="text-xs text-gray-400 mb-3">Commission earned per partner</p>
          {loading || commissionPie.length === 0 ? <EmptyState /> : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 min-h-0" style={{ minHeight: 200 }}>
                <SafeContainer height={220}>
                  <PieChart>
                    <Pie data={commissionPie} cx="50%" cy="50%" outerRadius={85} dataKey="value" paddingAngle={1}>
                      {commissionPie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip
                      formatter={(v, n, p) => [`${fmtCurrency(v)} earned`, p.payload.name]}
                      contentStyle={{ borderRadius: 8, fontSize: 11 }}
                    />
                  </PieChart>
                </SafeContainer>
              </div>
              {/* Show the partner's total commission earned — summed across every one
                  of their confirmed bookings in the period, i.e. rate × booking
                  amount, added up booking by booking. ScrollableLegend's default
                  "percent" is each partner's share of the pie, which is misleading
                  here (trivially 100% when only one partner has earned commission),
                  so the earned amount is shown instead. */}
              <ScrollableLegend
                data={commissionPie}
                renderValue={(entry) => fmtCurrency(entry.value)}
              />
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
