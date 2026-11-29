import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

// A native <input type="date"> renders its calendar popup via the OS/browser —
// that UI is entirely outside the page's control, so it always shows in the
// browser's own language regardless of the site's selected language. This
// component replaces it with a fully custom calendar we render ourselves, so
// month/day names actually follow the traveler's selected language.

const MONTHS_EN = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const MONTHS_AR = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
const DAYS_EN   = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const DAYS_AR   = ["أحد","إثنين","ثلاثاء","أربعاء","خميس","جمعة","سبت"];

const pad2 = (n) => String(n).padStart(2, "0");
const toIso = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
const parseIso = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return { y, m: m - 1, d };
};

export default function ArabicDatePicker({ value, onChange, min, placeholder, className = "" }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const months = isAr ? MONTHS_AR : MONTHS_EN;
  const days   = isAr ? DAYS_AR   : DAYS_EN;

  const selected = parseIso(value);
  const minParsed = parseIso(min);
  const today = new Date();

  const [open, setOpen] = useState(false);
  // Month and year live in one state object updated atomically — setting them
  // via two separate setState calls (setViewY nested inside setViewM's updater)
  // let React 18 StrictMode's double-invocation of that updater double-apply
  // the nested setViewY too, so the year jumped by 2 instead of 1 on every
  // month change that crossed a year boundary.
  const [view, setView] = useState({ y: selected?.y ?? today.getFullYear(), m: selected?.m ?? today.getMonth() });
  const { y: viewY, m: viewM } = view;
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  const openPicker = () => {
    if (selected) setView({ y: selected.y, m: selected.m });
    setOpen((p) => !p);
  };

  const goPrevMonth = () => setView(({ y, m }) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }));
  const goNextMonth = () => setView(({ y, m }) => (m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }));

  const isBeforeMin = (y, m, d) => {
    if (!minParsed) return false;
    if (y !== minParsed.y) return y < minParsed.y;
    if (m !== minParsed.m) return m < minParsed.m;
    return d < minParsed.d;
  };

  const pick = (d) => {
    if (isBeforeMin(viewY, viewM, d)) return;
    onChange(toIso(viewY, viewM, d));
    setOpen(false);
  };

  const displayText = selected
    ? `${selected.d} ${months[selected.m]} ${selected.y}`
    : (placeholder ?? "");

  const firstOfMonth = new Date(viewY, viewM, 1);
  const startWeekday = firstOfMonth.getDay(); // 0=Sun
  const daysInMonth  = new Date(viewY, viewM + 1, 0).getDate();
  const cells = [
    ...Array.from({ length: startWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div className="relative" ref={rootRef} dir={isAr ? "rtl" : "ltr"}>
      <button
        type="button"
        onClick={openPicker}
        className={`${className} flex items-center justify-between gap-2 text-left ${isAr ? "text-right" : ""}`}
      >
        <span className={selected ? "" : "text-gray-500"}>{displayText || t("adp_select_date")}</span>
        <Calendar size={16} className="text-gray-500 shrink-0" />
      </button>

      {open && (
        <div
          className="absolute z-50 mt-2 w-[280px] max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-gray-200 p-3"
          style={{ [isAr ? "right" : "left"]: 0, [isAr ? "left" : "right"]: "auto" }}
        >
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={isAr ? goNextMonth : goPrevMonth} className="p-1 rounded hover:bg-gray-100 text-gray-600">
              <ChevronLeft size={18} />
            </button>
            <span className="text-sm font-semibold text-[#1E293B]">{months[viewM]} {viewY}</span>
            <button type="button" onClick={isAr ? goPrevMonth : goNextMonth} className="p-1 rounded hover:bg-gray-100 text-gray-600">
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {days.map((d, i) => (
              <div key={i} className="text-[11px] text-gray-400 text-center font-medium py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) => {
              if (d === null) return <div key={i} />;
              const disabled = isBeforeMin(viewY, viewM, d);
              const isSelected = selected && selected.y === viewY && selected.m === viewM && selected.d === d;
              return (
                <button
                  type="button"
                  key={i}
                  disabled={disabled}
                  onClick={() => pick(d)}
                  className={`text-sm rounded-lg py-1.5 transition ${
                    isSelected ? "bg-[#3869EB] text-white font-semibold"
                    : disabled ? "text-gray-300 cursor-not-allowed"
                    : "text-[#1E293B] hover:bg-blue-50"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
