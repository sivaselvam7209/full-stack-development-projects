import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { X, ChevronDown, CheckCheck } from "lucide-react";
import { HiMiniBell } from "react-icons/hi2";
import cruiseIcon from "@/assets/ic_low.svg";
import bookingIcon from "@/assets/ic_booking_alert_summary.svg";
import revenueIcon from "@/assets/ic_high_alert_summary.svg";
import alertIcon from "@/assets/ic_low_alert_summary.svg";
import icBookingListConfirmed from "@/assets/ic_bookinglist_confirmed.svg";
import icBookingListCancelled from "@/assets/ic_bookinglist_cancelled.svg";
import icPaymentCompleted from "@/assets/ic_payment_completed.svg";
import icRefundInitiated from "@/assets/ic_refund_intiated.svg";
import icAlertIcon from "@/assets/ic_alert.svg";
import icFilterIcon from "@/assets/ic_filter.svg";
import icLowListIcon from "@/assets/ic_low_list.svg";
import icHighListIcon from "@/assets/ic_high_list.svg";
import icBookingListIcon from "@/assets/ic_booking_list.svg";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

/* ─── Static option lists ─────────────────────────── */
const timeFilterOptions  = ["All Time", "Today", "Yesterday", "Last 7 Days", "Last 30 Days"];
const categoryOptions    = ["All", "Low Availability", "High Demand", "Booking Notification"];

/* ─── Booking activity presentation (backend sends a plain "type") ── */
const ACTIVITY_STYLES = {
  confirmed: { bg: "#ECFDF5", border: "#A4F4CF", color: "#10B981", icon: icBookingListConfirmed },
  cancelled: { bg: "#FEF2F2", border: "#FFC9C9", color: "#EF4444", icon: icBookingListCancelled },
  payment:   { bg: "#EFF6FF", border: "#BEDBFF", color: "#2563EB", icon: icPaymentCompleted },
  refund:    { bg: "#FFF7ED", border: "#FFD6A8", color: "#EA580C", icon: icRefundInitiated },
};

const ACTIVITY_STYLES_CRUISE_REQUEST = {
  bg: "#EEF2FF", border: "#C7D2FE", color: "#4F46E5", icon: bookingIcon,
};
const ACTIVITY_STYLES_ACCEPTED = {
  bg: "#ECFDF5", border: "#A4F4CF", color: "#059669", icon: icBookingListConfirmed,
};
const ACTIVITY_STYLES_REJECTED = {
  bg: "#FFF7ED", border: "#FFD6A8", color: "#EA580C", icon: icRefundInitiated,
};

const EVENT_STYLE = {
  confirmed:                ACTIVITY_STYLES.confirmed,
  cancelled:                ACTIVITY_STYLES.cancelled,
  refund_initiated:         ACTIVITY_STYLES.refund,
  refund_completed:         ACTIVITY_STYLES.refund,
  refund_rejected:          ACTIVITY_STYLES.refund,
  cruise_request_submitted: ACTIVITY_STYLES_CRUISE_REQUEST,
  cruise_request_accepted:  ACTIVITY_STYLES_ACCEPTED,
  cruise_request_rejected:  ACTIVITY_STYLES_REJECTED,
  partner_request_submitted: ACTIVITY_STYLES_CRUISE_REQUEST,
  support_ticket_raised:     { bg: "#FFF7ED", border: "#FED7AA", color: "#EA580C", icon: alertIcon },
};

// Unread-item glow, color-coded per category (rgb triplet used by the pulsing
// box-shadow animation below) — stays on continuously until marked read.
const UNREAD_GLOW = {
  confirmed:                { bg: "#ECFDF5", border: "#6EE7B7", text: "#059669", rgb: "16,185,129"  },
  refund_initiated:         { bg: "#FEFCE8", border: "#FDE68A", text: "#A16207", rgb: "234,179,8"  },
  refund_completed:         { bg: "#FEF2F2", border: "#FCA5A5", text: "#DC2626", rgb: "239,68,68"  },
  refund_rejected:          { bg: "#FEF2F2", border: "#FCA5A5", text: "#DC2626", rgb: "239,68,68"  },
  cancelled:                { bg: "#FEF2F2", border: "#FCA5A5", text: "#DC2626", rgb: "239,68,68"  },
  cruise_request_submitted: { bg: "#EEF2FF", border: "#A5B4FC", text: "#4338CA", rgb: "79,70,229"  },
  cruise_request_accepted:  { bg: "#ECFDF5", border: "#6EE7B7", text: "#059669", rgb: "16,185,129" },
  cruise_request_rejected:  { bg: "#FFF7ED", border: "#FCD34D", text: "#D97706", rgb: "234,179,8"  },
  partner_request_submitted:{ bg: "#EEF2FF", border: "#A5B4FC", text: "#4338CA", rgb: "79,70,229"  },
  support_ticket_raised:    { bg: "#FFF7ED", border: "#FDBA74", text: "#C2410C", rgb: "234,88,12"  },
};
const DEFAULT_UNREAD_GLOW = { bg: "#FFF3E0", border: "#FFA726", text: "#EA580C", rgb: "255,167,38" };

const relativeTime = (iso) => {
  if (!iso) return "";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
};

/* ─── Reusable dropdown ───────────────────────────── */
function Dropdown({ value, options, onChange, variant = "light" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  /* close on outside click */
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const getVariantStyles = () => {
    switch (variant) {
      case "blue":
        return "bg-[#2563EB] text-white border-[#2563EB] hover:bg-[#1d4ed8]";
      case "dark":
        return "bg-[#111827] text-white border-[#111827] hover:bg-black";
      case "light":
      default:
        return "bg-white text-[#374151] border-gray-200 hover:border-gray-400";
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((p) => !p)}
        className={`flex items-center justify-between gap-2 w-[130px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${getVariantStyles()}`}
      >
        <span className="truncate text-left flex-1">
          {value}
        </span>
        <ChevronDown size={16} className={`transition-transform shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-[calc(100%+6px)] left-0 z-50 bg-white border border-gray-200 rounded-xl shadow-lg w-full py-1">
          {options.map((opt) => (
            <button
              key={opt}
              onClick={() => { onChange(opt); setOpen(false); }}
              className={`w-full text-left px-3 py-2 text-xs transition-colors hover:bg-gray-50 ${
                opt === value ? "font-semibold text-[#2563EB]" : "text-[#374151]"
              }`}
            >
              <span className="block truncate">{opt}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Main Component ──────────────────────────────── */
export default function AlertsNotification({ onClose, liveTick, onReadChange }) {
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState("All");
  const [timeFilter,     setTimeFilter]     = useState("All Time");
  const [loading,        setLoading]        = useState(true);
  const [summary,        setSummary]        = useState({ low_availability: 0, high_demand: 0, booking_notification: 0 });
  const [lowAlerts,      setLowAlerts]      = useState([]);
  const [highAlerts,     setHighAlerts]     = useState([]);
  const [events,         setEvents]         = useState([]);

  const loadEvents = () => {
    fetch(`${BASE}/notification/events`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setEvents)
      .catch(() => setEvents([]));
  };

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    fetch(`${BASE}/notification?time_filter=${encodeURIComponent(timeFilter)}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (ignore || !data) return;
        setSummary(data.summary || { low_availability: 0, high_demand: 0, booking_notification: 0 });
        setLowAlerts(data.low_availability || []);
        setHighAlerts(data.high_demand || []);
      })
      .catch(() => {})
      .finally(() => !ignore && setLoading(false));
    loadEvents();
    return () => { ignore = true; };
  }, [timeFilter]);

  // A new notification was pushed over the websocket while this panel is open — refresh the list live.
  useEffect(() => {
    if (liveTick > 0) loadEvents();
  }, [liveTick]);

  // A notification is read once it's clicked; "Mark all as read" clears them
  // all at once (opening this popup marks nothing)
  const unreadEvents = events.filter((e) => !e.is_read).length;
  const [markingAll, setMarkingAll] = useState(false);
  const markAllRead = async () => {
    setMarkingAll(true);
    try {
      const r = await fetch(`${BASE}/notification/events/read-all`, { method: "POST", credentials: "include" });
      if (r.ok) setEvents((prev) => prev.map((e) => ({ ...e, is_read: true })));
    } catch { /* nothing changed — the list and badge stay as they are */ }
    setMarkingAll(false);
    onReadChange?.();
  };

  const handleEventClick = async (event) => {
    // Informational alerts (a traveler's unanswered FAQ question) have no
    // section to navigate to — the admin reads the question and clicking it
    // clears it from the list for good.
    if (!event.section) {
      setEvents((prev) => prev.filter((e) => e.id !== event.id));
      try {
        await fetch(`${BASE}/notification/events/${event.id}`, { method: "DELETE", credentials: "include" });
      } catch {
        loadEvents(); // put it back if the dismiss didn't stick
      }
      onReadChange?.();
      return;
    }

    try {
      await fetch(`${BASE}/notification/events/${event.id}/read`, { method: "POST", credentials: "include" });
    } catch {
      /* navigate even if marking-as-read fails */
    }
    onClose?.();
    const section = event.section || "bookings";
    const ref = encodeURIComponent(event.reference || "");
    if (section === "cruise_requests") {
      navigate(`/partner-management?highlight=${ref}&section=requests`);
    } else if (section === "partner_applications") {
      navigate(`/partner-management?highlight=${ref}&section=partner_applications`);
    } else if (section === "support_tickets") {
      navigate(`/help?highlight=${ref}`);
    } else if (section === "partner_payouts") {
      navigate("/partner-management", { state: { scrollTo: "sec-partner-payouts" } });
    } else {
      navigate(`/bookings?highlight=${ref}&section=${section}`);
    }
  };

  /* which sections to show based on selected category */
  const showLow     = activeCategory === "All" || activeCategory === "Low Availability";
  const showHigh    = activeCategory === "All" || activeCategory === "High Demand";
  const showBooking = activeCategory === "All" || activeCategory === "Booking Notification";

  /* summary counts */
  const summaryCards = [
    {
      label: "Low Availability",
      count: summary.low_availability,
      bg: "linear-gradient(180deg, #FFF7ED 0%, #FFEDD4 100%)",
      border: "#FFD6A8",
      icon: alertIcon,
    },
    {
      label: "High Demand",
      count: summary.high_demand,
      bg: "linear-gradient(180deg, #FAF5FF 0%, #F3E8FF 100%)",
      border: "#E9D4FF",
      icon: revenueIcon,
    },
    {
      label: "Booking Notification",
      count: summary.booking_notification,
      bg: "linear-gradient(180deg, #EFF6FF 0%, #DBEAFE 100%)",
      border: "#BEDBFF",
      icon: bookingIcon,
    },
  ];

  return (
    <div className="bg-[#f7f9fa] min-h-screen w-full pb-8">

      {/* ── Header ── */}
      <div className="py-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center mb-1">
            <div className="w-12 h-9 flex items-center justify-center shrink-0">
              <img src={icAlertIcon} alt="alert" className="w-13 h-13 object-contain" />
            </div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl mb-2 font-bold text-[#101828]">Alerts &amp; Notification</h1>
          </div>
          <p className="text-sm text-[#4A5565] ml-12 mt-2">
            Stay updated with your booking alerts and system notifications.
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="w-8 h-8 mt-1 mr-3 sm:mr-6 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 transition-colors shrink-0"
        >
          <X size={16} className="text-gray-600" />
        </button>
      </div>

      {/* ── Filters row ── */}
      <div className="bg-white rounded-xl mt-3 px-6 py-4 flex flex-col gap-3 shadow-sm">
        {/* label */}
        <span className="text-sm font-bold text-[#101828] flex items-center gap-2.5">
          <img src={icFilterIcon} alt="filter" className="w-4 h-4 object-contain" />
          Filters:
        </span>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Category dropdown (default "All") */}
          <Dropdown
            value={activeCategory}
            options={categoryOptions}
            onChange={setActiveCategory}
            variant="blue"
          />

          {/* Time dropdown */}
          <Dropdown
            value={timeFilter}
            options={timeFilterOptions}
            onChange={setTimeFilter}
            variant="dark"
          />
        </div>
      </div>

      {/* ── Alert Summary ── */}
      <div className="bg-white rounded-xl mt-3 px-6 py-5 shadow-sm">
        <h2 className="text-base font-semibold text-[#111827] mb-4">Alert Summary</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
          {summaryCards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl p-4 flex flex-col gap-3 border"
              style={{ 
                background: card.bg,
                borderColor: card.border
              }}
            >
              <div className="flex items-center gap-2">
                <img src={card.icon} alt="" className="w-7 h-7 object-contain" />
                <span className="text-sm text-[#374151]">{card.label}</span>
              </div>
              <p className="text-3xl font-bold ml-[1.5%] text-[#111827]">{card.count}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Low Availability Alerts ── */}
      {showLow && (
        <div className="bg-white rounded-xl mt-3 px-6 py-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <img src={icLowListIcon} alt="low availability" className="w-5 h-5 object-contain" />
            <h2 className="text-base font-semibold text-[#111827]">Low Availability Alerts</h2>
          </div>
          <div className="border-b border-[#E4E7EC] mb-4"></div>
          <div className="space-y-3">
            {loading ? (
              <p className="text-sm text-gray-400 py-2">Loading…</p>
            ) : lowAlerts.length === 0 ? (
              <p className="text-sm text-gray-400 py-2">No low-availability cruises right now.</p>
            ) : lowAlerts.map((alert, i) => (
              <div
                key={i}
                className="flex items-center gap-3 bg-[#FFF7ED] rounded-xl px-4 py-3 border-l-[4px] border-l-[#FF5C00]"
              >
                <img src={cruiseIcon} alt="" className="w-5 h-5 object-contain shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#111827]">{alert.name}</p>
                  <p className="text-xs text-[#6B7280]">{alert.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── High Demand Alerts ── */}
      {showHigh && (
        <div className="bg-white rounded-xl mt-3 px-6 py-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <img src={icHighListIcon} alt="high demand" className="w-5 h-5 object-contain" />
            <h2 className="text-base font-semibold text-[#111827]">High Demand Alerts</h2>
          </div>
          <div className="border-b border-[#E4E7EC] mb-4"></div>
          <div className="space-y-3">
            {loading ? (
              <p className="text-sm text-gray-400 py-2">Loading…</p>
            ) : highAlerts.length === 0 ? (
              <p className="text-sm text-gray-400 py-2">No high-demand cruises right now.</p>
            ) : highAlerts.map((alert, i) => (
              <div
                key={i}
                className="flex items-center gap-3 bg-[#FAF5FF] rounded-xl px-4 py-3.5 border-l-[4px] border-l-[#A855F7]"
              >
                <span className="w-2 h-2 rounded-full bg-[#A855F7] shrink-0" />
                <p className="text-sm text-[#3C3565] font-medium">{alert.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Booking Activity Notification ── */}
      {showBooking && (
        <div className="bg-white rounded-xl mt-3 px-6 py-5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <img src={icBookingListIcon} alt="booking notification" className="w-5 h-5 object-contain" />
            <h2 className="text-base font-semibold text-[#111827]">Booking Activity Notification</h2>
            {unreadEvents > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-red-500 text-white text-[11px] font-semibold">
                {unreadEvents} unread
              </span>
            )}
            <button
              type="button"
              onClick={markAllRead}
              disabled={!unreadEvents || markingAll}
              className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#2563EB] text-[#2563EB] bg-white hover:bg-[#EFF6FF] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <CheckCheck size={14} />
              {markingAll ? "Marking…" : "Mark all as read"}
            </button>
          </div>
          <div className="border-b border-[#E4E7EC] mb-4"></div>
          <div className="space-y-3">
            {loading ? (
              <p className="text-sm text-gray-400 py-2">Loading…</p>
            ) : events.length === 0 ? (
              <p className="text-sm text-gray-400 py-2">No recent booking activity.</p>
            ) : events.map((event) => {
              const style = EVENT_STYLE[event.type] || ACTIVITY_STYLES.confirmed;
              const isNew = !event.is_read;
              const glow = UNREAD_GLOW[event.type] || DEFAULT_UNREAD_GLOW;
              return (
                <div
                  key={event.id}
                  onClick={() => handleEventClick(event)}
                  className={`flex items-center justify-between rounded-xl px-4 py-3.5 border transition-all cursor-pointer hover:opacity-90 ${isNew ? "notif-unread-glow" : ""}`}
                  style={{
                    backgroundColor: isNew ? glow.bg : style.bg,
                    borderColor: isNew ? glow.border : style.border,
                    ...(isNew ? { "--glow-rgb": glow.rgb } : {}),
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <img src={style.icon} alt="" className="w-10 h-10 object-contain shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111827] break-words">{event.title}</p>
                      <p className="text-xs font-semibold break-words" style={{ color: isNew ? glow.text : style.color }}>
                        {event.message}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-[#6B7280] font-medium mr-1 shrink-0">{relativeTime(event.created_at)}</span>
                </div>
              );
            })}
          </div>
          <style>{`
            @keyframes notif-glow-pulse {
              0%, 100% { box-shadow: 0 0 6px rgba(var(--glow-rgb), 0.35); }
              50%      { box-shadow: 0 0 14px rgba(var(--glow-rgb), 0.65); }
            }
            .notif-unread-glow {
              animation: notif-glow-pulse 1.6s ease-in-out infinite;
            }
          `}</style>
        </div>
      )}

      {/* ── Empty state when nothing matches ── */}
      {!showLow && !showHigh && !showBooking && (
        <div className="bg-white rounded-xl mt-3 px-6 py-12 shadow-sm text-center">
          <HiMiniBell size={36} className="text-gray-300 mx-auto mb-3" />
          <p className="text-sm text-gray-400">No alerts for this category.</p>
        </div>
      )}

    </div>
  );
}
