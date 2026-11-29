import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
  Search,
  Ship,
} from "lucide-react";

import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";

const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];


const now = new Date();
const CURRENT_FILTER = {
  year: now.getUTCFullYear(),
  month: now.getUTCMonth() + 1,
};

const EMPTY_ACTIVITY = {
  total_travelers: 0,
  active_travelers: 0,
  inactive_travelers: 0,
  active_percentage: 0,
  inactive_percentage: 0,
};

function SelectField({ label, value, onChange, children, ariaLabel }) {
  return (
    <label className="flex w-full items-center gap-2.5 sm:w-auto">
      <span className="w-14 shrink-0 text-sm font-medium text-[#4B5563] sm:w-auto">
        {label}:
      </span>
      <span className="relative min-w-0 flex-1 sm:w-44 sm:flex-none">
        <select
          aria-label={ariaLabel}
          value={value}
          onChange={onChange}
          className="h-10 w-full appearance-none rounded-md border border-[#0B5FFF] bg-white px-3.5 pr-9 text-sm font-medium text-[#0B5FFF] outline-none transition focus:ring-2 focus:ring-blue-100"
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          size={17}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#0B5BE7]"
        />
      </span>
    </label>
  );
}

function MetricCard({ label, value, tone, icon }) {
  const styles = {
    blue: {
      card: "bg-[#DCE4FF]",
      icon: "bg-[#0B45F5]",
      value: "text-[#0B45F5]",
    },
    green: {
      card: "bg-[#DDF9EF]",
      icon: "bg-[#10B981]",
      value: "text-[#10B981]",
    },
    yellow: {
      card: "bg-[#FFF3C4]",
      icon: "bg-[#FFC21A]",
      value: "text-[#FFC21A]",
    },
  }[tone];

  return (
    <article className={`flex h-[104px] items-center gap-4 rounded-lg p-4 ${styles.card}`}>
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-white ${styles.icon}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-normal text-[#7B8494] sm:text-sm">{label}</p>
        <p className={`mt-0.5 text-[28px] font-semibold leading-none ${styles.value}`}>
          {Number(value || 0).toLocaleString()}
        </p>
      </div>
    </article>
  );
}

// Active travelers are green and inactive ones amber — the same colours as
// the Active / Inactive cards above — with a legend, so each colour is named
// even when one group is empty.
const ACTIVE_COLOR = "#10B981";
const INACTIVE_COLOR = "#FFC21A";

function ActivityDonut({ activity }) {
  const total = Number(activity.total_travelers) || 0;
  const active = Math.max(0, Math.min(100, Number(activity.active_percentage) || 0));
  const inactive = Math.max(0, Math.min(100, Number(activity.inactive_percentage) || 0));
  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const activeLength = total ? (active / 100) * circumference : 0;
  const inactiveLength = total ? (inactive / 100) * circumference : 0;
  const groups = [
    { label: "Active User", color: ACTIVE_COLOR, count: activity.active_travelers, share: active },
    { label: "Inactive User", color: INACTIVE_COLOR, count: activity.inactive_travelers, share: inactive },
  ];

  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-4 py-3"
      role="img"
      aria-label={`${active.toFixed(1)} percent active and ${inactive.toFixed(1)} percent inactive travelers`}
    >
      <svg viewBox="0 0 220 220" className="h-auto w-full max-w-[210px]" aria-hidden="true">
        <circle cx="110" cy="110" r={radius} fill="none" stroke="#E5E7EB" strokeWidth="28" />
        {activeLength > 0 && (
          <circle
            cx="110"
            cy="110"
            r={radius}
            fill="none"
            stroke={ACTIVE_COLOR}
            strokeWidth="28"
            strokeDasharray={`${activeLength} ${circumference - activeLength}`}
            strokeLinecap="butt"
            transform="rotate(-90 110 110)"
          />
        )}
        {inactiveLength > 0 && (
          <circle
            cx="110"
            cy="110"
            r={radius}
            fill="none"
            stroke={INACTIVE_COLOR}
            strokeWidth="28"
            strokeDasharray={`${inactiveLength} ${circumference - inactiveLength}`}
            strokeDashoffset={-activeLength}
            strokeLinecap="butt"
            transform="rotate(-90 110 110)"
          />
        )}
        <text x="110" y="108" textAnchor="middle" fontSize="28" fontWeight="600" fill="#111827">{total.toLocaleString()}</text>
        <text x="110" y="130" textAnchor="middle" fontSize="12" fill="#7B8494">Travelers</text>
      </svg>

      <ul className="flex w-full flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-[#383D47]">
        {groups.map(({ label, color, count, share }) => (
          <li key={label} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
            <span className="font-medium">{label}</span>
            <span className="font-semibold text-[#111827]">{Number(count || 0).toLocaleString()}</span>
            <span className="text-[#7B8494]">({share.toFixed(1)}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function HelpSupport() {
  const [openSidebar, setOpenSidebar] = useState(false);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState(CURRENT_FILTER.year);
  const [month, setMonth] = useState(CURRENT_FILTER.month);
  const [query, setQuery] = useState(CURRENT_FILTER);
  const [activity, setActivity] = useState(EMPTY_ACTIVITY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const years = useMemo(
    () => Array.from({ length: CURRENT_FILTER.year - 1999 }, (_, index) => CURRENT_FILTER.year - index),
    []
  );

  const loadActivity = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        year: String(query.year),
        month: String(query.month),
      });
      const response = await fetch(`${BASE}/admin/analytics/traveler-activity?${params}`, {
        credentials: "include",
        signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof payload.detail === "string" ? payload.detail : "Could not load traveler activity.");
      }
      setActivity(payload);
    } catch (requestError) {
      if (requestError.name === "AbortError") return;
      setActivity(EMPTY_ACTIVITY);
      setError(requestError.message || "Could not load traveler activity.");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    loadActivity(controller.signal);
    return () => controller.abort();
  }, [loadActivity]);

  const applyFilters = () => {
    setQuery({ year, month });
  };

  const resetFilters = () => {
    setYear(CURRENT_FILTER.year);
    setMonth(CURRENT_FILTER.month);
    setQuery({ ...CURRENT_FILTER });
  };

  return (
    // overflow-x-clip, not -hidden: "hidden" makes this a scroll box, which
    // stops the sidebar's sticky top-0 from holding it in place
    <div className="flex min-h-screen w-full overflow-x-clip bg-[#F7F9FC]">
      <aside className="hidden shrink-0 bg-white lg:block">
        <Sidebar />
      </aside>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpenSidebar(false)}
          />
          <div className="relative z-10 bg-white">
            <Sidebar onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar setOpenSidebar={setOpenSidebar} />

        <main className="w-full flex-1 space-y-5 p-4 sm:p-5 lg:p-6">
          <h1 className="text-xl font-semibold tracking-tight text-[#111111] sm:text-2xl">
            Traveler Activity
          </h1>

          <section className="flex flex-col gap-4 rounded-lg bg-white px-4 py-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-7">
              <div className="flex h-10 w-full items-center rounded-md bg-[#F8F9FA] px-3 sm:w-64">
                <Search size={17} className="shrink-0 text-[#4B5563]" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search by booking ID or customer name"
                  placeholder="Search by Booking ID/ Customer Name..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="ml-2 min-w-0 flex-1 bg-transparent text-xs text-[#4B5563] outline-none placeholder:text-[#98A2B3]"
                />
              </div>

              <SelectField
                label="Year"
                ariaLabel="Traveler activity year"
                value={year}
                onChange={(event) => {
                  const nextYear = Number(event.target.value);
                  setYear(nextYear);
                  if (nextYear === CURRENT_FILTER.year && month > CURRENT_FILTER.month) {
                    setMonth(CURRENT_FILTER.month);
                  }
                }}
              >
                {years.map((option) => <option key={option} value={option}>{option}</option>)}
              </SelectField>

              <SelectField
                label="Month"
                ariaLabel="Traveler activity month"
                value={month}
                onChange={(event) => setMonth(Number(event.target.value))}
              >
                {MONTHS.map((name, index) => {
                  const value = index + 1;
                  const isFuture = year === CURRENT_FILTER.year && value > CURRENT_FILTER.month;
                  return <option key={name} value={value} disabled={isFuture}>{name}</option>;
                })}
              </SelectField>
            </div>

            <div className="flex gap-2.5 sm:justify-end">
              <button
                type="button"
                onClick={applyFilters}
                disabled={loading}
                className="h-10 min-w-24 rounded-md bg-[#0B5FEA] px-5 text-sm font-medium text-white shadow-sm transition hover:bg-[#064FC9] disabled:cursor-wait disabled:opacity-70"
              >
                {loading ? "Loading…" : "Apply"}
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="h-10 min-w-24 rounded-md border border-[#0B5FEA] bg-white px-5 text-sm font-medium text-[#0B5FEA] transition hover:bg-blue-50"
              >
                Reset
              </button>
            </div>
          </section>

          {error && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <span className="flex items-center gap-2"><AlertCircle size={18} />{error}</span>
              <button type="button" onClick={() => setQuery((value) => ({ ...value }))} className="flex shrink-0 items-center gap-1 font-semibold hover:underline">
                <RefreshCw size={16} /> Retry
              </button>
            </div>
          )}

          <section className={`grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-7 ${loading ? "animate-pulse" : ""}`} aria-busy={loading}>
            <MetricCard label="Total Travelers" value={activity.total_travelers} tone="blue" icon={<Ship size={25} strokeWidth={2.2} />} />
            <MetricCard label="Active" value={activity.active_travelers} tone="green" icon={<CheckCircle2 size={25} strokeWidth={2.2} />} />
            <MetricCard label="Inactive" value={activity.inactive_travelers} tone="yellow" icon={<CalendarClock size={25} strokeWidth={2.2} />} />
          </section>
          <p className="-mt-2 text-xs text-[#7B8494]">
            Active: the traveler&apos;s password is current. Inactive: their password expired and they haven&apos;t reset it.
            For a past month, as it stood at the end of that month.
          </p>

          <section className="mx-auto flex min-h-[300px] w-full max-w-[430px] flex-col rounded-xl bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-[#111827]">Active vs Inactive Travelers</h2>
            <ActivityDonut activity={activity} />
          </section>
        </main>
      </div>
    </div>
  );
}
