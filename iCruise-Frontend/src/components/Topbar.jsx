import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Search, Plus, ChevronDown, X, Camera, Save, Menu, LogOut, Globe, User, MessageSquare } from "lucide-react";
import { HiMiniBell } from "react-icons/hi2";
import { useNavigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import AlertsNotification from "../pages/dashboard/AlertsNotification";
import PartnerAlertNotification from "../pages/partner/PartnerAlertNotification";
import SupportCenterChat from "../pages/dashboard/SupportCenterChat";
import ConfirmLogoutModal from "./ConfirmLogoutModal";
import PartnerAccountModal from "./PartnerAccountModal";
import { logoutSession } from "../utils/session";
import { useChatInbox } from "../hooks/useChatInbox";
import SearchSuggest from "./SearchSuggest";
import { defaultSuggest } from "../utils/searchSuggest";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const WS_URL = BASE.replace(/^http/, "ws") + "/notification/events/ws";

// Searchable tables/sections on the partner side. Typing part of a name shows the
// matching tables in a dropdown; selecting one jumps to that page and scrolls to it.
const PARTNER_TABLES = [
  { label: "All Listings",              page: "Listings",              route: "/partner/listing",            anchor: "sec-all-listings" },
  { label: "Add / Modify Cruise",       page: "Listings",              route: "/partner/listing",            anchor: "sec-all-listings" },
  { label: "Cruise Pricing Management", page: "Listings",              route: "/partner/listing",            anchor: "sec-pricing" },
  { label: "My Cruise Requests",        page: "Listings",              route: "/partner/listing",            anchor: "sec-requests" },
  { label: "Booking Management",        page: "Bookings",              route: "/partner/bookings",           anchor: "sec-booking-management" },
  { label: "All Bookings",              page: "Bookings",              route: "/partner/bookings",           anchor: "sec-booking-management" },
  { label: "Booking Insights",          page: "Bookings",              route: "/partner/bookings",           anchor: "sec-booking-insights" },
  { label: "Earnings & Payouts",        page: "Bookings",              route: "/partner/bookings",           anchor: "sec-earnings-payouts" },
  { label: "Cruise Details",            page: "Cruise Details",        route: "/partner/cruise-details" },
  { label: "Cabin Details & Seat Blocking", page: "Cruise Details",    route: "/partner/cruise-details" },
  { label: "Revenue & Growth by Month", page: "Revenue & Commission",  route: "/partner/revenue-commission", anchor: "sec-revenue-growth" },
  { label: "Occupancy % by Month",      page: "Revenue & Commission",  route: "/partner/revenue-commission", anchor: "sec-occupancy" },
  { label: "Revenue By Demand Level",   page: "Revenue & Commission",  route: "/partner/revenue-commission", anchor: "sec-demand" },
  { label: "Help & Support",            page: "Help & Support",        route: "/partner/ratings" },
  { label: "Ratings & Reviews",         page: "Help & Support",        route: "/partner/ratings" },
];

// Searchable tables/sections on the admin side. Same live-filter behaviour as the
// partner list — typing part of a name shows matching modules in a dropdown.
const ADMIN_TABLES = [
  // Listings page
  { label: "Listings",                  page: "Listings",             route: "/listing" },
  { label: "All Listings",              page: "Listings",             route: "/listing", anchor: "sec-listings" },
  { label: "Add / Modify Cruise",       page: "Listings",             route: "/listing", anchor: "sec-listings" },
  { label: "Cruise Pricing Management", page: "Listings",             route: "/listing", anchor: "sec-pricing" },
  { label: "Recommendation Management", page: "Listings",             route: "/listing", anchor: "sec-recommendations" },
  { label: "Discount Management",       page: "Listings",             route: "/listing", anchor: "sec-discounts" },
  // Bookings page
  { label: "Bookings",                  page: "Bookings",             route: "/bookings" },
  { label: "Booking Management",        page: "Bookings",             route: "/bookings", anchor: "bookings" },
  { label: "Payment List",              page: "Bookings",             route: "/bookings", anchor: "payment" },
  { label: "Booking Insights",          page: "Bookings",             route: "/bookings", anchor: "insights" },
  { label: "Partner Listings",          page: "Bookings",             route: "/bookings", anchor: "partner-listings" },
  { label: "Refunds & Cancellations",   page: "Bookings",             route: "/bookings", anchor: "refunds" },
  // Revenue & Commission page
  { label: "Revenue & Commission",      page: "Revenue & Commission", route: "/revenue-commission" },
  { label: "Commission",                page: "Revenue & Commission", route: "/revenue-commission" },
  { label: "Occupancy % by Month",      page: "Revenue & Commission", route: "/revenue-commission", anchor: "sec-occupancy" },
  { label: "Revenue & Commission Management", page: "Revenue & Commission", route: "/revenue-commission", anchor: "revenue-commission-management" },
  { label: "Partner Payouts",           page: "Revenue & Commission", route: "/revenue-commission", anchor: "revenue-commission-management" },
  // Partner Management page
  { label: "Partner Management",        page: "Partner Management",   route: "/partner-management" },
  { label: "Partner Request Management",page: "Partner Management",   route: "/partner-management", anchor: "sec-partner-requests" },
  { label: "Partner Applications",      page: "Partner Management",   route: "/partner-management" },
  { label: "Partner's Cruise Details",  page: "Partner Management",   route: "/partner-management", anchor: "sec-partner-cruises" },
  { label: "Partner Payouts",           page: "Partner Management",   route: "/partner-management", anchor: "sec-partner-payouts" },
  // Agency Management page
  { label: "Agency Management",         page: "Agency Management",    route: "/agency-management" },
  { label: "Distribution Agencies",     page: "Agency Management",    route: "/agency-management" },
  // Help & Support page
  { label: "Help & Support",            page: "Help & Support",       route: "/help" },
  { label: "Support Requests",          page: "Help & Support",       route: "/help", anchor: "sec-support-requests" },
  { label: "FAQ Management",            page: "Help & Support",       route: "/help", anchor: "sec-faqs" },
  { label: "FAQ",                       page: "Help & Support",       route: "/help", anchor: "sec-faqs" },
  { label: "Announcements",             page: "Help & Support",       route: "/help", anchor: "sec-announcements" },
  { label: "Ratings & Reviews",         page: "Help & Support",       route: "/dashboard/ratings" },
];

export default function Topbar({ setOpenSidebar, onLiveNotification }) {
  const navigate = useNavigate();
  const isPartner = sessionStorage.getItem("icruise_role") === "partner";
  const [showAlerts, setShowAlerts] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  // Phones: the search box is narrow — a short placeholder ("Search…" instead of
  // the hint with examples, which showed as "Searc")
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 639px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const onChange = (e) => setNarrow(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const [searchErr, setSearchErr] = useState("");

  // Profile dropdown + logout confirmation
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showPartnerAccountModal, setShowPartnerAccountModal] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const { unread: chatUnread, tick: chatTick } = useChatInbox();
  const accountMenuRef = useRef(null);

  useEffect(() => {
    if (!showAccountMenu) return;
    const handleClickOutside = (event) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target)) {
        setShowAccountMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showAccountMenu]);

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    await logoutSession();
    setLoggingOut(false);
    setShowLogoutModal(false);
    navigate("/admin-partner-login", { replace: true });
  };

  // Constrain pinch-zoom on admin/partner screens only (Topbar is rendered on
  // every admin/partner page, never on traveler-facing ones) — a finger pinch
  // can't zoom in past the normal fit-to-screen size, and can't zoom out past
  // 75%. This only affects the page's own touch/pinch scaling via the viewport
  // meta tag; it has no effect on the browser's own Ctrl+/- or pinch-to-zoom
  // chrome-level zoom, which is untouched. Reverted on unmount so navigating
  // to a traveler-facing page restores normal, unconstrained zoom.
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    const previous = meta.getAttribute("content");
    meta.setAttribute(
      "content",
      "width=device-width, initial-scale=1.0, minimum-scale=0.75, maximum-scale=1.0, user-scalable=yes"
    );
    return () => {
      meta.setAttribute("content", previous);
    };
  }, []);

  // Allow letters, numbers, spaces and the common table-name symbols (& _ - .),
  // so names like "Help & Support" or "Revenue & Commission" are searchable. Any
  // other special character raises a real-time validation error and pauses search.
  const onSearchChange = (val) => {
    setGlobalSearch(val);
    // Allow letters, numbers, spaces and the common table-name symbols:
    // & _ - . | / \ ( ) < >
    if (/[^a-zA-Z0-9\s&_.|/\\()<>-]/.test(val)) {
      setSearchErr("Only letters, numbers and & _ - . | / \\ ( ) < > symbols are allowed.");
    } else {
      setSearchErr("");
    }
  };

  // Live suggestions: tables whose name (or page) matches the typed text — see
  // SearchSuggest. Admin and partner each search their own module list.
  const searchTables = isPartner ? PARTNER_TABLES : ADMIN_TABLES;
  const searchOptions = searchTables.map((t) => ({ key: `${t.page}-${t.label}`, text: t.label, kind: t.page, table: t }));
  const exactTables = () => {
    const { list, fuzzy } = defaultSuggest(searchOptions, globalSearch.trim().toLowerCase(), { matchKind: true });
    return fuzzy ? [] : list.map((o) => o.table);
  };

  const goToTable = (t) => {
    setGlobalSearch("");
    setSearchErr("");
    navigate(t.route, { state: { scrollTo: t.anchor } });
  };

  // Enter (when no suggestion was picked with the arrows): the first matching table
  const handleSearch = (e) => {
    if (e.key !== "Enter" || e.defaultPrevented) return;
    if (searchErr) return; // don't act on invalid input
    const matches = exactTables();
    if (matches.length > 0) { goToTable(matches[0]); return; }
    if (isPartner) return;
    // Admin: keyword-based fallback when nothing matched the table list
    const query = globalSearch.toLowerCase();
    if (query.includes("commission")) {
      navigate("/revenue-commission", { state: { scrollTo: "commission" } });
    } else if (query.includes("revenue")) {
      navigate("/revenue-commission");
    } else if (query.includes("insight")) {
      navigate("/bookings", { state: { scrollTo: "insights" } });
    } else if (query.includes("payment")) {
      navigate("/bookings", { state: { scrollTo: "payment" } });
    } else if (query.includes("refund") || query.includes("cancel")) {
      navigate("/bookings", { state: { scrollTo: "refunds" } });
    } else if (query.includes("booking")) {
      navigate("/bookings");
    } else if (query.includes("partner")) {
      navigate("/partner-management");
    } else if (query.includes("faq")) {
      navigate("/help", { state: { scrollTo: "sec-faqs" } });
    } else if (query.includes("announce")) {
      navigate("/help", { state: { scrollTo: "sec-announcements" } });
    } else if (query.includes("help") || query.includes("support")) {
      navigate("/help");
    } else if (query.includes("admin") || query.includes("dashboard") || query.includes("listing")) {
      navigate("/dashboard");
    }
    // No keyword match: the live dropdown already shows "No matching table" inline,
    // so we intentionally show no browser alert/popup.
  };
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveTick, setLiveTick] = useState(0);
  const wsRef = useRef(null);
  const onLiveNotificationRef = useRef(onLiveNotification);
  onLiveNotificationRef.current = onLiveNotification;

  // Profile state
  const [profile, setProfile] = useState({ full_name: null, email: null, mobile_number: "", profile_image: null });
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [editName, setEditName] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const photoInputRef = useRef(null);

  useEffect(() => {
    fetch(`${BASE}/auth/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setProfile({ id: d.id ?? null, full_name: d.full_name || "", email: d.email || "", mobile_number: d.mobile_number || "", profile_image: d.profile_image || null });
      })
      .catch(() => {});
  }, []);

  const openProfileModal = () => {
    setEditName(profile.full_name);
    setEditMobile(profile.mobile_number);
    setShowProfileModal(true);
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      e.target.value = "";
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${BASE}/auth/me/upload-photo`, { method: "POST", credentials: "include", body: form });
      if (res.ok) {
        const data = await res.json();
        setProfile((p) => ({ ...p, profile_image: data.profile_image }));
      }
    } catch { /**/ }
    finally { setUploading(false); e.target.value = ""; }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${BASE}/auth/me`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: editName, mobile_number: editMobile }),
      });
      if (res.ok) {
        const data = await res.json();
        setProfile((p) => ({ ...p, full_name: data.full_name || p.full_name, mobile_number: data.mobile_number || p.mobile_number }));
        setShowProfileModal(false);
      }
    } catch { /**/ }
    finally { setSaving(false); }
  };

  // The admin account has no name of its own — it's always shown as "Admin".
  const displayName = profile.full_name || (isPartner ? "—" : "Admin");

  const avatarSrc = profile.profile_image
    ? (profile.profile_image.startsWith("http")
        ? profile.profile_image
        : `${BASE.replace(/\/+$/, "")}/${profile.profile_image.replace(/^\/+/, "")}`)
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.full_name || (isPartner ? "User" : "Admin"))}&size=80&background=2563EB&color=fff`;

  const refreshUnreadCount = useCallback(() => {
    fetch(`${BASE}/notification/events/unread-count`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { count: 0 }))
      .then((data) => setUnreadCount(data.count || 0))
      .catch(() => {});
  }, []);

  // Opening the alerts popup marks nothing as read: a notification is read
  // only once it's clicked, or with the popup's "Mark all as read" — the
  // badge keeps the overall unread count until then.
  const openAlerts = () => setShowAlerts(true);
  const closeAlerts = () => {
    setShowAlerts(false);
    refreshUnreadCount();
  };

  // Live push: instant badge/list updates the moment a new notification is created.
  // Falls back to a 30s poll below in case the socket is ever down.
  useEffect(() => {
    let cancelled = false;
    let retryTimer = null;
    let socket = null;

    const connect = () => {
      if (cancelled) return;
      socket = new WebSocket(WS_URL);
      wsRef.current = socket;

      // Closing a socket while it's still CONNECTING logs a noisy (harmless)
      // "closed before connection is established" warning — StrictMode's
      // mount->cleanup->mount dance in dev hits this every time. Deferring the
      // close to onopen avoids it while still tearing the socket down.
      socket.onopen = () => {
        if (cancelled) socket.close();
      };
      socket.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          // Admin must not react to partner-scoped notifications (partner_id != null)
          if (!isPartner && msg.partner_id != null) return;
          // Partners must not react to admin-only notifications (partner_id == null)
          if (isPartner && msg.partner_id == null) return;
        } catch { /* not JSON — let it through */ }
        refreshUnreadCount();
        setLiveTick((t) => t + 1);
        onLiveNotificationRef.current?.();
      };
      socket.onclose = () => {
        if (!cancelled) retryTimer = setTimeout(connect, 3000);
      };
      socket.onerror = () => socket.close();
    };

    connect();
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      if (socket && socket.readyState === WebSocket.OPEN) socket.close();
    };
  }, [refreshUnreadCount]);

  useEffect(() => {
    refreshUnreadCount();
    const interval = setInterval(refreshUnreadCount, 30000);
    return () => clearInterval(interval);
  }, [refreshUnreadCount]);

  return (
    <>
    {/* Frozen at the top of the page while it scrolls (admin + partner) */}
    <div className="sticky top-0 z-40 bg-[#f5f7fa]/95 backdrop-blur-sm px-4 md:px-6 pt-4 md:pt-6 pb-2 md:pb-3">
      <div className="flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <button
            onClick={() => setOpenSidebar && setOpenSidebar(true)}
            className="lg:hidden shrink-0 w-9 h-9 flex items-center justify-center rounded-lg bg-white hover:bg-gray-100 transition-colors"
            aria-label="Open menu"
          >
            <Menu size={20} className="text-gray-600" />
          </button>
          <SearchSuggest
            className="flex-1 min-w-0 max-w-sm"
            value={searchErr ? "" : globalSearch}
            options={searchOptions}
            matchKind
            onPick={(o) => goToTable(o.table)}
          >
            {(input) => (
              <>
                <div className={`flex items-center bg-white px-3 sm:px-4 py-2 rounded-lg border min-w-0 ${searchErr ? "border-red-400" : "border-transparent"}`}>
                  <Search size={18} className={`shrink-0 ${searchErr ? "text-red-400" : "text-gray-400"}`} />
                  <input
                    type="text"
                    aria-label={isPartner ? "Search tables" : "Search modules"}
                    placeholder={narrow ? "Search…" : isPartner ? "Search tables (e.g. pricing, revenue, requests)..." : "Search modules (e.g. commission, insights)..."}
                    className="ml-1.5 sm:ml-2 outline-none w-full min-w-0"
                    value={globalSearch}
                    maxLength={50}
                    onChange={(e) => onSearchChange(e.target.value)}
                    {...input}
                    onKeyDown={(e) => { input.onKeyDown(e); handleSearch(e); }}
                  />
                </div>

                {/* Real-time validation error */}
                {searchErr && (
                  <p className="absolute top-full left-0 mt-1 text-[11px] text-red-500 bg-white px-2 py-1 rounded shadow-sm z-50">{searchErr}</p>
                )}
              </>
            )}
          </SearchSuggest>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 xl:gap-5 shrink-0">
          {!isPartner && (
            <button
              onClick={() => navigate("/smarttrip", { state: { reset: true } })}
              className="cursor-pointer flex items-center gap-2 bg-[#2563EB] text-white px-3 py-2 md:px-4 rounded-lg"
              title="Smart Trip Planner Setup"
            >
              <Plus size={16} />
              <span className="hidden xl:inline">Smart Trip Planner Setup</span>
            </button>
          )}

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <img
              src={avatarSrc}
              className="w-8 h-8 rounded-full object-cover cursor-pointer shrink-0"
              onClick={openProfileModal}
              alt="avatar"
            />
            <div className="hidden lg:block max-w-[160px] min-w-0">
              <p className="text-sm font-medium truncate" title={displayName}>
                {profile.full_name === null ? (
                  <span className="inline-block w-24 h-3 bg-gray-200 rounded animate-pulse" />
                ) : (
                  displayName
                )}
              </p>
              <p className="text-xs text-gray-400 truncate" title={profile.email || ""}>
                {profile.email === null ? (
                  <span className="inline-block w-32 h-2.5 bg-gray-100 rounded animate-pulse" />
                ) : (
                  profile.email
                )}
              </p>
            </div>
            <div className="relative shrink-0" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setShowAccountMenu((prev) => !prev)}
                className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-200 hover:bg-gray-300 transition-colors cursor-pointer"
                aria-haspopup="menu"
                aria-expanded={showAccountMenu}
                aria-label="Account menu"
              >
                <ChevronDown
                  size={16}
                  className={`text-gray-600 transition-transform duration-200 ${showAccountMenu ? "rotate-180" : ""}`}
                />
              </button>

              {showAccountMenu && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 w-64 sm:w-72 bg-white rounded-2xl shadow-2xl border border-gray-100 p-3 z-50"
                >
                  <div className="flex items-center gap-3 p-2 pb-3 mb-2 border-b border-gray-100">
                    <div className="w-10 h-10 rounded-full bg-[#4C1D95] flex items-center justify-center text-white shrink-0">
                      <User size={20} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900 truncate">{displayName}</p>
                      <p className="text-xs text-gray-400 font-medium truncate">
                        {isPartner
                          ? `Partner ID: ${profile.id != null ? `P-${String(profile.id).padStart(6, "0")}` : "—"}`
                          : "Administrator"}
                      </p>
                    </div>
                  </div>

                  {isPartner && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowAccountMenu(false);
                        setShowPartnerAccountModal(true);
                      }}
                      className="w-full flex items-center gap-3 p-2 rounded-xl text-sm font-semibold text-gray-800 hover:bg-gray-100/80 transition-colors cursor-pointer mb-1"
                    >
                      <span className="w-9 h-9 rounded-xl bg-[#525B6C] flex items-center justify-center text-white shrink-0">
                        <Globe size={18} />
                      </span>
                      Partner Account Details
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAccountMenu(false);
                      setShowLogoutModal(true);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-xl text-sm font-semibold text-gray-800 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#FF6600] flex items-center justify-center text-white shrink-0">
                      <LogOut size={18} />
                    </span>
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Support chat — live unread badge from the per-user inbox socket */}
          <button
            onClick={() => setShowChat(true)}
            className="relative w-9 h-9 flex items-center justify-center rounded-full bg-[#EAF1FF] ring-1 ring-[#2563EB]/25 hover:bg-[#DCE7FF] transition-colors shrink-0"
            title="Support Chat"
          >
            <MessageSquare size={18} className="text-[#2563EB]" />
            {chatUnread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold shadow-sm animate-pulse">
                {chatUnread > 9 ? "9+" : chatUnread}
              </span>
            )}
          </button>

          <button
            onClick={openAlerts}
            className="relative w-9 h-9 flex items-center justify-center rounded-full bg-[#EAF1FF] ring-1 ring-[#2563EB]/25 hover:bg-[#DCE7FF] transition-colors shrink-0"
            title="Alerts & Notifications"
          >
            <HiMiniBell size={18} className="text-[#2563EB]" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-semibold leading-none ring-2 ring-white">
                {unreadCount > 999 ? "999+" : unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>

    </div>

    {/* Popups open at page level. Inside the frozen bar (which blurs what is
        behind it) a full-screen popup would be cut to the bar's height and
        couldn't cover the sidebar. */}
    {createPortal(
      <>
      <ConfirmLogoutModal
        isOpen={showLogoutModal}
        loading={loggingOut}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={handleConfirmLogout}
      />

      {isPartner && (
        <PartnerAccountModal
          isOpen={showPartnerAccountModal}
          onClose={() => setShowPartnerAccountModal(false)}
          partnerName={profile.full_name || ""}
        />
      )}

      <AnimatePresence>
        {showChat && <SupportCenterChat onClose={() => setShowChat(false)} liveTick={chatTick} role={isPartner ? "partner" : "admin"} />}
      </AnimatePresence>

      {/* Hidden file input for photo upload */}
      <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />

      {/* Profile view/edit modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4" onClick={() => setShowProfileModal(false)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-[360px] p-5 sm:p-6 relative max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setShowProfileModal(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
              <X size={18} />
            </button>
            <h2 className="text-base font-semibold text-gray-800 mb-5">My Profile</h2>

            {/* Avatar */}
            <div className="flex flex-col items-center mb-5">
              <div className="relative w-20 h-20 mb-2">
                <img src={avatarSrc} className="w-20 h-20 rounded-full object-cover border-2 border-blue-100" alt="avatar" />
                <button
                  onClick={() => !uploading && photoInputRef.current?.click()}
                  className="absolute bottom-0 right-0 w-7 h-7 bg-blue-500 rounded-full flex items-center justify-center shadow"
                  title="Change photo"
                >
                  {uploading
                    ? <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <Camera size={13} color="white" />}
                </button>
              </div>
              <p className="text-xs text-gray-400">All image formats accepted</p>
            </div>

            {/* Fields — the admin account only has a photo to edit (saved as
                soon as it's picked); its name is fixed as "Admin". */}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-gray-500 mb-1 block">Full Name</label>
                {isPartner ? (
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400"
                    placeholder="Enter full name"
                  />
                ) : (
                  <input
                    value={displayName}
                    disabled
                    className="w-full border border-gray-100 rounded-lg px-3 py-2 text-sm bg-gray-50 text-gray-500 cursor-not-allowed"
                  />
                )}
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500 mb-1 block">Email</label>
                <input
                  value={profile.email}
                  disabled
                  className="w-full border border-gray-100 rounded-lg px-3 py-2 text-sm bg-gray-50 text-gray-400 cursor-not-allowed"
                />
              </div>
              {isPartner && (
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">Mobile Number</label>
                  <input
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400"
                    placeholder="Enter mobile number"
                  />
                </div>
              )}
            </div>

            {isPartner && (
              <button
                onClick={handleSaveProfile}
                disabled={saving}
                className="mt-5 w-full flex items-center justify-center gap-2 bg-blue-500 hover:bg-blue-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-60"
              >
                {saving ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Save size={15} />}
                {saving ? "Saving..." : "Save Changes"}
              </button>
            )}
          </div>
        </div>
      )}

      {showAlerts && (
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/30 backdrop-blur-sm">
          <div className="max-w-5xl mx-auto px-6">
            {isPartner ? (
              <PartnerAlertNotification onClose={closeAlerts} liveTick={liveTick} onReadChange={refreshUnreadCount} />
            ) : (
              <AlertsNotification onClose={closeAlerts} liveTick={liveTick} onReadChange={refreshUnreadCount} />
            )}
          </div>
        </div>
      )}
      </>,
      document.body
    )}
    </>
  );
}
