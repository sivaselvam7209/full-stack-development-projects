import { useTranslation } from "react-i18next";
import { CalendarClock, CalendarDays, Lock, Ship } from "lucide-react";
import { bookingClosesOn, daysBetween, formatDay, sailingStatus } from "@/utils/sailingDates";

/** "Oct 23, 2026 → Oct 26, 2026" under a cruise's name. */
export function SailingDatesLine({ cruise, className = "" }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const start = cruise?.sailing_start_date;
  if (!start) {
    return (
      <p className={`flex items-center gap-1.5 text-xs text-gray-400 ${className}`}>
        <CalendarDays size={13} aria-hidden="true" /> {t("se_dates_tba")}
      </p>
    );
  }
  return (
    <p className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-[#5E6282] ${className}`}>
      <CalendarDays size={14} className="text-[#0160B5] shrink-0" aria-hidden="true" />
      <span className="whitespace-nowrap">{formatDay(start, isAr)}</span>
      <span className="text-[#0160B5] font-semibold rtl:rotate-180" aria-hidden="true">⟶</span>
      <span className="sr-only">{t("se_to")}</span>
      <span className="whitespace-nowrap">{formatDay(cruise.sailing_end_date, isAr)}</span>
    </p>
  );
}

/** "Ports: Mumbai • Goa • Mumbai" — every port of call in sailing order. */
export function PortsLine({ cruise, className = "" }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const en = Array.isArray(cruise?.ports) ? cruise.ports : [];
  const ar = Array.isArray(cruise?.ports_ar) && cruise.ports_ar.length === en.length ? cruise.ports_ar : [];
  const ports = isAr && ar.length ? ar : en;
  const list = ports.length ? ports : [isAr ? cruise?.location_ar || cruise?.location : cruise?.location].filter(Boolean);
  if (!list.length) return null;
  return (
    <p className={`text-[13px] text-[#1E293B] leading-snug ${className}`}>
      <span className="font-semibold">{t("se_ports_lbl")}</span>{" "}
      <span className="text-[#475569]">{list.join(" • ")}</span>
    </p>
  );
}

/** Why a cruise can't be booked right now (booking closed, sailing now, sailed, no dates) — or nothing. */
export function SailingClosedNote({ cruise, compact = false }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const status = sailingStatus(cruise);
  if (status === "upcoming") return null;
  const closed = status === "booking_closed";
  const text = {
    booking_closed: compact ? t("se_booking_closed") : t("se_booking_closed_long", {
      closed: formatDay(bookingClosesOn(cruise), isAr),
      start: formatDay(cruise?.sailing_start_date, isAr),
      count: Number(cruise?.booking_close_days) || 1,
    }),
    sailing_now: compact ? t("se_sailing_now_closed") : t("se_sailing_now_long"),
    sailed: t("se_sailed"),
    unscheduled: compact ? t("se_dates_tba") : t("se_dates_tba_long"),
  }[status];
  if (compact) {
    const now = status === "sailing_now";
    const tone = closed ? "bg-rose-50 text-rose-700 ring-rose-200" : now ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200";
    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${tone}`}>
        {closed
          ? <Lock size={11} aria-hidden="true" />
          : <span className={`w-1.5 h-1.5 rounded-full ${now ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} aria-hidden="true" />}
        {text}
      </span>
    );
  }
  if (closed) {
    return (
      <div role="status" className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5 mb-3">
        <Lock size={15} className="text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-rose-800">{t("se_booking_closed")}</p>
          <p className="text-xs text-rose-700 mt-0.5">{text}</p>
        </div>
      </div>
    );
  }
  return (
    <div role="status" className="flex items-start gap-2 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2.5 mb-3">
      <svg className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      <p className="text-xs text-amber-800 font-medium">{text}</p>
    </div>
  );
}

/** Start sailing → return sailing, as two date tiles with the nights between. */
export function SailingDatesPanel({ cruise, className = "", showTitle = true }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const start = cruise?.sailing_start_date;
  const end = cruise?.sailing_end_date;
  if (!start) return null;
  const nights = Math.max(0, daysBetween(start, end) ?? 0);
  const tile = (label, iso, alignEnd) => (
    <div className={`min-w-0 ${alignEnd ? "text-end" : ""}`}>
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-gray-400">{label}</p>
      <p className="text-[15px] font-bold text-[#0F172A] leading-tight mt-1">
        {formatDay(iso, isAr, { weekday: "short", day: "numeric", month: "short" })}
      </p>
      <p className="text-xs text-gray-500">{formatDay(iso, isAr, { year: "numeric" })}</p>
    </div>
  );
  return (
    <div className={`rounded-xl border border-blue-100 bg-[#F5F9FF] p-4 ${className}`}>
      {showTitle && (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#0160B5] mb-3">
          <CalendarDays size={14} aria-hidden="true" /> {t("se_sailing_dates")}
        </p>
      )}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {tile(t("se_start_sailing"), start, false)}
        <div className="flex flex-col items-center gap-1 text-[#0160B5]">
          <span className="w-8 h-8 rounded-full bg-white shadow-sm flex items-center justify-center">
            <Ship size={15} aria-hidden="true" />
          </span>
          <span className="text-[10px] font-semibold whitespace-nowrap">{t("se_hs_nights_n", { count: nights })}</span>
        </div>
        {tile(t("se_return_sailing"), end, true)}
      </div>
      <BookingCloseLine cruise={cruise} className="mt-3" />
    </div>
  );
}

/** "Booking closes on Mon, Nov 30, 2026" for the sailing on sale, "Booking closed on …" once it has closed. */
export function BookingCloseLine({ cruise, className = "" }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const status = sailingStatus(cruise);
  if (status !== "upcoming" && status !== "booking_closed") return null;
  const day = formatDay(bookingClosesOn(cruise), isAr, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const closed = status === "booking_closed";
  return (
    <div className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ring-1 ${
      closed ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-white text-[#0160B5] ring-blue-100"} ${className}`}>
      {closed ? <Lock size={14} className="shrink-0" aria-hidden="true" /> : <CalendarClock size={15} className="shrink-0" aria-hidden="true" />}
      <span>{closed ? t("se_booking_closed_on", { date: day }) : t("se_book_by", { date: day })}</span>
    </div>
  );
}
