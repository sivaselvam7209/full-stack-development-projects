import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Anchor, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, MapPin, MoonStar, Search, Ship } from "lucide-react";
import { EMPTY_HOLIDAY_SEARCH, holidayOptions, holidaySearchCount } from "@/utils/holidaySearch";
import { todayIso } from "@/utils/sailingDates";
import { pastDatesAllowed } from "@/utils/appConfig";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const monthName = (ym, isAr, long = false) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(isAr ? "ar-EG" : "en-US", { month: long ? "long" : "short" });
};

// Where each segment's popover opens from, so it stays on screen: one
// column on phones, 2 × 2 on tablets, one row of four from lg up. start / end
// (not left / right) so Arabic, where the row runs right to left, opens them
// inward too.
const POPOVER_SIDE = [
  "start-0",
  "start-0 sm:start-auto sm:end-0 lg:end-auto lg:start-0",
  "start-0 lg:start-auto lg:end-0",
  "start-0 sm:start-auto sm:end-0",
];

function Chip({ selected, disabled, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled && !selected}
      aria-pressed={selected}
      className={`px-3.5 py-2 rounded-lg text-[13px] font-medium border transition max-w-full truncate ${
        selected
          ? "bg-[#0160B5] border-[#0160B5] text-white shadow-sm"
          : disabled
            ? "bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed"
            : "bg-[#F1F5F9] border-transparent text-[#1E293B] hover:border-[#0160B5]/40 hover:bg-[#EAF2FF] cursor-pointer"
      }`}
    >
      {children}
    </button>
  );
}

function Popover({ side, title, onReset, onDone, children }) {
  const { t } = useTranslation();
  return (
    <div
      role="dialog"
      aria-label={title}
      className={`absolute top-full mt-3 z-40 w-[calc(100vw-2rem)] sm:w-[420px] bg-white rounded-2xl shadow-[0_18px_50px_-12px_rgba(4,31,108,0.35)] border border-gray-100 p-5 ${side}`}
    >
      <p className="text-[15px] font-semibold text-[#0F172A] mb-4">{title}</p>
      {children}
      <div className="grid grid-cols-[2fr_3fr] gap-3 mt-5">
        <button
          type="button"
          onClick={onReset}
          className="py-2.5 rounded-full border-2 border-[#0160B5] text-[#0160B5] text-sm font-semibold uppercase tracking-wide hover:bg-blue-50 cursor-pointer"
        >
          {t("se_hs_reset")}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="py-2.5 rounded-full bg-gradient-to-r from-[#041F6C] to-[#0160B5] text-white text-sm font-semibold uppercase tracking-wide shadow hover:shadow-md cursor-pointer"
        >
          {t("se_hs_done")}
        </button>
      </div>
    </div>
  );
}

/**
 * "Explore Cruise Holidays" — where to, travel month, nights and cruise. Each
 * part opens a list of choices (built from the cruises on the page, narrowed
 * by the other parts); Done keeps them, Apply searches.
 * applied: the search the results use. onApply(search) runs a new one.
 */
export default function CruiseHolidaySearch({ cruises, applied, onApply }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  // What the segments show (Done keeps a popover's picks here; Apply sends it)
  const [chosen, setChosen] = useState(applied);
  // The open popover and its picks so far (closing it any other way drops them)
  const [open, setOpen] = useState(null);
  const [draft, setDraft] = useState(EMPTY_HOLIDAY_SEARCH);
  const thisYear = Number(todayIso().slice(0, 4));
  const [year, setYear] = useState(thisYear);

  // A search cleared or changed outside the panel (e.g. "Clear search") shows here too
  const [lastApplied, setLastApplied] = useState(applied);
  if (lastApplied !== applied) {
    setLastApplied(applied);
    setChosen(applied);
  }

  // Options narrowed by everything else chosen — in the open popover, its draft
  const options = useMemo(() => holidayOptions(cruises, open ? draft : chosen), [cruises, open, draft, chosen]);
  const monthCounts = useMemo(() => new Map(options.months.map((o) => [o.value, o.count])), [options.months]);
  const years = useMemo(() => {
    const found = options.months.map((o) => Number(o.value.slice(0, 4))).filter(Boolean);
    return found.length ? [Math.min(thisYear, ...found), Math.max(thisYear, ...found)] : [thisYear, thisYear];
  }, [options.months, thisYear]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const openSegment = (facet) => {
    if (open === facet) { setOpen(null); return; }
    setDraft(chosen);
    if (facet === "months") {
      const first = [...chosen.months].sort()[0] || options.months.map((o) => o.value).sort()[0];
      setYear(first ? Number(first.slice(0, 4)) : thisYear);
    }
    setOpen(facet);
  };
  const toggle = (facet, value) => setDraft((prev) => ({
    ...prev,
    [facet]: prev[facet].includes(value) ? prev[facet].filter((v) => v !== value) : [...prev[facet], value],
  }));
  const done = () => { setChosen(draft); setOpen(null); };
  const reset = () => setDraft((prev) => ({ ...prev, [open]: [] }));

  const labelFor = {
    places: (v) => {
      const o = options.places.find((p) => p.value === v);
      return o ? (isAr && o.ar ? o.ar : o.en) : v;
    },
    months: (v) => `${monthName(v, isAr)} ${v.slice(0, 4)}`,
    nights: (v) => t("se_hs_nights_n", { count: v }),
    cruises: (v) => {
      const o = options.cruises.find((c) => c.value === v);
      return o ? (isAr && o.ar ? o.ar : o.en) : "";
    },
  };
  const summary = (facet) => {
    const list = chosen[facet];
    if (!list.length) return "";
    const first = labelFor[facet](facet === "months" ? [...list].sort()[0] : list[0]);
    return list.length > 1 ? `${first} +${list.length - 1}` : first;
  };

  const segments = [
    { facet: "places", icon: <MapPin size={18} />, label: t("se_hs_destination"), placeholder: t("se_hs_where"), title: t("se_hs_q_destination") },
    { facet: "months", icon: <CalendarDays size={18} />, label: t("se_hs_month"), placeholder: t("se_hs_month_ph"), title: t("se_hs_q_month") },
    { facet: "nights", icon: <MoonStar size={18} />, label: t("se_hs_nights"), placeholder: t("se_hs_nights_ph"), title: t("se_hs_q_nights") },
    { facet: "cruises", icon: <Ship size={18} />, label: t("se_hs_cruise"), placeholder: t("se_hs_cruise_ph"), title: t("se_hs_q_cruise") },
  ];
  const pending = JSON.stringify(chosen) !== JSON.stringify(applied);
  const today = todayIso().slice(0, 7);

  const body = (facet) => {
    if (facet === "months") {
      return (
        <>
          <div className="flex items-center justify-center gap-6 mb-4">
            <button type="button" onClick={() => setYear((y) => y - 1)} disabled={year <= years[0]}
              aria-label={t("se_hs_prev_year")}
              className="p-1.5 rounded-full text-[#0F172A] hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer">
              <ChevronLeft size={20} className="rtl:rotate-180" />
            </button>
            <span className="text-xl font-semibold text-[#0F172A] tabular-nums">{year}</span>
            <button type="button" onClick={() => setYear((y) => y + 1)} disabled={year >= years[1]}
              aria-label={t("se_hs_next_year")}
              className="p-1.5 rounded-full text-[#0F172A] hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer">
              <ChevronRight size={20} className="rtl:rotate-180" />
            </button>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {MONTHS.map((m) => {
              const ym = `${year}-${String(m).padStart(2, "0")}`;
              const past = ym < today && !pastDatesAllowed();
              const n = monthCounts.get(ym) || 0;
              return (
                <Chip key={ym} selected={draft.months.includes(ym)} disabled={past || n === 0} onClick={() => toggle("months", ym)}>
                  {monthName(ym, isAr)}
                </Chip>
              );
            })}
          </div>
          {options.months.length === 0 && <p className="text-xs text-gray-400 mt-3">{t("se_hs_none")}</p>}
        </>
      );
    }
    const list = options[facet];
    if (list.length === 0) return <p className="text-sm text-gray-400">{t("se_hs_none")}</p>;
    return (
      <div className={`flex flex-wrap gap-2 overflow-y-auto pr-1 ${facet === "places" ? "max-h-56" : "max-h-48"}`}>
        {list.map((o) => (
          <Chip key={o.value} selected={draft[facet].includes(o.value)} disabled={o.count === 0} onClick={() => toggle(facet, o.value)}>
            <span className={facet === "places" ? "capitalize" : facet === "cruises" ? "uppercase tracking-wide" : ""}>
              {labelFor[facet](o.value)}
            </span>
          </Chip>
        ))}
      </div>
    );
  };

  return (
    <div className="mb-8">
      <h1 className="text-center text-[22px] sm:text-3xl md:text-4xl font-bold text-[#0F172A] tracking-tight mb-5 flex items-center justify-center gap-2 sm:gap-3">
        <Anchor className="shrink-0 w-6 h-6 sm:w-7 sm:h-7 text-[#0160B5]" size={28} aria-hidden="true" />
        {/* ExploreIntro's title lands exactly here */}
        <span data-explore-title>{t("se_holiday_title")}</span>
      </h1>
      {/* Above the click-outside layer, so another segment opens in one click */}
      <div className={`relative bg-white rounded-2xl md:rounded-[28px] shadow-[0_10px_40px_-14px_rgba(4,31,108,0.25)] border border-gray-100 p-2 md:p-2.5 max-w-5xl mx-auto ${open ? "z-[35]" : ""}`}>
        {/* Phones: one per line (room for the icon and the whole text) ·
            tablets: 2 × 2 · lg up: one row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-1 lg:gap-0 items-stretch">
          {segments.map(({ facet, icon, label, placeholder, title }, i) => {
            const value = summary(facet);
            return (
              <div key={facet} className={`relative ${i > 0 ? "lg:border-s lg:border-gray-200" : ""}`}>
                <button
                  type="button"
                  onClick={() => openSegment(facet)}
                  aria-expanded={open === facet}
                  aria-haspopup="dialog"
                  className={`w-full h-full text-start rounded-xl md:rounded-2xl px-3.5 py-2.5 md:px-4 lg:px-5 md:py-3 flex items-center gap-2 lg:gap-2.5 transition cursor-pointer ${
                    open === facet ? "bg-[#EAF2FF]" : "hover:bg-gray-50"
                  }`}
                >
                  <span className="text-[#0160B5] shrink-0 flex" aria-hidden="true">{icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] md:text-xs font-medium text-gray-500">{label}</span>
                    <span className={`block truncate text-sm md:text-[15px] font-semibold ${value ? "text-[#0F172A]" : "text-gray-400"} ${value && facet === "places" ? "capitalize" : ""}`}>
                      {value || placeholder}
                    </span>
                  </span>
                  <ChevronDown size={18} className={`shrink-0 text-[#0F172A] transition-transform ${open === facet ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                {open === facet && (
                  <Popover side={POPOVER_SIDE[i]} title={title} onReset={reset} onDone={done}>
                    {body(facet)}
                  </Popover>
                )}
              </div>
            );
          })}
          <div className="sm:col-span-2 lg:col-span-1 lg:ps-2 flex">
            <button
              type="button"
              onClick={() => { setOpen(null); onApply(chosen); }}
              className={`w-full lg:w-auto lg:min-w-[132px] rounded-xl lg:rounded-full px-8 py-3 lg:py-0 bg-gradient-to-r from-[#041F6C] to-[#0160B5] text-white text-base font-semibold shadow-md hover:shadow-lg transition flex items-center justify-center gap-2 cursor-pointer ${
                pending ? "ring-4 ring-[#0160B5]/20" : ""
              }`}
            >
              <Search size={18} aria-hidden="true" />
              {t("se_hs_apply")}
            </button>
          </div>
        </div>
      </div>
      {holidaySearchCount(applied) > 0 && (
        <div className="max-w-5xl mx-auto mt-2 flex justify-end">
          <button
            type="button"
            onClick={() => { setChosen(EMPTY_HOLIDAY_SEARCH); onApply(EMPTY_HOLIDAY_SEARCH); }}
            className="text-xs font-semibold text-[#0160B5] hover:underline cursor-pointer"
          >
            {t("se_hs_clear")}
          </button>
        </div>
      )}
      {/* Click outside a popover closes it (its picks are dropped) */}
      {open && <div className="fixed inset-0 z-30" onClick={() => setOpen(null)} aria-hidden="true" />}
    </div>
  );
}
