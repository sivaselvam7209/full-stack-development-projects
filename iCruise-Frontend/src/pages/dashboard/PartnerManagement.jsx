import { useEffect, useState, useRef, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Plus, Search, X, ChevronLeft, ChevronRight, ChevronDown, ShieldOff, AlertTriangle, LogIn, LayoutDashboard, Ban, Eye } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import { motion, AnimatePresence } from "framer-motion";
import Confetti from "react-confetti";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import PickDateIcon from "@/assets/pickDate.png";
import ThumbsUpImg from "@/assets/LoginThumbs.png";
import AddCommission from "@/pages/bookings/AddCommission";
import CruiseRequestDetails from "@/components/CruiseRequestDetails";
import PartnerCruisesModal from "./PartnerCruisesModal";
import PartnerAccountDetails from "./PartnerAccountDetails";
import PartnerPayouts from "./PartnerPayouts";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";
import { EMAIL_DOMAIN_ERROR, isAllowedEmailDomain } from "@/utils/emailDomains";
import { formatRange } from "@/utils/sailingDates";

/* ── CONSTANTS & HELPERS ── */
const BASE = import.meta.env.VITE_API_BASE_URL || "";

const MONTHS         = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS           = ["S","M","T","W","T","F","S"];
const STATUS_OPTIONS = ["All", "Active", "Suspended"];

const getDaysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
const getFirstDay    = (y, m) => new Date(y, m, 1).getDay();
const padTwo         = (n)    => String(n).padStart(2, "0");
const formatDate     = (d)    => d ? `${padTwo(d.getDate())}/${padTwo(d.getMonth()+1)}/${d.getFullYear()}` : null;
const getToday       = ()     => { const t = new Date(); t.setHours(0,0,0,0); return t; };

/* ── FORM VALIDATION (same rules as the signup form) ── */
const validateLettersOnly = (val, label) => {
  const trimmed = val.trim();
  if (!trimmed) return `${label} is required`;
  if (!/^[a-zA-Z\s]+$/.test(val)) return `${label} can only contain letters`;
  if (trimmed.length < 3 || trimmed.length > 50) return `${label} must be 3 - 50 characters`;
  const lower = val.toLowerCase().replace(/\s+/g, "");
  for (let i = 0; i <= lower.length - 3; i++) {
    if (lower[i] === lower[i + 1] && lower[i + 1] === lower[i + 2]) {
      return `${label} cannot contain repeated letters (e.g. "aaa")`;
    }
  }
  for (let i = 0; i <= lower.length - 4; i++) {
    let asc = true, desc = true;
    for (let j = i; j < i + 3; j++) {
      if (lower.charCodeAt(j + 1) !== lower.charCodeAt(j) + 1) asc = false;
      if (lower.charCodeAt(j + 1) !== lower.charCodeAt(j) - 1) desc = false;
    }
    if (asc || desc) return `${label} cannot contain sequential letters (e.g. "abcdef")`;
  }
  return "";
};

// Same email providers as traveler signup. When editing, the partner's saved
// address is left alone unless it's changed.
const validatePartnerEmail = (val, savedEmail = "") => {
  if (!val.trim()) return "Email is required";
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(val.trim())) return "Enter a valid email address";
  const unchanged = savedEmail && val.trim().toLowerCase() === savedEmail.trim().toLowerCase();
  if (!unchanged && !isAllowedEmailDomain(val)) return EMAIL_DOMAIN_ERROR;
  return "";
};

// Partner name / company name / email must each be unique across all partners.
// excludeId lets editing a partner skip flagging itself as a duplicate of itself.
const isDuplicatePartnerField = (key, val, existingPartners, excludeId) => {
  const v = (val || "").trim().toLowerCase();
  if (!v) return false;
  return existingPartners.some((p) => p.id !== excludeId && (p[key] || "").trim().toLowerCase() === v);
};

/* ── CUSTOM CHECKBOX ── */
function CustomCheckbox({ checked, onChange }) {
  return (
    <div
      role="checkbox"
      aria-checked={checked}
      tabIndex={0}
      onClick={() => onChange(!checked)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") { e.preventDefault(); onChange(!checked); }
      }}
      className={`w-4 h-4 shrink-0 rounded cursor-pointer border-2 flex items-center justify-center transition-colors focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:ring-offset-1 ${
        checked ? "border-[#2563EB] bg-white" : "border-[#333333] bg-white"
      }`}
    >
      {checked && (
        <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
          <path d="M1 4L3.5 6.5L9 1" stroke="#2563EB" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}

/* ── DATE PICKER HOOK ── */
function useDatePicker() {
  const today = getToday();
  const [date,     setDate]     = useState(null);
  const [showCal,  setShowCal]  = useState(false);
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [calYear,  setCalYear]  = useState(today.getFullYear());
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (!wrapperRef.current?.contains(e.target)) setShowCal(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const prevMonth  = () => calMonth === 0  ? (setCalMonth(11), setCalYear(y => y - 1)) : setCalMonth(m => m - 1);
  const nextMonth  = () => calMonth === 11 ? (setCalMonth(0),  setCalYear(y => y + 1)) : setCalMonth(m => m + 1);
  const isPast     = (day) => new Date(calYear, calMonth, day) < today;
  const isSelected = (day) => !!date && date.getDate() === day && date.getMonth() === calMonth && date.getFullYear() === calYear;
  const toggle     = () => setShowCal(v => !v);
  const onSelect   = (day) => setDate(new Date(calYear, calMonth, day));
  const onDone     = () => { if (date) setShowCal(false); };
  const reset      = () => { setDate(null); setShowCal(false); setCalMonth(today.getMonth()); setCalYear(today.getFullYear()); };

  return { date, showCal, calMonth, calYear, wrapperRef, prevMonth, nextMonth, isPast, isSelected, toggle, onSelect, onDone, reset };
}

/* ── INLINE CALENDAR ── */
function InlineCalendar({ calMonth, calYear, date, onPrev, onNext, isPast, isSelected, onSelect, onDone }) {
  const cells = [
    ...Array(getFirstDay(calYear, calMonth)).fill(null),
    ...Array.from({ length: getDaysInMonth(calYear, calMonth) }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="bg-white rounded-xl shadow-xl border border-gray-200 px-3 pt-3 pb-2 w-[260px]">
      <div className="flex items-center justify-between mb-3">
        <button onClick={onPrev} className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-gray-100 transition-all">
          <ChevronLeft size={16} className="text-gray-600" />
        </button>
        <span className="text-[13px] font-semibold text-[#141414]">{MONTHS[calMonth]}, {calYear}</span>
        <button onClick={onNext} className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-gray-100 transition-all">
          <ChevronRight size={16} className="text-gray-600" />
        </button>
      </div>

      <div className="grid grid-cols-7 mb-2">
        {DAYS.map((d, i) => (
          <div key={i} className="text-center text-[10px] font-semibold text-[#9CA3AF]">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {cells.map((day, i) => {
          if (!day) return <div key={i} />;
          const past = isPast(day);
          const sel  = isSelected(day);
          return (
            <button
              key={i}
              disabled={past}
              onClick={() => !past && onSelect(day)}
              className={`mx-auto w-7 h-7 flex items-center justify-center rounded-md text-[11px] font-medium transition-all ${
                past ? "text-gray-300 cursor-not-allowed"
                  : sel ? "bg-[#2F80ED] text-white shadow-sm shadow-blue-200 scale-105"
                       : "text-[#333333] hover:bg-[#EFF6FF] hover:text-[#2F80ED] active:scale-95"
              }`}
            >
              {padTwo(day)}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex justify-end">
        <button
          onClick={onDone}
          className={`px-4 py-1 rounded-lg text-[11px] font-semibold transition-all ${
            date ? "bg-[#2F80ED] text-white hover:bg-[#1a6fd4]" : "bg-gray-100 text-gray-400 cursor-not-allowed"
          }`}
        >
          Done
        </button>
      </div>
    </div>
  );
}

/* ── DATE PICKER INPUT ── */
function DatePicker({ picker, label, minDate }) {
  // "To Date" passes the selected "From Date" as minDate so it can't be set earlier than it.
  const isDisabled = (day) => {
    if (picker.isPast(day)) return true;
    if (minDate && new Date(picker.calYear, picker.calMonth, day) < minDate) return true;
    return false;
  };

  return (
    <div className="relative flex flex-col w-[225px]" ref={picker.wrapperRef}>
      <p className="text-[16px] font-medium text-[#141414] mb-3">{label}</p>
      <button
        onClick={picker.toggle}
        className="w-[225px] h-[50px] flex items-center justify-between px-4 border-2 border-[#333333] rounded-xl bg-white text-left transition-all hover:border-[#2563EB]"
      >
        <div className="flex items-center gap-3">
          <img src={PickDateIcon} alt="Pick Date" className="w-6 h-6 object-contain shrink-0" />
          <span className="text-[15px] font-medium text-[#141414]">
            {formatDate(picker.date) ?? "Pick Date"}
          </span>
        </div>
        <ChevronDown size={20} strokeWidth={2} className="text-[#333333]" />
      </button>

      {picker.showCal && (
        <div className="absolute top-full left-0 mt-2 z-50">
          <InlineCalendar
            calMonth={picker.calMonth}
            calYear={picker.calYear}
            date={picker.date}
            onPrev={picker.prevMonth}
            onNext={picker.nextMonth}
            isPast={isDisabled}
            isSelected={picker.isSelected}
            onSelect={picker.onSelect}
            onDone={picker.onDone}
          />
        </div>
      )}
    </div>
  );
}

/* ── CELEBRATION ILLUSTRATION ── */
function CelebrationThumbsUp() {
  return (
    <div className="relative flex items-center justify-center w-44 h-44 mx-auto overflow-visible">
      <motion.img
        src={ThumbsUpImg}
        alt="Thumbs up"
        className="relative z-20 w-20 h-20 object-contain"
        initial={{ scale: 0, rotate: -20 }}
        animate={{ scale: 1, rotate: 0, y: [0, -6, 0] }}
        transition={{
          scale:  { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
          rotate: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
          y:      { duration: 1.4, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut", delay: 0.8 },
        }}
      />
    </div>
  );
}

/* ── SUCCESS MODAL ── */
function SuccessModal({ open, isEdit, isSuspend, onClose }) {
  const message = isSuspend
    ? "You have Suspended partner successfully"
    : isEdit
    ? "You have updated partner successfully"
    : "You have added new partner successfully";

  return (
    <AnimatePresence>
      {open && (
        <>
          <Confetti numberOfPieces={220} recycle={false} gravity={0.18} />
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.75, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.75, opacity: 0, y: 20 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="relative w-full max-w-[580px] max-h-[90vh] overflow-y-auto rounded-3xl bg-white px-6 sm:px-12 py-8 sm:py-10 shadow-2xl"
            >
              <button
                onClick={onClose}
                className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-red-100 hover:bg-red-200 transition-colors"
              >
                <X size={16} className="text-red-500" />
              </button>

              <h2 className="text-[28px] font-bold text-gray-900 mb-1">Congratulations!</h2>
              <p className="text-[15px] text-gray-500 mb-6">{message}</p>

              <div className="text-center">
                <CelebrationThumbsUp />
                <p className="text-[17px] font-medium text-gray-800 mt-6">
                  Visit Admin Dashboard for further Information
                </p>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}

/* ── PARTNER MODAL ── */
const EMPTY_FORM = { partnerName: "", companyName: "", email: "", enableAccess: false, status: "Active", access: "Enabled" };

// What the search looks in — also what it suggests while typing
const PARTNER_SEARCH_FIELDS = [
  { kind: "Partner", get: (r) => r.partnerName },
  { kind: "Company", get: (r) => r.companyName },
  { kind: "Email", get: (r) => r.email },
];

function PartnerModal({ open, setOpen, editData, onSave, existingPartners = [] }) {
  const [form,        setForm]        = useState(EMPTY_FORM);
  const [suspendMode, setSuspendMode] = useState("notice");
  const [showSuccess, setShowSuccess] = useState(false);
  const [isSuspendSave, setIsSuspendSave] = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState("");
  const [fieldErrors, setFieldErrors] = useState({ partnerName: "", companyName: "", email: "" });
  const [dateRangeError, setDateRangeError] = useState("");
  const [accessError, setAccessError] = useState("");
  const [suspendConfirmOpen, setSuspendConfirmOpen] = useState(false);

  const fromPicker = useDatePicker();
  const toPicker   = useDatePicker();

  // Sync form when modal opens or editData changes
  useEffect(() => {
    if (!open) return;
    setForm(
      editData
        ? {
            partnerName: editData.partnerName || "",
            companyName: editData.companyName || "",
            email: editData.email || "",
            // A suspended partner can't have access enabled, even if stale data says so.
            enableAccess: editData.status === "Suspended" ? false : editData.access === "Enabled",
            status: editData.status || "Active",
            access: editData.access || "Enabled",
          }
        : EMPTY_FORM
    );
    setSuspendMode("notice");
    setError("");
    setFieldErrors({ partnerName: "", companyName: "", email: "" });
    setDateRangeError("");
    setAccessError("");
    setSuspendConfirmOpen(false);
    fromPicker.reset();
    toPicker.reset();
  }, [editData, open]);

  // "To Date" can't stay earlier than a newly-picked "From Date" — clear it if so.
  useEffect(() => {
    if (fromPicker.date && toPicker.date && toPicker.date < fromPicker.date) {
      toPicker.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromPicker.date]);

  const isSuspended = form.status === "Suspended";

  // Both dates are required once "Choose Period" is selected — checked live as
  // the admin picks (or fails to pick) each one, not just on Save.
  useEffect(() => {
    if (!isSuspended || suspendMode !== "period") {
      setDateRangeError("");
      return;
    }
    if (!fromPicker.date && !toPicker.date) {
      setDateRangeError("Please select both From Date and To Date");
    } else if (!fromPicker.date) {
      setDateRangeError("Please select a From Date");
    } else if (!toPicker.date) {
      setDateRangeError("Please select a To Date");
    } else {
      setDateRangeError("");
    }
  }, [isSuspended, suspendMode, fromPicker.date, toPicker.date]);

  // A suspended partner can never have access enabled — checked live in case
  // it somehow ends up re-checked after suspending.
  useEffect(() => {
    setAccessError(isSuspended && form.enableAccess ? "Access must be disabled while the partner is suspended" : "");
  }, [isSuspended, form.enableAccess]);

  if (!open) return null;

  const handleStatusChange = (s) => {
    // Suspending a partner always revokes access — auto-uncheck it.
    setForm(f => ({ ...f, status: s, enableAccess: s === "Suspended" ? false : f.enableAccess }));
    setSuspendMode("notice");
    fromPicker.reset();
    toPicker.reset();
  };

  const validateField = (key, val, label) => {
    let err = key === "email" ? validatePartnerEmail(val, editData?.email) : validateLettersOnly(val, label);
    if (!err && isDuplicatePartnerField(key, val, existingPartners, editData?.id)) {
      err = key === "email" ? "This email is already used by another partner" : `${label} is already in use by another partner`;
    }
    return err;
  };

  const handleSave = async () => {
    const nameErr    = validateField("partnerName", form.partnerName, "Partner Name");
    const companyErr = validateField("companyName", form.companyName, "Company Name");
    const emailErr   = validateField("email", form.email, "Email");
    setFieldErrors({ partnerName: nameErr, companyName: companyErr, email: emailErr });
    if (nameErr || companyErr || emailErr) return;

    if (isSuspended && suspendMode === "period" && (!fromPicker.date || !toPicker.date)) {
      return; // dateRangeError is already showing the specific message live
    }

    if (isSuspended && form.enableAccess) {
      return; // accessError is already showing the message live
    }

    // If suspending, show confirmation popup before saving
    if (isSuspended) {
      setSuspendConfirmOpen(true);
      return;
    }

    await doActualSave();
  };

  const doActualSave = async () => {
    setError("");
    setSaving(true);
    try {
      // Suspension end date: only when suspending with a chosen period; the "Until
      // Further Notice" mode (or not suspended) sends null = indefinite/cleared.
      const suspendedUntil =
        isSuspended && suspendMode === "period" && toPicker.date
          ? `${toPicker.date.getFullYear()}-${String(toPicker.date.getMonth() + 1).padStart(2, "0")}-${String(toPicker.date.getDate()).padStart(2, "0")}`
          : null;
      await onSave({ ...form, access: form.enableAccess ? "Enabled" : "Disabled", suspended_until: suspendedUntil });
      setIsSuspendSave(form.status === "Suspended");
      setShowSuccess(true);
    } catch (e) {
      setError(e.message || "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSuccessClose = () => {
    setShowSuccess(false);
    setOpen(false);
  };

  return (
    <>
      {/* Backdrop + Modal */}
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
        <div className="bg-white w-full max-w-[900px] max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-8 shadow-xl relative my-auto">

          {/* Close */}
          <button onClick={() => setOpen(false)} className="absolute right-6 top-6 text-gray-500 hover:text-gray-800 cursor-pointer">
            <X size={20} />
          </button>

          {/* Title */}
          <h2 className="text-xl font-semibold mb-6 text-[#141414]">
            {editData ? "Edit Partner" : "Add New Partner"}
          </h2>

          {/* Row 1 — Partner Name + Company Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {[
              { label: "Partner Name", key: "partnerName" },
              { label: "Company Name", key: "companyName" },
            ].map(({ label, key }) => (
              <div key={key}>
                <label className="text-sm font-medium text-[#141414]">{label}</label>
                <input
                  value={form[key]}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm(f => ({ ...f, [key]: val }));
                    setFieldErrors(fe => ({ ...fe, [key]: validateField(key, val, label) }));
                  }}
                  className="w-full border rounded-lg p-2 mt-1 bg-[#F8F8F8] outline-none focus:border-blue-400 text-[#030229] text-sm"
                />
                {fieldErrors[key] && <p className="mt-1 text-xs text-red-500">{fieldErrors[key]}</p>}
              </div>
            ))}
          </div>

          {/* Row 2 — Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-6">
            <div>
              <label className="text-sm font-medium text-[#141414]">Email Address</label>
              <input
                value={form.email}
                maxLength={100}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm(f => ({ ...f, email: val }));
                  setFieldErrors(fe => ({ ...fe, email: validateField("email", val, "Email") }));
                }}
                className="w-full border rounded-lg p-2 mt-1 bg-[#F8F8F8] outline-none focus:border-blue-400 text-[#030229] text-sm"
              />
              {fieldErrors.email && <p className="mt-1 text-xs text-red-500">{fieldErrors.email}</p>}
            </div>
          </div>

          {/* Status — edit only */}
          {editData && (
            <div className="mt-6">
              <label className="text-sm font-medium text-[#141414]">Status</label>

              {/* Active / Suspend radios */}
              <div className="flex gap-6 mt-2">
                {["Active", "Suspended"].map((s) => (
                  <label key={s} className="flex items-center gap-2 cursor-pointer">
                    {/* Unique name per option so each radio is its own Tab stop.
                        React's controlled `checked` keeps them mutually exclusive;
                        a shared name would roving-tabindex them into a single stop. */}
                    <input
                      type="radio"
                      name={`status-${s}`}
                      value={s}
                      tabIndex={0}
                      checked={form.status === s}
                      onChange={() => handleStatusChange(s)}
                      className="w-4 h-4 accent-[#2563EB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 rounded-full"
                    />
                    <span className={`text-sm font-medium ${form.status === s ? "text-[#2563EB]" : "text-[#030229]"}`}>
                      {s === "Suspended" ? "Suspend" : s}
                    </span>
                  </label>
                ))}
              </div>

              {/* Suspend sub-options */}
              {isSuspended && (
                <div className="mt-3">
                  <div className="flex items-center gap-8">
                    {[
                      { value: "notice", label: "Until Further Notice" },
                      { value: "period", label: "Choose Period" },
                    ].map(({ value, label }) => (
                      <label key={value} className="flex items-center gap-2 cursor-pointer">
                        <CustomCheckbox
                          checked={suspendMode === value}
                          onChange={() => {
                            setSuspendMode(value);
                            if (value === "notice") { fromPicker.reset(); toPicker.reset(); }
                          }}
                        />
                        <span className={`text-sm ${suspendMode === value ? "text-[#2563EB]" : "text-[#030229]"}`}>
                          {label}
                        </span>
                      </label>
                    ))}
                  </div>

                  {suspendMode === "period" && (
                    <>
                      <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-[26px] mt-4">
                        <DatePicker picker={fromPicker} label="From Date" />
                        <DatePicker picker={toPicker}   label="To Date"   minDate={fromPicker.date} />
                      </div>
                      {dateRangeError && <p className="mt-2 text-xs text-red-500">{dateRangeError}</p>}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Access checkbox */}
          <div className="mt-6">
            <label className="text-sm font-medium text-[#141414]">Access:</label>
            <label className="flex items-center gap-2 mt-2 cursor-pointer">
              <CustomCheckbox
                checked={form.enableAccess}
                onChange={(val) => setForm(f => ({ ...f, enableAccess: val }))}
              />
              <span className={`text-sm ${!editData && form.enableAccess ? "text-[#2563EB]" : "text-[#030229]"}`}>
                Enable Access
              </span>
            </label>
            {accessError && <p className="mt-1 text-xs text-red-500">{accessError}</p>}
          </div>

          {error && (
            <p className="mt-4 text-sm text-red-500">{error}</p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row justify-end gap-3 sm:gap-4 mt-8">
            <button
              onClick={() => setOpen(false)}
              className="border border-[#2563EB] text-[#2563EB] px-10 py-3 rounded-xl text-sm font-semibold cursor-pointer hover:bg-blue-50 transition-colors w-full sm:w-auto"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="bg-[#2563EB] text-white px-10 py-3 rounded-xl text-sm font-semibold cursor-pointer hover:bg-blue-700 transition-colors disabled:opacity-60 w-full sm:w-auto"
            >
              {saving ? "Saving…" : editData ? "Save Changes" : "Save Partner"}
            </button>
          </div>
        </div>
      </div>

      {/* Success Modal — rendered inside the fragment, outside the backdrop */}
      <SuccessModal
        open={showSuccess}
        isEdit={!!editData}
        isSuspend={isSuspendSave}
        onClose={handleSuccessClose}
      />

      {/* Suspend confirmation — shown on Save when partner status is Suspended */}
      {suspendConfirmOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-[900px] max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-10 shadow-2xl relative flex flex-col justify-between">

            {/* Close */}
            <button
              onClick={() => setSuspendConfirmOpen(false)}
              className="absolute top-5 right-5 text-[#6B7280] hover:text-[#030229] transition-colors"
            >
              <X size={20} />
            </button>

            <div>
              {/* Icon + Title */}
              <div className="flex items-center gap-4 mb-6">
                <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center shrink-0">
                  <ShieldOff size={26} className="text-orange-500" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-[#141414]">Suspend Partner</h3>
                  <p className="text-sm text-[#6B7280] mt-0.5">This action will restrict partner access immediately</p>
                </div>
              </div>

              {/* Divider */}
              <div className="border-t border-gray-100 mb-6" />

              {/* Partner info — 3 columns with truncate + tooltip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 mb-6">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#6B7280] uppercase tracking-wide mb-2">Partner Name</p>
                  <p title={form.partnerName} className="text-[15px] font-semibold text-[#030229] truncate cursor-default">{form.partnerName}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#6B7280] uppercase tracking-wide mb-2">Company Name</p>
                  <p title={form.companyName} className="text-[15px] font-semibold text-[#030229] truncate cursor-default">{form.companyName}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#6B7280] uppercase tracking-wide mb-2">Email Address</p>
                  <p title={form.email} className="text-[15px] font-semibold text-[#030229] truncate cursor-default">{form.email}</p>
                </div>
              </div>

              {/* Effects warning box */}
              <div className="bg-orange-50 border border-orange-200 rounded-2xl px-6 py-5">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle size={16} className="text-orange-500 shrink-0" />
                  <p className="text-sm font-semibold text-orange-600">Effects of Suspension</p>
                </div>
                <ul className="space-y-3">
                  <li className="flex items-center gap-3 text-sm text-[#6B7280]">
                    <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center shrink-0">
                      <LogIn size={15} className="text-white" />
                    </div>
                    Login Access Disabled
                  </li>
                  <li className="flex items-center gap-3 text-sm text-[#6B7280]">
                    <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center shrink-0">
                      <Ban size={15} className="text-white" />
                    </div>
                    Dashboard Access Restricted
                  </li>
                </ul>
              </div>
            </div>

            {/* Buttons */}
            <div className="flex flex-col sm:flex-row justify-end gap-3 sm:gap-4 mt-8">
              <button
                onClick={() => setSuspendConfirmOpen(false)}
                className="border border-[#2563EB] text-[#2563EB] px-8 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-50 transition-colors w-full sm:w-auto"
              >
                Cancel
              </button>
              <button
                onClick={() => { setSuspendConfirmOpen(false); doActualSave(); }}
                className="bg-[#2563EB] text-white px-8 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors w-full sm:w-auto"
              >
                Confirm Suspend
              </button>
            </div>

          </div>
        </div>
      )}
    </>
  );
}

/* ── REJECT REASON VALIDATOR ── */
const _RSEQ = ['abcd','bcde','cdef','defg','efgh','fghi','ghij','hijk','ijkl','jklm','klmn','lmno','mnop','nopq','opqr','pqrs','qrst','rstu','stuv','tuvw','uvwx','vwxy','wxyz','dcba','edcb','fedc','gfed','0123','1234','2345','3456','4567','5678','6789','9876','8765','7654'];

function validateRejectReason(val) {
  const v = val.trim();
  if (!v) return "Reason is required.";
  if (v.length < 5)   return "Minimum 5 characters required.";
  if (v.length > 300) return "Maximum 300 characters allowed.";
  if (!/[a-zA-Z]/.test(v)) return "Must contain at least one letter — numbers alone are not allowed.";
  if (/(.)\1{3,}/.test(v)) return "Cannot contain 4 or more repeated characters (e.g. 'aaaa', 'dddddd').";
  const lower = v.toLowerCase();
  if (_RSEQ.some(s => lower.includes(s))) return "Cannot contain sequential patterns (e.g. 'abcd', '1234').";
  if (/^([a-zA-Z])\1+\d+$/.test(v) || /^\d+([a-zA-Z])\1+$/.test(v)) return "Invalid repetitive pattern — mix letters and numbers properly.";
  return "";
}

/* ── CRUISE REQUEST DETAIL POPUP (admin) ── */
function CruiseRequestDetailPopup({ request, onClose, onAccepted, onRejected }) {
  const navigate = useNavigate();
  const [rejecting, setRejecting] = useState(false);
  const [reason,    setReason]    = useState("");
  const [reasonErr, setReasonErr] = useState("");
  const [loading,   setLoading]   = useState(false);
  const [apiErr,    setApiErr]    = useState("");
  const [blink,     setBlink]     = useState(true);
  const [showCommissionModal, setShowCommissionModal] = useState(false);

  // Blink the editable content area for 3.5 s every time this popup opens
  useEffect(() => {
    if (!request) return;
    setBlink(true);
    setRejecting(false); setReason(""); setReasonErr(""); setApiErr("");
    const t = setTimeout(() => setBlink(false), 3500);
    return () => clearTimeout(t);
  }, [request?.id]);

  if (!request) return null;

  const data   = request.cruise_data || {};
  const resolveImg = (u) => {
    if (!u || u.startsWith("http") || u.startsWith("blob:")) return u;
    const base = import.meta.env.VITE_API_BASE_URL || "";
    try { return `${new URL(base).origin}${u.startsWith("/") ? u : `/${u}`}`; }
    catch { return u; }
  };

  // Only a new cruise ("add") needs its commission set on approval — an edit
  // keeps the cruise's existing commission and a delete removes the cruise
  const needsCommission = request.request_type === "add";

  // Step 1: When admin clicks Accept on an add request, open the commission modal
  // instead of calling the API; edit / delete requests are accepted straight away
  const handleAccept = () => {
    if (needsCommission) setShowCommissionModal(true);
    else acceptRequest();
  };

  // Step 2: call the accept API (with the commission details for an add request)
  const acceptRequest = async (commissionDetails = null) => {
    setShowCommissionModal(false);
    setLoading(true); setApiErr("");
    try {
      const res = await fetch(`${BASE}/admin/cruise-change-requests/${request.id}/accept`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(commissionDetails ? { commission: commissionDetails } : {}),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); setApiErr(d.detail || "Failed to accept."); return; }
      onAccepted();
      if (needsCommission) {
        const cruiseName = data.cruiseName || data.cruise_name || "";
        navigate("/revenue-commission", { state: { highlightCruise: cruiseName } });
      }
    } catch { setApiErr("Network error."); }
    finally { setLoading(false); }
  };

  const handleReject = async () => {
    const err = validateRejectReason(reason);
    if (err) { setReasonErr(err); return; }
    setLoading(true); setApiErr("");
    try {
      const res = await fetch(`${BASE}/admin/cruise-change-requests/${request.id}/reject`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); setApiErr(d.detail || "Failed to reject."); return; }
      onRejected();
    } catch { setApiErr("Network error."); }
    finally { setLoading(false); }
  };

  const typeLabel  = { add: "Add Cruise", edit: "Edit Cruise", delete: "Delete Cruise" }[request.request_type] || request.request_type;
  const typeStyle  = { add: "bg-blue-100 text-blue-700", edit: "bg-purple-100 text-purple-700", delete: "bg-red-100 text-red-600" }[request.request_type] || "";
  const isEditReq  = request.request_type === "edit";
  const oldData    = request.current_cruise_data || {};
  const hasOldData = Object.keys(oldData).length > 0;
  const partnerName = request.partner_name || "Partner";
  const initials = partnerName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "P";
  const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[60] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-8 shadow-xl relative my-auto">

        {/* Blink keyframe */}
        <style>{`
          @keyframes admin-field-pulse {
            0%,100% { background-color:#eff6ff; box-shadow:0 0 0 2px #bfdbfe; }
            50%      { background-color:#dbeafe; box-shadow:0 0 0 2px #93c5fd; }
          }
          .admin-field-blink { animation: admin-field-pulse 0.8s ease-in-out 4; }
          @keyframes changed-field-pulse {
            0%,100% { background-color:#fffbeb; box-shadow:0 0 0 2px #fde68a; }
            50%      { background-color:#fef3c7; box-shadow:0 0 0 2px #fbbf24; }
          }
          .changed-field-blink { animation: changed-field-pulse 0.8s ease-in-out 4; }
        `}</style>

        <button onClick={onClose} aria-label="Close" className="absolute right-5 top-5 p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer">
          <X size={20} />
        </button>

        <div className="flex items-start gap-3 mb-5 pr-8">
          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-blue-50 to-blue-100 text-[#1D4ED8] font-bold flex items-center justify-center shrink-0 ring-1 ring-blue-100">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-semibold text-[#141414] break-words">Request from {partnerName}</h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${typeStyle}`}>{typeLabel}</span>
            </div>
            <p className="text-xs text-gray-400 mt-0.5 break-words">
              {[request.partner_email, request.created_at ? `Submitted ${shortDate(request.created_at)}` : ""].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>

        {/* Content area — blinks on open */}
        {request.request_type === "delete" ? (
          <div className={`rounded-xl p-6 text-center border ${blink ? "admin-field-blink" : "bg-red-50 border-red-200"}`}>
            <p className="text-red-600 font-semibold text-lg mb-1">Delete Request</p>
            <p className="text-gray-600 text-sm">Partner is requesting to permanently delete:</p>
            <p className="font-bold text-gray-800 text-xl mt-2">{data.cruiseName || request.cruise_name || "—"}</p>
          </div>
        ) : (
          <CruiseRequestDetails
            data={data}
            oldData={isEditReq && hasOldData ? oldData : null}
            blink={blink}
            resolveImg={resolveImg}
          />
        )}

        {/* Reject reason */}
        {rejecting && (
          <div className="mt-6 border-t pt-5">
            <label className="text-sm font-medium text-gray-700 block mb-2">
              Rejection Reason <span className="text-red-500">*</span>
            </label>
            <p className="text-xs text-gray-400 mb-2">
              Letters, punctuation and numbers (mixed with letters) allowed. 5–300 characters.
            </p>
            <textarea value={reason}
              onChange={e => { setReason(e.target.value); setReasonErr(validateRejectReason(e.target.value)); }}
              rows={4} maxLength={300} placeholder="Explain why this request is being rejected…"
              className={`w-full border rounded-lg p-3 text-sm resize-none focus:outline-none focus:ring-2 ${reasonErr ? "border-red-400 focus:ring-red-200" : "border-gray-300 focus:ring-blue-200"}`}
            />
            <div className="flex justify-between items-center mt-1">
              {reasonErr ? <p className="text-xs text-red-500">{reasonErr}</p> : <span />}
              <p className={`text-xs ${reason.length > 280 ? "text-orange-500" : "text-gray-400"}`}>{reason.length}/300</p>
            </div>
          </div>
        )}

        {apiErr && <p className="text-red-500 text-sm mt-3">{apiErr}</p>}

        {request.status === "pending" && (
          <div className="flex flex-wrap justify-end gap-3 mt-8">
            <button onClick={onClose} className="border px-5 py-2 rounded-lg text-sm cursor-pointer hover:bg-gray-50">Cancel</button>
            {!rejecting ? (
              <>
                <button onClick={() => setRejecting(true)}
                  className="border border-red-400 text-red-500 px-5 py-2 rounded-lg text-sm cursor-pointer hover:bg-red-50">Reject</button>
                <button onClick={handleAccept} disabled={loading}
                  className={`px-6 py-2 rounded-lg text-sm text-white cursor-pointer ${loading ? "bg-green-400" : "bg-green-600 hover:bg-green-700"}`}>
                  {loading ? "Accepting…" : "Accept"}
                </button>
              </>
            ) : (
              <>
                <button onClick={() => { setRejecting(false); setReason(""); setReasonErr(""); }}
                  className="border px-5 py-2 rounded-lg text-sm cursor-pointer hover:bg-gray-50">Back</button>
                <button onClick={handleReject} disabled={loading}
                  className={`px-6 py-2 rounded-lg text-sm text-white cursor-pointer ${loading ? "bg-red-400" : "bg-red-500 hover:bg-red-600"}`}>
                  {loading ? "Rejecting…" : "Confirm Reject"}
                </button>
              </>
            )}
          </div>
        )}

        {request.status !== "pending" && (
          <div className="mt-6 border-t pt-4">
            <p className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ${
              request.status === "accepted" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
              <span className={`w-2 h-2 rounded-full ${request.status === "accepted" ? "bg-green-500" : "bg-red-500"}`} />
              {request.status === "accepted" ? "Accepted" : "Rejected"}
              {request.reviewed_at ? ` on ${shortDate(request.reviewed_at)}` : ""}
            </p>
            {request.status === "rejected" && request.reject_reason && (
              <div className="mt-2 bg-red-50 border border-red-200 rounded-lg p-3">
                <p className="text-xs text-gray-500 mb-1">Rejection Reason</p>
                <p className="text-sm text-red-600">{request.reject_reason}</p>
              </div>
            )}
            <div className="flex justify-end mt-4">
              <button onClick={onClose} className="border px-5 py-2 rounded-lg text-sm cursor-pointer hover:bg-gray-50">Close</button>
            </div>
          </div>
        )}
      </div>

      {/* Commission modal — shown after admin clicks Accept on an add request */}
      <AddCommission
        isOpen={needsCommission && showCommissionModal}
        onClose={() => setShowCommissionModal(false)}
        lockedPartnerId={request.partner_user_id}
        lockedPartnerName={request.partner_name}
        lockedCruiseName={data.cruiseName || data.cruise_name || ""}
        onCommissionData={acceptRequest}
      />
    </div>
  );
}

/* ── MAIN PAGE ── */
export default function PartnerManagement() {
  const location = useLocation();
  const navigate  = useNavigate();

  useEffect(() => {
    if (sessionStorage.getItem("icruise_role") === "partner") {
      navigate("/partner/listing", { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestsTableRef = useRef(null);
  const [partners,     setPartners]     = useState([]);
  const [loading,       setLoading]      = useState(true);
  const [search,       setSearch]       = useState("");
  const [searchError,  setSearchError]  = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [openModal,    setOpenModal]    = useState(false);
  const [editData,     setEditData]     = useState(null);
  const [openSidebar,  setOpenSidebar]  = useState(false);
  const [_showSmartTrip, setShowSmartTrip] = useState(false);

  // Cruise change requests
  const [cruiseRequests, setCruiseRequests] = useState([]);
  const [reqStatusFilter, setReqStatusFilter] = useState("all");
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [blinkingReqId, setBlinkingReqId] = useState(null);

  // Partner applications (want-to-be-partner requests awaiting admin review)
  const [partnerApplications, setPartnerApplications] = useState([]);
  const [reviewingApp, setReviewingApp] = useState(null);
  const [reviewIsRejecting, setReviewIsRejecting] = useState(false);
  const [rejectAppRemark, setRejectAppRemark] = useState("");
  const [rejectAppErr, setRejectAppErr] = useState("");
  const [appActionLoading, setAppActionLoading] = useState(false);
  const [appActionErr, setAppActionErr] = useState("");

  // Partner whose cruises / seat blocking popup is open (null = closed)
  const [viewPartner, setViewPartner] = useState(null);
  // Bumped when a live notification arrives → the account/payout table reloads
  const [liveVersion, setLiveVersion] = useState(0);

  const loadCruiseRequests = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/admin/cruise-change-requests`, { credentials: "include" });
      if (res.ok) setCruiseRequests(await res.json());
    } catch { /* ignore */ }
  }, []);

  const loadPartners = async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${BASE}/admin/partners`, { credentials: "include" });
      const data = await res.json();
      setPartners(
        Array.isArray(data)
          ? data.map((p) => ({
              id: p.id,
              userId: p.user_id,
              partnerName: p.partner_name,
              companyName: p.company_name || "",
              email: p.email,
              status: p.status,
              access: p.access,
            }))
          : []
      );
    } catch {
      setPartners([]);
    } finally {
      setLoading(false);
    }
  };

  const loadPartnerApplications = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/partner/admin/partner-requests`, { credentials: "include" });
      if (res.ok) setPartnerApplications(await res.json());
    } catch { /* ignore */ }
  }, []);

  const handleLiveNotification = useCallback(() => {
    loadCruiseRequests();
    setLiveVersion((v) => v + 1);
  }, [loadCruiseRequests]);

  const closeViewPartner = useCallback(() => setViewPartner(null), []);

  const handleApproveApplication = async (app) => {
    setAppActionLoading(true); setAppActionErr("");
    try {
      const adminId = localStorage.getItem("icruise_admin_id") || localStorage.getItem("user_id") || 1;
      const fd = new FormData();
      fd.append("admin_remark", "Approved by Admin");
      fd.append("block_partner", "false");
      const res = await fetch(`${BASE}/partner/admin/${adminId}/requests/${app.id}/approve`, {
        method: "POST", credentials: "include", body: fd,
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); setAppActionErr(d.detail || "Failed to approve application."); return; }
      setReviewingApp(null);
      loadPartnerApplications();
      loadPartners();
    } catch { setAppActionErr("Network error approving application."); }
    finally { setAppActionLoading(false); }
  };

  const handleRejectAppSubmit = async () => {
    if (!rejectAppRemark.trim()) { setRejectAppErr("Please provide a reason for rejection."); return; }
    setAppActionLoading(true); setAppActionErr("");
    try {
      const adminId = localStorage.getItem("icruise_admin_id") || localStorage.getItem("user_id") || 1;
      const fd = new FormData();
      fd.append("admin_remark", rejectAppRemark.trim());
      fd.append("block_partner", "false");
      const res = await fetch(`${BASE}/partner/admin/${adminId}/requests/${reviewingApp.id}/reject`, {
        method: "POST", credentials: "include", body: fd,
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); setAppActionErr(d.detail || "Failed to reject application."); return; }
      setReviewingApp(null);
      loadPartnerApplications();
    } catch { setAppActionErr("Network error rejecting application."); }
    finally { setAppActionLoading(false); }
  };

  useEffect(() => { loadPartners(); loadCruiseRequests(); loadPartnerApplications(); }, [loadCruiseRequests, loadPartnerApplications]);

  // Scroll to a section when arriving from the Topbar search (state.scrollTo)
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
    return () => clearTimeout(t);
  }, [location.state]);

  // Highlight + blink a request row when navigating from a notification click
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const highlight = params.get("highlight");
    const section   = params.get("section");
    if (!highlight) return;

    // Partner application notification → open that application's review modal.
    if (section === "partner_applications") {
      navigate(location.pathname, { replace: true });
      const appId = Number(highlight);
      (async () => {
        try {
          const res = await fetch(`${BASE}/partner/admin/partner-requests`, { credentials: "include" });
          if (res.ok) {
            const apps = await res.json();
            setPartnerApplications(apps);
            const target = apps.find((a) => a.id === appId);
            if (target) {
              setReviewingApp(target);
              setReviewIsRejecting(false);
              setRejectAppRemark("");
              setRejectAppErr("");
              setAppActionErr("");
            }
          }
        } catch { /* ignore */ }
      })();
      return;
    }

    if (section !== "requests") return;
    // Clear URL immediately so refresh never re-triggers this
    navigate(location.pathname, { replace: true });
    const id = Number(highlight);
    if (!isNaN(id)) {
      setBlinkingReqId(id);
      // Refresh the requests table so the latest status is visible, then scroll to the row
      (async () => {
        try {
          const res = await fetch(`${BASE}/admin/cruise-change-requests`, { credentials: "include" });
          if (res.ok) setCruiseRequests(await res.json());
        } catch {}
        // Small delay so React flushes the state update before we scroll
        setTimeout(() => {
          document.getElementById(`req-row-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 100);
      })();
      setTimeout(() => setBlinkingReqId(null), 5000);
    }
  }, [location.search]);

  // Pending/Rejected applications become synthetic rows (approved ones already
  // appear as active partners via /admin/partners).
  const pendingRows = partnerApplications
    .filter((a) => a.status !== "approved")
    .map((a) => ({
      _type: "application",
      _raw: a,
      id: `app-${a.id}`,
      partnerName: `${a.owner_first_name} ${a.owner_last_name}`,
      companyName: a.agency_name,
      email: a.owner_email,
      status: a.status.charAt(0).toUpperCase() + a.status.slice(1), // "Pending" / "Rejected"
      access: "—",
    }));

  const allRows = [
    ...partners.map((p) => ({ _type: "partner", _raw: p, ...p })),
    ...pendingRows,
  ];

  const filtered = allRows.filter(({ partnerName, companyName, email, status }) => {
    const q = search.toLowerCase();
    return (
      ((partnerName || "").toLowerCase().includes(q) ||
        (companyName || "").toLowerCase().includes(q) ||
        (email || "").toLowerCase().includes(q)) &&
      (statusFilter === "All" || status === statusFilter)
    );
  });

  const handleSave = async (form) => {
    const payload = {
      partner_name: form.partnerName,
      company_name: form.companyName,
      enable_access: form.access === "Enabled",
    };

    const res = editData
      ? await fetch(`${BASE}/admin/partners/${editData.id}`, {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, email: form.email, status: form.status, suspended_until: form.suspended_until ?? null }),
        })
      : await fetch(`${BASE}/admin/partners`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, email: form.email }),
        });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to save partner");
    }
    await loadPartners();
  };

  const openAdd  = () => { setEditData(null); setOpenModal(true); };
  const openEdit = (item) => { setEditData(item); setOpenModal(true); };

  return (
    <div className="flex min-h-screen bg-[#f7f9fa]">
      <style>{`@keyframes row-glow {
        0%, 100% { background: transparent; box-shadow: 0 0 0 rgba(14,116,201,0); }
        50% {
          background: linear-gradient(90deg, #E0F2FE 0%, #BAE6FD 50%, #E0F2FE 100%);
          box-shadow: 0 0 0 1px rgba(14,116,201,0.45), 0 8px 18px -4px rgba(14,116,201,0.5),
                      0 2px 6px rgba(14,116,201,0.35), inset 0 0 20px rgba(56,189,248,0.55);
        }
      }`}</style>

      {/* Desktop Sidebar */}
      <div className="hidden lg:block bg-white">
        <Sidebar setShowSmartTrip={setShowSmartTrip} />
      </div>

      {/* Mobile Sidebar */}
      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50">
            <Sidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0">
        <Topbar setOpenSidebar={setOpenSidebar} setShowSmartTrip={setShowSmartTrip} onLiveNotification={handleLiveNotification} />

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="p-4 md:p-6 space-y-6"
        >
          {/* Header — phones: the button goes under the title, on one line */}
          <div className="bg-white rounded-lg px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold">Admin Dashboard - Partner Management</h1>
              <p className="text-[#8B8B8B] text-sm mt-1">Manage and view all Your admin &amp; partner Details</p>
            </div>
            <button
              onClick={openAdd}
              className="self-start sm:self-auto shrink-0 whitespace-nowrap flex items-center gap-2 bg-[#2563EB] text-white text-sm px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Plus size={16} />
              Add New Partner
            </button>
          </div>

          {/* Search + Filter — phones: the search on its own line, Status under it */}
          <div className="bg-white rounded-lg px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4">
            <div className="w-full sm:flex-1 sm:max-w-lg">
              <SearchSuggest value={search} onChange={setSearch} rows={allRows} fields={PARTNER_SEARCH_FIELDS}>
                {(input) => (
                  <div className="flex items-center bg-[#F8F8F8] border border-gray-200 px-3 py-2 rounded-lg">
                    <Search size={18} className="text-gray-400 shrink-0" />
                    <input
                      type="text"
                      aria-label="Search partners"
                      placeholder="Search by Partner Name / Company / Email.."
                      className="ml-2 text-sm text-[#8C94A3] outline-none w-full bg-transparent"
                      maxLength={100}
                      value={search}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setSearchError(/^[a-zA-Z0-9\-_@. ]*$/.test(raw) ? "" : "Special characters are not allowed");
                        setSearch(raw.replace(/[^a-zA-Z0-9\-_@. ]/g, ""));
                      }}
                      {...input}
                    />
                  </div>
                )}
              </SearchSuggest>
              {searchError && <p className="text-xs text-red-500 mt-1 ml-1">{searchError}</p>}
            </div>
            <div className="flex items-center gap-3 sm:ml-auto">
              <span className="text-sm font-medium text-gray-700">Status:</span>
              <div className="relative">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="appearance-none border-2 border-[#2563EB] rounded-lg px-4 py-2 pr-9 text-sm font-medium text-[#2563EB] outline-none bg-white cursor-pointer"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
                <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#2563EB]">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* Partner Table */}
          <section className="bg-white rounded-lg p-4 sm:p-6">
            <div className="overflow-x-auto border border-gray-100 rounded-lg">
              <table className="w-full text-sm min-w-[520px] sm:min-w-[600px]">
                <thead className="bg-gray-50">
                  <tr className="text-xs font-semibold text-[#212832]">
                    {["Partner Name", "Company Name", "Status", "Access", "Actions"].map(h => (
                      <th key={h} className="text-left px-2.5 py-2 sm:px-4 sm:py-3">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-gray-400 text-sm">Loading partners…</td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-gray-400 text-sm">No partners found.</td>
                    </tr>
                  ) : filtered.map((item) => (
                    <tr key={item.id} className="border-t border-gray-100">
                      <td className="px-2.5 py-2 sm:px-4 sm:py-3"><HighlightText text={item.partnerName} query={search} /></td>
                      <td className="px-2.5 py-2 sm:px-4 sm:py-3 text-gray-600"><HighlightText text={item.companyName} query={search} /></td>
                      <td className="px-2.5 py-2 sm:px-4 sm:py-3">
                        <span className={`px-3 py-1 rounded-md text-xs font-medium ${
                          item.status === "Active"   ? "bg-green-100 text-green-600" :
                          item.status === "Pending"  ? "bg-yellow-100 text-yellow-700" :
                          item.status === "Rejected" ? "bg-red-100 text-red-500" :
                                                       "bg-gray-100 text-gray-500"
                        }`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 sm:px-4 sm:py-3">
                        {item._type === "application" ? (
                          <span className="text-xs text-gray-400 italic">Pending Approval</span>
                        ) : (
                          <span className={`text-sm font-medium ${item.access === "Enabled" ? "text-green-600" : "text-red-500"}`}>
                            {item.access}
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 sm:px-4 sm:py-3">
                        {item._type === "application" ? (
                          item.status === "Pending" ? (
                            <button
                              onClick={() => {
                                setReviewingApp(item._raw);
                                setReviewIsRejecting(false);
                                setRejectAppRemark("");
                                setRejectAppErr("");
                                setAppActionErr("");
                              }}
                              className="text-xs px-3 py-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 cursor-pointer transition-colors font-medium"
                            >
                              Review Details
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400">Reviewed</span>
                          )
                        ) : (
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setViewPartner(item._raw)}
                              title="View cruises & seat blocking"
                              aria-label={`View cruises of ${item.partnerName}`}
                              className="text-[#0F172A] cursor-pointer hover:text-[#2563EB] transition-colors"
                            >
                              <Eye size={18} />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(item._raw)}
                              title="Edit partner"
                              aria-label={`Edit ${item.partnerName}`}
                              className="text-[#0F172A] cursor-pointer hover:text-[#2563EB] transition-colors"
                            >
                              <FaRegEdit size={16} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Partner Request Management ── */}
          <section ref={requestsTableRef} id="sec-partner-requests" className="bg-white rounded-lg p-4 sm:p-6 scroll-mt-24">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <div>
                <h2 className="text-lg font-semibold">Partner Request Management</h2>
                <p className="text-sm text-gray-400 mt-0.5">Review cruise add / edit / delete requests from partners</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">Filter:</span>
                <div className="relative">
                  <select
                    value={reqStatusFilter}
                    onChange={e => setReqStatusFilter(e.target.value)}
                    className="appearance-none border-2 border-[#2563EB] rounded-lg px-4 py-1.5 pr-8 text-sm font-medium text-[#2563EB] bg-white outline-none cursor-pointer"
                  >
                    <option value="all">All</option>
                    <option value="pending">Pending</option>
                    <option value="accepted">Accepted</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#2563EB]">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9" /></svg>
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-gray-100 rounded-lg">
              <table className="w-full text-sm min-w-[680px] sm:min-w-[760px]">
                <thead className="bg-gray-50">
                  <tr className="text-xs font-semibold text-[#212832]">
                    <th className="text-left px-2.5 py-2 sm:px-4 sm:py-3">Partner Name (Requested)</th>
                    <th className="text-left px-2.5 py-2 sm:px-4 sm:py-3">Cruise</th>
                    <th className="text-left px-2.5 py-2 sm:px-4 sm:py-3">Sailing</th>
                    <th className="text-left px-2.5 py-2 sm:px-4 sm:py-3">Request Type</th>
                    <th className="text-left px-2.5 py-2 sm:px-4 sm:py-3">Status</th>
                    <th className="text-left px-2.5 py-2 sm:px-4 sm:py-3">Date</th>
                    <th className="text-left px-2.5 py-2 sm:px-4 sm:py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const visible = cruiseRequests.filter(r =>
                      reqStatusFilter === "all" || r.status === reqStatusFilter
                    );
                    if (visible.length === 0) return (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-gray-400 text-sm">
                          {reqStatusFilter === "all" ? "No cruise requests yet." : `No ${reqStatusFilter} requests.`}
                        </td>
                      </tr>
                    );
                    return visible.map(req => (
                      <tr
                        key={req.id}
                        id={`req-row-${req.id}`}
                        className={`border-t border-gray-100 ${blinkingReqId !== req.id ? "hover:bg-gray-50" : ""}`}
                        style={blinkingReqId === req.id ? { animation: "row-glow 1s ease-in-out 5" } : undefined}
                      >
                        <td className="px-2.5 py-2 sm:px-4 sm:py-3 font-medium">{req.partner_name}</td>
                        <td className="px-2.5 py-2 sm:px-4 sm:py-3 text-gray-600 max-w-[140px] truncate">{req.cruise_name || "—"}</td>
                        <td className="px-2.5 py-2 sm:px-4 sm:py-3 text-gray-600 text-xs whitespace-nowrap">
                          {(() => {
                            // The request's dates; an edit without new dates keeps the cruise's
                            const d = req.cruise_data || {};
                            const c = req.current_cruise_data || {};
                            const range = formatRange(d.sailing_start_date || c.sailing_start_date, d.sailing_end_date || c.sailing_end_date);
                            // …and how many next sailings follow it
                            const nextCount = (Array.isArray(d.next_sailings) ? d.next_sailings : c.next_sailings || []).length;
                            const shown = range && nextCount ? `${range} +${nextCount} next` : range;
                            return shown || <span className="text-gray-300">—</span>;
                          })()}
                        </td>
                        <td className="px-2.5 py-2 sm:px-4 sm:py-3">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                            req.request_type === "add"    ? "bg-blue-100 text-blue-700"   :
                            req.request_type === "edit"   ? "bg-purple-100 text-purple-700" :
                                                            "bg-red-100 text-red-600"
                          }`}>
                            {{ add: "Add Cruise", edit: "Edit Cruise", delete: "Delete Cruise" }[req.request_type] || req.request_type}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 sm:px-4 sm:py-3">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            req.status === "pending"  ? "bg-yellow-100 text-yellow-700" :
                            req.status === "accepted" ? "bg-green-100 text-green-600"  :
                                                        "bg-red-100 text-red-500"
                          }`}>
                            {req.status.charAt(0).toUpperCase() + req.status.slice(1)}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 sm:px-4 sm:py-3 text-gray-400 text-xs">
                          {req.created_at ? new Date(req.created_at).toLocaleDateString() : "—"}
                        </td>
                        <td className="px-2.5 py-2 sm:px-4 sm:py-3">
                          <button
                            onClick={() => setSelectedRequest(req)}
                            className="text-xs px-3 py-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 cursor-pointer transition-colors"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Partner's Cruise Details (which partner runs which cruise) ── */}
          <PartnerAccountDetails search={search} refreshSignal={liveVersion} />

          {/* ── Partner Payouts (per sailing, by currency — Auto Pay / Manual Pay) ── */}
          <PartnerPayouts search={search} refreshSignal={liveVersion} onChanged={() => setLiveVersion((v) => v + 1)} />
        </motion.div>
      </div>

      <PartnerModal
        open={openModal}
        setOpen={setOpenModal}
        editData={editData}
        onSave={handleSave}
        existingPartners={partners}
      />

      {selectedRequest && (
        <CruiseRequestDetailPopup
          request={selectedRequest}
          onClose={() => setSelectedRequest(null)}
          onAccepted={() => {
            setSelectedRequest(null);
            loadCruiseRequests();
          }}
          onRejected={() => {
            setSelectedRequest(null);
            loadCruiseRequests();
          }}
        />
      )}

      {/* ── Partner Application Review Modal ── */}
      {reviewingApp && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={(e) => { if (e.target === e.currentTarget) { setReviewingApp(null); setReviewIsRejecting(false); } }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-bold text-[#212832]">Partner Application Details</h3>
                <p className="text-sm text-gray-400 mt-0.5">{reviewingApp.agency_name}</p>
              </div>
              <button onClick={() => { setReviewingApp(null); setReviewIsRejecting(false); }}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors cursor-pointer">
                <X size={18} className="text-gray-500" />
              </button>
            </div>

            <div className="px-6 py-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="col-span-2">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Agency Name</p>
                  <p className="text-sm font-semibold text-[#212832]">{reviewingApp.agency_name}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Agency Address</p>
                  <p className="text-sm text-gray-700">{reviewingApp.agency_address}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Owner First Name</p>
                  <p className="text-sm text-gray-700">{reviewingApp.owner_first_name}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Owner Last Name</p>
                  <p className="text-sm text-gray-700">{reviewingApp.owner_last_name}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Owner Email</p>
                  <p className="text-sm text-blue-600">{reviewingApp.owner_email}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Phone</p>
                  <p className="text-sm text-gray-700">{reviewingApp.phone}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Country</p>
                  <p className="text-sm text-gray-700">{reviewingApp.country}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">State</p>
                  <p className="text-sm text-gray-700">{reviewingApp.state || "—"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Post Code</p>
                  <p className="text-sm text-gray-700">{reviewingApp.post_code || "—"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Submitted On</p>
                  <p className="text-sm text-gray-700">{reviewingApp.submitted_at ? new Date(reviewingApp.submitted_at).toLocaleString() : "—"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Current Status</p>
                  <span className={`inline-flex px-3 py-1 rounded-full text-xs font-bold ${
                    reviewingApp.status === "pending"  ? "bg-yellow-100 text-yellow-700" :
                    reviewingApp.status === "approved" ? "bg-green-100 text-green-600" :
                                                         "bg-red-100 text-red-500"
                  }`}>
                    {reviewingApp.status.charAt(0).toUpperCase() + reviewingApp.status.slice(1)}
                  </span>
                </div>
              </div>

              {reviewIsRejecting && (
                <div className="mt-5 p-4 bg-red-50 border border-red-100 rounded-xl">
                  <p className="text-sm font-semibold text-red-700 mb-2">Reason for Rejection <span className="font-normal text-red-400">(will be emailed to applicant)</span></p>
                  <textarea
                    value={rejectAppRemark}
                    onChange={(e) => { setRejectAppRemark(e.target.value); setRejectAppErr(""); }}
                    placeholder="e.g., Please provide a valid commercial street address and re-apply."
                    className="w-full h-24 border border-red-200 rounded-lg p-3 text-sm focus:outline-none focus:border-red-400 resize-none bg-white"
                  />
                  {rejectAppErr && <p className="text-xs text-red-500 mt-1">{rejectAppErr}</p>}
                </div>
              )}

              {appActionErr && <p className="text-xs text-red-500 mt-3 bg-red-50 px-3 py-2 rounded-lg">{appActionErr}</p>}
            </div>

            {reviewingApp.status === "pending" && (
              <div className="px-6 pb-6 flex items-center justify-end gap-3">
                {!reviewIsRejecting ? (
                  <>
                    <button onClick={() => { setReviewingApp(null); setReviewIsRejecting(false); }}
                      className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer">Close</button>
                    <button onClick={() => { setReviewIsRejecting(true); setRejectAppRemark(""); setRejectAppErr(""); }}
                      className="px-4 py-2 text-sm bg-red-500 text-white hover:bg-red-600 rounded-lg font-medium transition-colors cursor-pointer">Reject Application</button>
                    <button onClick={() => handleApproveApplication(reviewingApp)} disabled={appActionLoading}
                      className="px-5 py-2 text-sm bg-green-600 text-white hover:bg-green-700 rounded-lg font-semibold transition-colors disabled:opacity-50 cursor-pointer">
                      {appActionLoading ? "Approving…" : "✓ Approve Account"}
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setReviewIsRejecting(false)}
                      className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer">← Back</button>
                    <button onClick={handleRejectAppSubmit} disabled={appActionLoading}
                      className="px-5 py-2 text-sm bg-red-500 text-white hover:bg-red-600 rounded-lg font-semibold transition-colors disabled:opacity-50 cursor-pointer">
                      {appActionLoading ? "Rejecting…" : "Confirm Rejection"}
                    </button>
                  </>
                )}
              </div>
            )}
            {reviewingApp.status !== "pending" && (
              <div className="px-6 pb-6 flex justify-end">
                <button onClick={() => setReviewingApp(null)}
                  className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer">Close</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── View partner: cruises dropdown + seat blocking ── */}
      {viewPartner && (
        <PartnerCruisesModal
          key={viewPartner.userId ?? viewPartner.id}
          partner={viewPartner}
          onClose={closeViewPartner}
        />
      )}
    </div>
  );
}
