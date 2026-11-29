import { ArrowRight, CalendarDays, Clock, Images, Lock, MapPin, Ship } from "lucide-react";
import CruiseRequestExtras from "@/components/CruiseRequestExtras";
import { addDays, daysBetween, formatDay, formatRange } from "@/utils/sailingDates";

// ── What an edit request changes ─────────────────────────────────────────────
const norm = (v) => String(v ?? "").trim().toLowerCase();

const portsOf = (raw) => {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list : [String(raw)];
  } catch {
    return raw ? [String(raw)] : [];
  }
};

/** True when an edit request changes this field of the cruise. */
function isFieldChanged(fieldKey, newData, oldData) {
  if (!oldData || Object.keys(oldData).length === 0) return false;
  // Numbers compare as numbers, so "343" and "343.0" are the same
  if (fieldKey === "base_price" || fieldKey === "Duration") {
    const n = parseFloat(newData?.[fieldKey]);
    const o = parseFloat(oldData?.[fieldKey]);
    if (Number.isNaN(n) && Number.isNaN(o)) return false;
    if (Number.isNaN(n) || Number.isNaN(o)) return true;
    return n !== o;
  }
  // A route: the order of the ports matters
  if (fieldKey === "cruisePort") {
    return JSON.stringify(portsOf(newData?.cruisePort).map(norm)) !== JSON.stringify(portsOf(oldData?.cruisePort).map(norm));
  }
  // An edit request only carries the sailing dates when the partner sent them
  if (fieldKey === "sailing") {
    if (!newData?.sailing_start_date) return false;
    return norm(newData.sailing_start_date) !== norm(oldData.sailing_start_date)
      || norm(newData.sailing_end_date) !== norm(oldData.sailing_end_date);
  }
  // Requests sent before booking close existed don't carry it
  if (fieldKey === "booking_close_days") {
    if (newData?.booking_close_days == null) return false;
    return closeDaysOf(newData) !== closeDaysOf(oldData);
  }
  if (fieldKey === "next_sailings") {
    if (!Array.isArray(newData?.next_sailings)) return false;
    const { added, removed } = nextSailingChanges(newData, oldData);
    return added.length > 0 || removed.length > 0;
  }
  return norm(newData?.[fieldKey]) !== norm(oldData?.[fieldKey]);
}

// Next sailings an edit request adds / removes (compared by their dates)
const sailingKeyOf = (n) => `${n.start}|${n.end}`;
function nextSailingChanges(newData, oldData) {
  const next = Array.isArray(newData?.next_sailings) ? newData.next_sailings : [];
  const old = Array.isArray(oldData?.next_sailings) ? oldData.next_sailings : [];
  const oldKeys = new Set(old.map(sailingKeyOf));
  const newKeys = new Set(next.map(sailingKeyOf));
  return {
    added: next.filter((n) => !oldKeys.has(sailingKeyOf(n))),
    removed: old.filter((n) => !newKeys.has(sailingKeyOf(n))),
  };
}

const money = (v) => (v || v === 0 ? `$${Number(v).toLocaleString()}` : "—");
const daysText = (v) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? "—" : `${n} ${n === 1 ? "day" : "days"}`;
};
const statusText = (v) => (v ? String(v).charAt(0).toUpperCase() + String(v).slice(1).toLowerCase() : "—");
const rangeText = (start, end) => (start ? `${formatDay(start)} → ${formatDay(end) || "—"}` : "Not set");
// Booking closes N days before each sailing (a cruise saved without it: the day before)
const closeDaysOf = (d) => parseInt(d?.booking_close_days, 10) || 1;
const closeText = (d) => {
  const n = closeDaysOf(d);
  return `${n} ${n === 1 ? "day" : "days"} before departure`;
};

// The simple fields an edit can change, as "label: before → after"
const CHANGE_ROWS = [
  ["cruiseName", "Cruise name", (d) => d.cruiseName || "—"],
  ["starting_point", "Starting point", (d) => d.starting_point || "—"],
  ["Destination", "Destination", (d) => d.Destination || "—"],
  ["sailing", "Sailing dates", (d) => rangeText(d.sailing_start_date, d.sailing_end_date)],
  ["next_sailings", "Next sailings", null],   // listed as added / removed below
  ["booking_close_days", "Booking close", closeText],
  ["Duration", "Duration", (d) => daysText(d.Duration)],
  ["base_price", "Base price", (d) => money(d.base_price)],
  ["Status", "Status", (d) => statusText(d.Status)],
  ["cruisePort", "Ports", (d) => portsOf(d.cruisePort).join(" → ") || "—"],
  ["Description", "Description", (d) => d.Description || "—"],
];

function ChangeSummary({ data, oldData }) {
  const rows = CHANGE_ROWS.filter(([key]) => isFieldChanged(key, data, oldData));
  if (rows.length === 0) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-amber-700 mb-2.5">
        What this request changes ({rows.length})
      </p>
      <dl className="space-y-2">
        {rows.map(([key, label, show]) => (
          <div key={key} className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-x-3 gap-y-0.5 text-sm">
            <dt className="text-xs font-semibold text-amber-800/80 sm:pt-0.5">{label}</dt>
            {key === "next_sailings" ? (
              <dd className="min-w-0 space-y-1">
                {nextSailingChanges(data, oldData).added.map((n) => (
                  <p key={`add-${sailingKeyOf(n)}`} className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">Added</span>
                    <span className="font-semibold text-gray-800">{rangeText(n.start, n.end)}</span>
                  </p>
                ))}
                {nextSailingChanges(data, oldData).removed.map((n) => (
                  <p key={`rm-${sailingKeyOf(n)}`} className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-600">Removed</span>
                    <span className="text-gray-400 line-through decoration-gray-300">{rangeText(n.start, n.end)}</span>
                  </p>
                ))}
              </dd>
            ) : (
              <dd className="min-w-0 break-words">
                <span className="text-gray-400 line-through decoration-gray-300">{show(oldData)}</span>
                <span className="mx-1.5 text-amber-600">→</span>
                <span className="font-semibold text-gray-800">{show(data)}</span>
              </dd>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}

function Chip({ children, tone = "light" }) {
  const tones = {
    light: "bg-white/15 text-white ring-1 ring-white/25",
    active: "bg-emerald-400/20 text-emerald-50 ring-1 ring-emerald-300/40",
    inactive: "bg-slate-900/25 text-slate-100 ring-1 ring-white/20",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}

function SailingCard({ data, changed, oldData = null }) {
  // An edit request: which next sailings it adds / removes
  const nextChange = oldData && Array.isArray(data.next_sailings) ? nextSailingChanges(data, oldData) : null;
  const addedKeys = new Set((nextChange?.added || []).map(sailingKeyOf));
  const start = data.sailing_start_date;
  const end = data.sailing_end_date;
  if (!start) {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-3.5 flex items-center gap-3">
        <CalendarDays size={18} className="text-gray-400 shrink-0" aria-hidden="true" />
        <p className="text-sm text-gray-500">No sailing dates in this request.</p>
      </div>
    );
  }
  const nights = Math.max(0, daysBetween(start, end) ?? 0);
  const tile = (label, iso) => (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-gray-400">{label}</p>
      <p className="text-sm sm:text-base font-bold text-[#0F172A] mt-1 leading-tight">
        {formatDay(iso, false, { weekday: "short", day: "numeric", month: "short" })}
      </p>
      <p className="text-xs text-gray-500">{formatDay(iso, false, { year: "numeric" })}</p>
    </div>
  );
  return (
    <div className={`rounded-xl border bg-white p-4 ${changed ? "border-amber-300 ring-1 ring-amber-200" : "border-gray-200"}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-gray-500">
          <CalendarDays size={14} className="text-[#2563EB]" aria-hidden="true" /> Sailing dates
        </p>
        {changed && (
          <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700 bg-amber-100 px-2 py-0.5 rounded">Changed</span>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        {tile("Start sailing", start)}
        <div className="flex flex-col items-center gap-1 text-[#2563EB]">
          <div className="flex items-center gap-1">
            <span className="h-px w-5 sm:w-10 border-t-2 border-dashed border-blue-200" />
            <span className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
              <Ship size={16} aria-hidden="true" />
            </span>
            <span className="h-px w-5 sm:w-10 border-t-2 border-dashed border-blue-200" />
          </div>
          <span className="text-[11px] font-semibold whitespace-nowrap">
            {nights} {nights === 1 ? "night" : "nights"}
          </span>
        </div>
        <div className="text-right">{tile("Return sailing", end)}</div>
      </div>
      {((Array.isArray(data.next_sailings) && data.next_sailings.length > 0) || nextChange?.removed.length > 0) && (
        <div className="mt-4 border-t border-gray-100 pt-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-gray-400 mb-2">
            Next sailings · {(data.next_sailings || []).length}
          </p>
          <ol className="flex flex-wrap gap-2">
            {(data.next_sailings || []).map((n, i) => {
              const isNew = addedKeys.has(sailingKeyOf(n));
              return (
                <li key={`${n.start}-${i}`}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                    isNew ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" : "bg-blue-50 text-[#1D4ED8]"}`}>
                  <span className="text-[10px] font-bold opacity-70">#{i + 2}</span>
                  {formatRange(n.start, n.end)}
                  {isNew && <span className="rounded bg-emerald-600 px-1 text-[9px] font-bold uppercase tracking-wide text-white">New</span>}
                </li>
              );
            })}
            {(nextChange?.removed || []).map((n) => (
              <li key={`rm-${sailingKeyOf(n)}`} className="flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1 text-xs font-medium text-red-500 ring-1 ring-red-100">
                <span className="line-through">{formatRange(n.start, n.end)}</span>
                <span className="rounded bg-red-500 px-1 text-[9px] font-bold uppercase tracking-wide text-white">Removed</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {data.booking_close_days != null && (
        <p className="mt-3 border-t border-gray-100 pt-3 flex items-center gap-1.5 text-xs text-[#141414]">
          <Lock size={13} className="text-[#2563EB]" aria-hidden="true" />
          Booking closes <span className="font-semibold">{closeText(data)}</span> — for this sailing on{" "}
          <span className="font-semibold">{formatDay(addDays(start, -closeDaysOf(data)))}</span>
        </p>
      )}
    </div>
  );
}

/**
 * Everything a partner's add / edit cruise request asks for — shown to the
 * admin (Partner Request Management) and to the partner (My Requests).
 * data: the request's cruise_data. oldData: the cruise's current values for
 * an edit request (null otherwise). blink: pulse what the admin should look
 * at right after the popup opens (all of it for a new cruise, the changes
 * for an edit).
 */
export default function CruiseRequestDetails({ data, oldData = null, blink = false, resolveImg = (u) => u }) {
  const isEdit = Boolean(oldData && Object.keys(oldData).length);
  const changed = (key) => isEdit && isFieldChanged(key, data, oldData);
  const pulse = (key) => {
    if (!blink) return "";
    if (!isEdit) return "crd-pulse";
    return changed(key) ? "crd-pulse-changed" : "";
  };

  const images = Array.isArray(data.image_urls) ? data.image_urls : [];
  const days = parseInt(data.Duration, 10);
  const ports = portsOf(data.cruisePort);
  const hasItinerary = Array.isArray(data.itinerary) && data.itinerary.length > 0;
  const active = String(data.Status || "").toLowerCase() !== "inactive";

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes crd-pulse-kf { 0%,100% { box-shadow: 0 0 0 0 rgba(59,130,246,0); } 50% { box-shadow: 0 0 0 4px rgba(59,130,246,0.35); } }
        @keyframes crd-pulse-changed-kf { 0%,100% { box-shadow: 0 0 0 0 rgba(245,158,11,0); } 50% { box-shadow: 0 0 0 4px rgba(245,158,11,0.45); } }
        .crd-pulse { animation: crd-pulse-kf 0.9s ease-in-out 4; }
        .crd-pulse-changed { animation: crd-pulse-changed-kf 0.9s ease-in-out 4; }
      `}</style>

      {/* Hero: name, route and the headline numbers */}
      <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B2A6F] via-[#1D4ED8] to-[#3B82F6] p-5 text-white ${pulse("cruiseName")}`}>
        <svg className="pointer-events-none absolute -right-6 -bottom-6 w-44 h-44 text-white/10" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="90" fill="none" stroke="currentColor" strokeWidth="18" />
          <circle cx="100" cy="100" r="50" fill="none" stroke="currentColor" strokeWidth="12" />
        </svg>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-100">Cruise</p>
        <h3 className="text-xl sm:text-2xl font-bold leading-tight mt-0.5 break-words">{data.cruiseName || "—"}</h3>
        {(data.starting_point || data.Destination) && (
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-blue-50">
            <MapPin size={14} className="shrink-0" aria-hidden="true" />
            <span className="break-words">{data.starting_point || "—"}</span>
            <ArrowRight size={14} className="shrink-0 opacity-80" aria-hidden="true" />
            <span className="break-words">{data.Destination || "—"}</span>
          </p>
        )}
        {!hasItinerary && ports.length > 0 && (
          <p className="mt-1 text-xs text-blue-100 break-words">Ports: {ports.join(" • ")}</p>
        )}
        <div className="relative mt-4 flex flex-wrap gap-2">
          <Chip tone={active ? "active" : "inactive"}>
            <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-emerald-300" : "bg-slate-300"}`} />
            {statusText(data.Status || "active")}
          </Chip>
          {!Number.isNaN(days) && (
            <Chip><Clock size={12} aria-hidden="true" /> {days} {days === 1 ? "day" : "days"} · {Math.max(days - 1, 0)} {days - 1 === 1 ? "night" : "nights"}</Chip>
          )}
          {data.base_price ? <Chip>{money(data.base_price)} <span className="font-normal opacity-80">/ person</span></Chip> : null}
        </div>
      </div>

      {isEdit && <ChangeSummary data={data} oldData={oldData} />}

      <div className={`rounded-xl ${pulse("sailing") || pulse("next_sailings")}`}>
        <SailingCard data={data} changed={changed("sailing") || changed("next_sailings")} oldData={isEdit ? oldData : null} />
      </div>

      {images.length > 0 && (
        <div className={`rounded-xl ${blink ? (isEdit ? "crd-pulse-changed" : "crd-pulse") : ""}`}>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 mb-2">
            <Images size={14} className="text-[#2563EB]" aria-hidden="true" /> Photos ({images.length})
          </p>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {images.map((url, i) => (
              <img
                key={url || i}
                src={resolveImg(url)}
                alt={`Cruise photo ${i + 1}`}
                loading="lazy"
                className="h-24 w-36 shrink-0 rounded-xl object-cover border border-gray-200 bg-gray-100"
              />
            ))}
          </div>
        </div>
      )}

      {data.Description && (
        <div className={`rounded-xl border p-4 ${changed("Description") ? "border-amber-300 bg-amber-50/40" : "border-gray-200 bg-white"} ${pulse("Description")}`}>
          <p className="text-xs font-semibold text-gray-500 mb-1.5">About this cruise</p>
          <p className="text-sm leading-relaxed text-gray-700 break-words whitespace-pre-line">{data.Description}</p>
        </div>
      )}

      <CruiseRequestExtras data={data} oldData={isEdit ? oldData : null} />
    </div>
  );
}
