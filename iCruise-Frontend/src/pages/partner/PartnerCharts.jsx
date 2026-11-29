import React from "react";
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area, Tooltip, CartesianGrid,
  ComposedChart, Line,
} from "recharts";

const fmt = (v) => {
  const n = Number(v) || 0;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
};

const Empty = () => (
  <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
    No data available
  </div>
);

// ── High / Low Demand horizontal bar chart ─────────────────────────────────
export function CruiseDemandChart({ title, data = [], loading = false }) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col h-[320px]">
      <h3 className="font-semibold text-[#0F172A] text-sm mb-2 tracking-wide">{title}</h3>
      <div className="flex-1 flex flex-row items-stretch w-full min-h-0">
        <div className="text-black text-xs tracking-wider [writing-mode:vertical-lr] rotate-180 mr-3 select-none text-center">
          Cruise Name
        </div>
        <div className="flex-1 min-w-0">
          {loading || data.length === 0 ? (
            <Empty />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 5, right: 30, left: -20, bottom: 5 }}
              >
                <XAxis
                  type="number"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#9CA3AF", fontSize: 11 }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  yAxisId="left"
                  axisLine={false}
                  tickLine={false}
                  width={120}
                  tick={{ fill: "#4B5563", fontSize: 10 }}
                  tickFormatter={(v) => v.length > 16 ? v.slice(0, 14) + "…" : v}
                />
                <YAxis
                  type="category"
                  dataKey="value"
                  yAxisId="right"
                  orientation="right"
                  width={24}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#9CA3AF", fontSize: 11 }}
                />
                <Tooltip
                  formatter={(v) => [v, "Bookings"]}
                  contentStyle={{ borderRadius: 8, fontSize: 11 }}
                />
                <Bar
                  dataKey="value"
                  yAxisId="left"
                  fill="#2563EB"
                  barSize={18}
                  radius={6}
                  background={{ fill: "#E5E7EB", radius: 6 }}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Revenue & Growth area/line combo ──────────────────────────────────────
export function RevenueGrowthChart({ data = [], loading = false }) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col h-[320px]">
      <h3 className="font-semibold text-[#0F172A] text-sm mb-1 tracking-wide">
        Revenue & Sum of Growth % by Month
      </h3>
      <div className="flex items-center gap-4 mb-3">
        <div className="flex items-center gap-1.5 text-xs text-gray-500 font-semibold">
          <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6] inline-block" />
          <span>Total Revenue</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-gray-500 font-semibold">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1E3A8A] inline-block" />
          <span>Growth %</span>
        </div>
      </div>
      <div className="flex-1 flex flex-row items-stretch w-full min-h-0">
        <div className="text-black text-xs tracking-wider [writing-mode:vertical-lr] rotate-180 mr-2 select-none text-center">
          Total Revenue
        </div>
        <div className="flex-1 min-w-0">
          {loading || data.length === 0 ? (
            <Empty />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 5, right: 10, left: -25, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f4f8" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 11 }} />
                <YAxis yAxisId="rev" axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 10 }} tickFormatter={fmt} />
                <YAxis yAxisId="pct" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 10 }} unit="%" />
                <Tooltip
                  formatter={(v, name) => name === "growth" ? [`${v}%`, "Growth %"] : [fmt(v), "Revenue"]}
                  contentStyle={{ borderRadius: 8, fontSize: 11 }}
                />
                <Area yAxisId="rev" type="linear" dataKey="revenue" stroke="#3B82F6" strokeWidth={2} fill="#BAE6FD" fillOpacity={0.6} dot={false} name="revenue" />
                <Line yAxisId="pct" type="linear" dataKey="growth" stroke="#1E3A8A" strokeWidth={2} dot={false} name="growth" />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}

const PIE_COLORS = ["#007FFF","#1E3A8A","#EA580C","#6D28D9","#86198F","#BE185D","#EAB308","#DC2626","#047857","#0891B2"];

// ── Occupancy % pie chart ──────────────────────────────────────────────────
export function OccupancyPieChart({ data = [], loading = false }) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col h-[320px]">
      <h3 className="font-semibold text-[#0F172A] text-sm mb-3 tracking-wide">
        Occupancy % by Month
      </h3>
      <div className="flex-1 min-h-0 flex flex-col">
        {loading || data.length === 0 ? (
          <Empty />
        ) : (
          <>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data} cx="50%" cy="50%" outerRadius={70} dataKey="value" paddingAngle={1}>
                    {data.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v) => [`${v}%`, "Share"]}
                    contentStyle={{ borderRadius: 8, fontSize: 11 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-1 max-h-[80px] overflow-y-auto space-y-1 pr-1">
              {data.map((entry, i) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                  <span className="flex-1 truncate text-slate-600">{entry.name}</span>
                  <span className="font-semibold text-slate-700">{entry.value}%</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Revenue By Demand Level vertical bar chart ────────────────────────────
export function DemandLevelBarChart({ data = [], loading = false }) {
  const renderLabel = ({ x, y, width, value }) => (
    <g>
      <rect x={x + width / 2 - 22} y={y - 24} width={44} height={17} rx={3} fill="#E5E7EB" />
      <text x={x + width / 2} y={y - 12} fill="#374151" fontSize="10" fontWeight="bold" textAnchor="middle">
        {fmt(value)}
      </text>
    </g>
  );

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col h-[320px]">
      <h3 className="font-semibold text-[#0F172A] text-sm mb-4 tracking-wide">
        Revenue By Demand Level
      </h3>
      <div className="flex-1 flex flex-row items-stretch w-full min-h-0">
        <div className="text-slate-800 font-bold text-xs uppercase tracking-wider [writing-mode:vertical-lr] rotate-180 mr-2 select-none text-center">
          Total Revenue
        </div>
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 min-h-0">
            {loading || data.length === 0 ? (
              <Empty />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 24, right: 10, left: -25, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f4f8" />
                  <XAxis dataKey="level" axisLine={false} tickLine={false} tick={{ fill: "#4B5563", fontSize: 11 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 10 }} tickFormatter={fmt} />
                  <Tooltip formatter={(v) => [fmt(v), "Revenue"]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                  <Bar dataKey="revenue" fill="#2563EB" barSize={45} radius={[4, 4, 0, 0]} label={renderLabel} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="text-center text-xs font-bold tracking-wider text-slate-800 mt-1 select-none">
            Demand Level
          </div>
        </div>
      </div>
    </div>
  );
}
