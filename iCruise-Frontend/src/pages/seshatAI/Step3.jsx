import { useState, useRef, useEffect } from "react";
import { pastDatesAllowed } from "@/utils/appConfig";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import leftArrow from "../../assets/feature-left-arrow.png";
import rightArrow from "../../assets/feature-right-arrow.png";

const EN_MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const AR_MONTHS = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
const EN_DAYS = ["S","M","T","W","T","F","S"];
const AR_DAYS = ["ح","ن","ث","ر","خ","ج","س"];

const isoDay = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const getDaysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
const getFirstDay = (y, m) => new Date(y, m, 1).getDay();
const padTwo = (n) => String(n).padStart(2, "0");

// sailings: the sailings on sale for the chosen destination ({ date, end,
// cruise_name }) — marked on the calendar; a specific date must be one of
// them to go on. null: not known (nothing is marked or checked).
export default function Step3({ value = { type: "", date: null }, onChange, sailings = null }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const MONTHS = isAr ? AR_MONTHS : EN_MONTHS;
  const DAYS   = isAr ? AR_DAYS   : EN_DAYS;

  const OPTIONS = [
    { key: "specific", title: t("specific_date_opt"), desc: t("specific_date_desc") },
    { key: "flexible", title: t("flexible_dates_opt"), desc: t("flexible_dates_desc") },
  ];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const maxDate = new Date(today);
  maxDate.setFullYear(maxDate.getFullYear() + 1);

  const selected = value.type;
  const date = value.date;
  const setSelected = (title) => onChange({ ...value, type: title });
  const setDate = (d) => onChange({ ...value, date: d });

  const [showCal, setShowCal] = useState(false);
  const [calPos, setCalPos] = useState({ top: 0, left: 0, width: 0 });
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [calYear, setCalYear] = useState(today.getFullYear());

  const inputRef = useRef(null);
  const calRef = useRef(null);

  const isSpecific = selected === OPTIONS[0].title;

  // Days a cruise sets sail on, and what the picked date has
  const sailingsByDay = new Map();
  (sailings || []).forEach((s) => sailingsByDay.set(s.date, [...(sailingsByDay.get(s.date) || []), s]));
  const pickedIso = date ? isoDay(date.getFullYear(), date.getMonth(), date.getDate()) : "";
  const pickedSailings = pickedIso ? sailingsByDay.get(pickedIso) || [] : [];
  const fmtDay = (iso, opts = { day: "numeric", month: "short", year: "numeric" }) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(isAr ? "ar-EG" : "en-US", opts);
  };
  const cruiseNameOf = (s) => (isAr && s.cruise_name_ar ? s.cruise_name_ar : s.cruise_name);
  const pickSailing = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    setDate(new Date(y, m - 1, d));
    setCalMonth(m - 1);
    setCalYear(y);
  };

  const CAL_HEIGHT = 360; // approximate calendar height in px

  const updatePos = () => {
    if (!inputRef.current) return;
    const r = inputRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const top = spaceBelow < CAL_HEIGHT + 10
      ? Math.max(10, r.top - CAL_HEIGHT - 6)  // open upward
      : r.bottom + 6;                          // open downward (default)
    const calWidth = Math.max(r.width, 280);
    const left = Math.min(r.left, window.innerWidth - calWidth - 10); // keep on-screen on narrow phones
    setCalPos({ top, left: Math.max(10, left), width: r.width });
  };

  useEffect(() => {
    const handler = (e) => {
      if (!calRef.current?.contains(e.target) && !inputRef.current?.contains(e.target))
        setShowCal(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (!showCal) return;
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [showCal]);

  const atMaxMonth = calYear > maxDate.getFullYear() || (calYear === maxDate.getFullYear() && calMonth >= maxDate.getMonth());

  const prevMonth = () => calMonth === 0 ? (setCalMonth(11), setCalYear(y => y - 1)) : setCalMonth(m => m - 1);
  const nextMonth = () => {
    if (atMaxMonth) return;
    calMonth === 11 ? (setCalMonth(0), setCalYear(y => y + 1)) : setCalMonth(m => m + 1);
  };

  // Testing with past dates allowed: past sailing days can be picked too
  const isPast = (day) => !pastDatesAllowed() && new Date(calYear, calMonth, day) < today;
  const isTooFar = (day) => new Date(calYear, calMonth, day) > maxDate;
  const isSelected = (day) => date && date.getDate() === day && date.getMonth() === calMonth && date.getFullYear() === calYear;
  const formatDate = (d) => d ? `${padTwo(d.getDate())}/${padTwo(d.getMonth() + 1)}/${d.getFullYear()}` : null;

  const cells = [
    ...Array(getFirstDay(calYear, calMonth)).fill(null),
    ...Array.from({ length: getDaysInMonth(calYear, calMonth) }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <>
      <div className="w-full bg-white rounded-b-2xl px-4 pb-4">
        <div className={`w-full max-w-sm sm:max-w-md ${isAr ? "text-right" : "text-left"}`}>
          <h2 className="text-sm font-semibold pt-3 text-[#141414]">{t("step3_heading")}</h2>
          <p className="text-[11px] text-[#7A7A7A] mt-1">{t("step3_sub")}</p>

          <div className="mt-3 space-y-2">
            {OPTIONS.map((opt) => (
              <div key={opt.key}>
                <button
                  onClick={() => { setSelected(opt.title); setShowCal(false); }}
                  className={`w-full flex items-start gap-3 px-3 py-3 rounded-md border transition-all duration-200 ${isAr ? "text-right" : "text-left"}
                    ${selected === opt.title ? "bg-[#0160B514] border-[#2F80ED]" : "bg-white border-gray-300 hover:border-gray-400"}`}
                >
                  <div className={`w-4 h-4 mt-1 rounded-full border flex items-center justify-center shrink-0
                    ${selected === opt.title ? "border-[#2F80ED]" : "border-gray-400"}`}>
                    {selected === opt.title && <div className="w-2 h-2 bg-[#2F80ED] rounded-full" />}
                  </div>
                  <div>
                    <p className={`text-[12px] font-medium ${selected === opt.title ? "text-[#2563EB]" : "text-[#141414]"}`}>{opt.title}</p>
                    <p className="text-[10px] text-[#7A7A7A] mt-0.5">{opt.desc}</p>
                  </div>
                </button>

                {opt.key === "specific" && (
                  <div style={{
                    display: "grid",
                    gridTemplateRows: isSpecific ? "1fr" : "0fr",
                    opacity: isSpecific ? 1 : 0,
                    transition: "grid-template-rows 0.4s ease, opacity 0.35s ease",
                  }}>
                    <div className="overflow-hidden">
                      <div className="pt-3 pb-1 px-0.5">
                        <div className="flex items-center gap-1.5 mb-2">
                          <span className="w-4 h-4 shrink-0 flex items-center justify-center rounded-full bg-yellow-400 text-white text-[10px] font-bold">!</span>
                          <p className="text-[11px] font-semibold text-[#141414]">{t("future_dates_only")}</p>
                        </div>
                        <p className={`text-[11px] font-medium mb-1.5 ${isAr ? "text-right" : "text-left"}
                          ${(showCal || date) ? "text-[#2563EB]" : "text-[#141414]"}`}>
                          {t("choose_date_lbl")}
                        </p>
                        <button
                          ref={inputRef}
                          onClick={() => {
                            if (!date && sailings?.length) {
                              const [y, m] = sailings[0].date.split("-").map(Number);
                              setCalMonth(m - 1);
                              setCalYear(y);
                            }
                            updatePos();
                            setShowCal(v => !v);
                          }}
                          className={`w-full flex items-center gap-2 border rounded-lg px-3 py-2.5 transition-all duration-200 ${isAr ? "text-right" : "text-left"}
                            ${(showCal || date) ? "border-[#2F80ED] bg-[#EFF6FF]" : "border-gray-300 bg-[#F5F7FA]"}`}
                        >
                          <svg className={`w-4 h-4 shrink-0 ${(showCal || date) ? "text-[#2F80ED]" : "text-gray-400"}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <rect x="3" y="4" width="18" height="18" rx="2" strokeWidth="2"/>
                            <line x1="16" y1="2" x2="16" y2="6" strokeWidth="2"/>
                            <line x1="8" y1="2" x2="8" y2="6" strokeWidth="2"/>
                            <line x1="3" y1="10" x2="21" y2="10" strokeWidth="2"/>
                          </svg>
                          <span className={`text-[12px] ${date ? "text-[#2563EB] font-medium" : (showCal ? "text-[#2F80ED]" : "text-[#9CA3AF]")}`}>
                            {formatDate(date) ?? "DD/MM/YYYY"}
                          </span>
                        </button>

                        {/* Does a cruise sail on the picked date? */}
                        {sailings && sailings.length === 0 && (
                          <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 text-[11px] text-amber-800">
                            {isAr
                              ? "لا توجد رحلات قادمة لهذه الوجهة حاليًا. اختر \"مواعيدي مرنة\" أو ارجع واختر وجهة أخرى."
                              : "No upcoming sailings to this destination yet. Choose “My dates are flexible”, or go back and pick another destination."}
                          </p>
                        )}
                        {sailings && pickedIso && pickedSailings.length > 0 && (
                          <p className="mt-2 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-2 text-[11px] text-emerald-800">
                            ✓ {pickedSailings.map(cruiseNameOf).join(", ")} {isAr ? "تبحر في هذا التاريخ" : "sails on this date"}
                            {" "}({fmtDay(pickedSailings[0].date, { day: "numeric", month: "short" })} → {fmtDay(pickedSailings[0].end)})
                          </p>
                        )}
                        {sailings && sailings.length > 0 && pickedIso && pickedSailings.length === 0 && (
                          <p className="mt-2 rounded-lg bg-red-50 border border-red-200 px-2.5 py-2 text-[11px] font-medium text-red-700">
                            {isAr
                              ? `لا توجد رحلة تبحر في ${fmtDay(pickedIso)}. اختر تاريخًا آخر من التواريخ أدناه.`
                              : `No sailing on ${fmtDay(pickedIso)} — this date isn't available. Choose another date below.`}
                          </p>
                        )}
                        {sailings && sailings.length > 0 && (
                          <div className="mt-2">
                            <p className="text-[10px] font-semibold text-[#7A7A7A] mb-1">
                              {isAr ? "تواريخ الإبحار المتاحة" : "Available sailing dates"}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {sailings.slice(0, 8).map((s) => (
                                <button
                                  key={`${s.date}-${s.cruise_id}`}
                                  type="button"
                                  onClick={() => pickSailing(s.date)}
                                  className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                                    s.date === pickedIso
                                      ? "border-[#2F80ED] bg-[#2F80ED] text-white"
                                      : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
                                >
                                  {fmtDay(s.date, { day: "numeric", month: "short" })} · {cruiseNameOf(s)}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {createPortal(
        <div
          ref={calRef}
          style={{
            position: "fixed",
            top: calPos.top, left: calPos.left, width: Math.max(calPos.width, 280),
            zIndex: 99999,
            pointerEvents: showCal && isSpecific ? "auto" : "none",
            opacity: showCal && isSpecific ? 1 : 0,
            transform: showCal && isSpecific ? "translateY(0) scale(1)" : "translateY(-8px) scale(0.97)",
            transition: "opacity 0.22s ease, transform 0.22s ease",
          }}
        >
          {/* Calendar card */}
          <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.18)] border border-gray-100 overflow-hidden">

            {/* Header — gradient bar */}
            <div className="bg-gradient-to-r from-[#2F80ED] to-[#1a6fd4] px-4 py-3">
              <div className="flex items-center justify-between">
                <button
                  onClick={prevMonth}
                  className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/35 flex items-center justify-center transition"
                >
                  <img src={leftArrow} alt="prev" className="w-4 h-4 brightness-[10]" />
                </button>
                <span className="text-[14px] font-bold text-white tracking-wide">
                  {MONTHS[calMonth]} {calYear}
                </span>
                <button
                  onClick={nextMonth}
                  disabled={atMaxMonth}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition ${atMaxMonth ? "opacity-30 cursor-not-allowed" : "bg-white/20 hover:bg-white/35"}`}
                >
                  <img src={rightArrow} alt="next" className="w-4 h-4 brightness-[10]" />
                </button>
              </div>

              {/* Day-of-week labels inside header */}
              <div className="grid grid-cols-7 mt-3">
                {DAYS.map((d, i) => (
                  <div key={i} className="text-center text-[10px] font-semibold text-white/70">{d}</div>
                ))}
              </div>
            </div>

            {/* Day grid */}
            <div className="px-3 pt-2 pb-3">
              <div className="grid grid-cols-7 gap-y-1">
                {cells.map((day, i) => {
                  if (!day) return <div key={i} />;
                  const past    = isPast(day);
                  const tooFar  = isTooFar(day);
                  const sel     = isSelected(day);
                  const isToday = new Date(calYear, calMonth, day).toDateString() === new Date().toDateString();
                  const col     = i % 7; // 0=Sun, 6=Sat
                  const weekend = col === 0 || col === 6;
                  const sails   = !past && !tooFar && sailingsByDay.has(isoDay(calYear, calMonth, day));

                  return (
                    <button
                      key={i}
                      disabled={past || tooFar}
                      onClick={() => !past && !tooFar && setDate(new Date(calYear, calMonth, day))}
                      title={sails ? (sailingsByDay.get(isoDay(calYear, calMonth, day)) || []).map(cruiseNameOf).join(", ") : undefined}
                      className={`
                        relative mx-auto w-8 h-8 flex items-center justify-center rounded-full text-[12px] font-medium transition-all
                        ${past || tooFar
                          ? "text-gray-300 cursor-not-allowed"
                          : sel
                            ? "bg-[#2F80ED] text-white shadow-md scale-110 font-bold"
                            : sails
                              ? "bg-emerald-50 text-emerald-800 font-bold ring-2 ring-emerald-400/70 hover:bg-emerald-100"
                              : isToday
                                ? "bg-[#EFF6FF] text-[#2F80ED] font-bold ring-2 ring-[#2F80ED]/40"
                                : weekend
                                  ? "text-[#2F80ED]/70 hover:bg-[#EFF6FF] hover:text-[#2F80ED]"
                                  : "text-[#333] hover:bg-[#EFF6FF] hover:text-[#2F80ED]"}
                      `}
                    >
                      {padTwo(day)}
                      {sails && <span className="absolute -bottom-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="mt-3 flex justify-between items-center border-t border-gray-100 pt-2.5">
                <button
                  onClick={() => { setDate(null); setShowCal(false); }}
                  className="text-[11px] text-gray-400 hover:text-red-500 transition font-medium"
                >
                  {isAr ? "مسح" : "Clear"}
                </button>
                <button
                  onClick={() => { if (date) setShowCal(false); }}
                  className={`px-5 py-1.5 rounded-lg text-[12px] font-semibold transition-all
                    ${date ? "bg-[#2F80ED] text-white hover:bg-[#1a6fd4] shadow-sm" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}
                >
                  {t("done_btn")}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
