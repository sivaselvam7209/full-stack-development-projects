import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Download,
  ChevronDown,
  Globe,
  Menu,
  X,
  Camera,
  Pencil,
  LogOut,
  MessageSquare,
} from "lucide-react";
import { AnimatePresence } from "framer-motion";
import ConfirmLogoutModal from "../../components/ConfirmLogoutModal.jsx";
import SupportCenterChat from "../dashboard/SupportCenterChat.jsx";
import { useChatInbox } from "../../hooks/useChatInbox";
import { logoutSession } from "../../utils/session";
import dashTravelLogo from "../../assets/dashTravelLogo.png";
import dashTraveldrop from "../../assets/dashTraveldrop.png";
import dashTravelUpcom from "../../assets/dashTravelUpcom.png";
import dashTravelcomp from "../../assets/dashTravelcomp.png";
import dashTravelSaved from "../../assets/dashTravelSaved.png";
import myBookingsIcon from "../../assets/myBookings.png";
import SavedIcon from "../../assets/Saved.png";
import WalletIcon from "../../assets/traveller_wallet.png";
import travellerStarIcon from "../../assets/traveller_star.png";
import ProfileIcon from "../../assets/profile.png";
import LuxuryCruise from "../../assets/LuxuryCruise.png";
import allBookingsIcon from "../../assets/allBookings.png";
import BookingDetailsModal from "./viewBooking.jsx";
import CancelBookingFlow from "./cancelBooking.jsx";
import ETicket from "../../components/generateItenarary/ETicket.jsx";
import PaymentFlow from "../../components/generateItenarary/PaymentFlow.jsx";
import Footer from "../../components/Footer.jsx";
import chatbotIcon from "../../assets/Chatbot_travellerDash.png";
import savedHeartIcon from "../../assets/saved_heart.png";
import DashboardChatbot from "./dashboardChatbot.jsx";
import EnableNotificationsPrompt from "../../components/EnableNotificationsPrompt.jsx";
import usePriceRefresh from "../../hooks/usePriceRefresh";
import UserAvatar, { EditableAvatar } from "../../components/UserAvatar.jsx";
import useProfilePhotoUpload from "../../hooks/useProfilePhotoUpload";
import { profileImageUrl, PROFILE_PHOTO_EVENT } from "../../utils/profileImage";
import i18n from "../../i18n/i18n";
import WalletSection from "./WalletSection.jsx";
import RateYourTrip from "./RateYourTrip.jsx";

// ── Navbar ──────────────────────────────────────────────────────────────────
const BASE = import.meta.env.VITE_API_BASE_URL || "";

const LANGUAGES = [
  { code: "en", label: "EN - ENGLISH" },
  { code: "ar", label: "AR - ARABIC" },
];

const Navbar = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [menuOpen, setMenuOpen] = useState(false);
  // Contact Us → the contact details in the footer below (as the site's header does)
  const goToContact = (e) => {
    e.preventDefault();
    setMenuOpen(false);
    document.getElementById("footer-contact")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const [cruiseOpen, setCruiseOpen] = useState(false);
  const [destOpen, setDestOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [mobileCruiseOpen, setMobileCruiseOpen] = useState(false);
  const [mobileDestOpen, setMobileDestOpen] = useState(false);
  const [cruises, setCruises] = useState([]);
  const [userName, setUserName] = useState("");
  const [userNameAr, setUserNameAr] = useState("");
  const [photo, setPhoto] = useState(null);   // profile photo path, for the avatar
  const [email, setEmail] = useState("");
  const photoUpload = useProfilePhotoUpload();   // change the photo from the menu
  const [profileOpen, setProfileOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const { unread: chatUnread, tick: chatTick } = useChatInbox();
  const navigate = useNavigate();
  const cruiseRef = useRef(null);
  const destRef = useRef(null);
  const langRef = useRef(null);
  const profileRef = useRef(null);

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    await logoutSession();
    setLoggingOut(false);
    setShowLogoutModal(false);
    navigate("/login", { replace: true });
  };

  useEffect(() => {
    fetch(`${BASE}/cruises/public`, {
      credentials: "include",
      headers: { "Accept-Language": i18n.language?.startsWith("ar") ? "ar" : "en" },
    })
      .then((r) => r.json())
      .then((data) => Array.isArray(data) && setCruises(data))
      .catch(() => {});

    fetch(`${BASE}/auth/me`, {
      credentials: "include",
      headers: { "Accept-Language": i18n.language?.startsWith("ar") ? "ar" : "en" },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.full_name) setUserName(data.full_name);
        if (data?.full_name_ar) setUserNameAr(data.full_name_ar);
        setPhoto(data?.profile_image || null);
        setEmail(data?.email || "");
      })
      .catch(() => {});
  }, [i18n.language]);

  // A new photo (from this menu or the Profile tab) shows here straight away
  useEffect(() => {
    const onPhoto = (e) => setPhoto(e.detail || null);
    window.addEventListener(PROFILE_PHOTO_EVENT, onPhoto);
    return () => window.removeEventListener(PROFILE_PHOTO_EVENT, onPhoto);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (cruiseRef.current && !cruiseRef.current.contains(e.target)) setCruiseOpen(false);
      if (destRef.current && !destRef.current.contains(e.target)) setDestOpen(false);
      if (langRef.current && !langRef.current.contains(e.target)) setLangOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const destinations = (() => {
    const seen = new Map();
    cruises.forEach((c) => {
      if (c.destination && !seen.has(c.destination)) {
        seen.set(c.destination, c.destination_ar || "");
      }
    });
    return [...seen.entries()].map(([en, ar]) => ({ en, ar }));
  })();
  const activeUserName = (isAr && userNameAr) || userName;
  const displayName = activeUserName ? activeUserName.split(" ")[0] : t("dt_traveler_fallback");

  return (
    <>
    <nav className="bg-[#EAF1FA] border-b border-[#d0e2f5] px-6 py-3 flex items-center justify-between sticky top-0 z-40">
      <input {...photoUpload.inputProps} />
      <div className="flex items-center gap-2">
        <img src={dashTravelLogo} alt="iCruiseEgypt" className="h-9 w-9" />
        <div>
          <p className="text-[17px] font-semibold text-[#3869EB] leading-tight">iCruiseEgypt</p>
          <p className="text-[10px] text-gray-400 leading-tight">{t("AI-Powered")}</p>
        </div>
      </div>

      {/* Full menu from laptop width; phones and tablets use the menu button */}
      <div className="hidden lg:flex items-center gap-6 text-[15px] text-[#313131] font-medium">
        <Link to="/" className="hover:text-[#3869EB] transition-colors">{t("Home")}</Link>

        <div className="relative" ref={cruiseRef}>
          <button
            onClick={() => { setCruiseOpen((p) => !p); setDestOpen(false); }}
            className="flex items-center gap-1.5 hover:text-[#3869EB] transition-colors"
          >
            {t("Cruises")}
            <img
              src={dashTraveldrop}
              alt="dropdown"
              className={`h-[9px] w-[9px] transition-transform ${cruiseOpen ? "rotate-180" : ""}`}
            />
          </button>
          {cruiseOpen && (
            <div className="absolute top-full mt-2 left-0 bg-white rounded-xl shadow-lg border border-gray-100 min-w-[220px] max-h-72 overflow-y-auto z-50">
              {cruises.length === 0 ? (
                <p className="px-4 py-3 text-sm text-gray-400">{t("dt_no_cruises_yet")}</p>
              ) : (
                cruises.map((c) => (
                  <Link
                    key={c.id}
                    to={`/explore?cruise=${c.id}`}
                    onClick={() => setCruiseOpen(false)}
                    className="block px-4 py-2.5 text-sm text-[#313131] hover:bg-blue-50 cursor-pointer"
                  >
                    {isAr && c.name_ar ? c.name_ar : c.name}
                    {c.destination && (
                      <span className="block text-[11px] text-gray-400">{isAr && c.destination_ar ? c.destination_ar : c.destination}</span>
                    )}
                  </Link>
                ))
              )}
            </div>
          )}
        </div>

        <div className="relative" ref={destRef}>
          <button
            onClick={() => { setDestOpen((p) => !p); setCruiseOpen(false); }}
            className="flex items-center gap-1.5 hover:text-[#3869EB] transition-colors"
          >
            {t("Destinations")}
            <img
              src={dashTraveldrop}
              alt="dropdown"
              className={`h-[9px] w-[9px] transition-transform ${destOpen ? "rotate-180" : ""}`}
            />
          </button>
          {destOpen && (
            <div className="absolute top-full mt-2 left-0 bg-white rounded-xl shadow-lg border border-gray-100 min-w-[180px] max-h-72 overflow-y-auto z-50">
              {destinations.length === 0 ? (
                <p className="px-4 py-3 text-sm text-gray-400">{t("dt_no_destinations_yet")}</p>
              ) : (
                destinations.map(({ en, ar }) => (
                  <Link
                    key={en}
                    to={`/explore?destination=${encodeURIComponent(en)}`}
                    onClick={() => setDestOpen(false)}
                    className="block px-4 py-2.5 text-sm text-[#313131] hover:bg-blue-50 cursor-pointer"
                  >
                    {isAr && ar ? ar : en}
                  </Link>
                ))
              )}
            </div>
          )}
        </div>

        <Link to="/about" className="hover:text-[#3869EB] transition-colors">{t("About Us")}</Link>
        <a href="#footer-contact" onClick={goToContact} className="hover:text-[#3869EB] transition-colors">{t("Contact Us")}</a>
      </div>

      <div className="hidden lg:flex items-center gap-4 text-sm text-[#313131]">
        <button
          type="button"
          onClick={() => setShowChat(true)}
          className="relative w-9 h-9 flex items-center justify-center rounded-full bg-[#EAF1FF] ring-1 ring-[#2563EB]/25 text-[#2563EB] hover:bg-[#DCE7FF] transition-colors"
          title={t("dt_support_chat")}
          aria-label={t("dt_support_chat")}
        >
          <MessageSquare size={18} />
          {chatUnread > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold shadow-sm animate-pulse">
              {chatUnread > 9 ? "9+" : chatUnread}
            </span>
          )}
        </button>
        <div className="relative" ref={langRef}>
          <button
            onClick={() => setLangOpen((p) => !p)}
            className="flex items-center gap-1.5 hover:text-[#3869EB] transition-colors"
          >
            <Globe size={15} />
            <span className={i18n.language === "en" ? "text-green-600 font-semibold" : "text-[#313131]"}>EN</span>
            <span className="text-gray-400">|</span>
            <span className={i18n.language === "ar" ? "text-green-600 font-semibold" : "text-[#313131]"}>AR</span>
            <ChevronDown size={13} className={`transition-transform ${langOpen ? "rotate-180" : ""}`} />
          </button>
          {langOpen && (
            <div className="absolute top-full mt-2 right-0 w-36 bg-white border border-gray-200 rounded-xl shadow-lg z-50 overflow-hidden">
              {LANGUAGES.map((lang) => (
                <div
                  key={lang.code}
                  onClick={() => { i18n.changeLanguage(lang.code); setLangOpen(false); }}
                  className={`px-4 py-2.5 text-sm cursor-pointer hover:bg-[#D9E7F9] transition-colors ${
                    i18n.language === lang.code ? "bg-[#D9E7F9] text-[#0160B5] font-semibold" : "text-gray-700"
                  }`}
                >
                  {lang.label}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((p) => !p)}
            className="flex items-center gap-2 font-semibold hover:text-[#3869EB] transition-colors"
            aria-haspopup="menu"
            aria-expanded={profileOpen}
          >
            <UserAvatar name={activeUserName} src={profileImageUrl(photo)} size={32} />
            {displayName}
            <ChevronDown size={13} className={`transition-transform ${profileOpen ? "rotate-180" : ""}`} />
          </button>
          {profileOpen && (
            <div
              role="menu"
              className="absolute top-full mt-2 end-0 w-72 max-w-[calc(100vw_-_2rem)] bg-white border border-gray-100 rounded-2xl shadow-xl z-50 p-1.5"
            >
              {/* Who's signed in — click the photo to change it */}
              <div className="flex items-center gap-3 px-3 pt-3 pb-3">
                <EditableAvatar
                  name={activeUserName}
                  src={profileImageUrl(photo)}
                  size={52}
                  busy={photoUpload.busy}
                  onClick={photoUpload.choose}
                  label={t("dt_change_photo")}
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[#1a1a2e] truncate">{activeUserName || displayName}</p>
                  {email && <p className="text-xs text-gray-400 truncate" dir="ltr">{email}</p>}
                </div>
              </div>
              {photoUpload.error && <p className="px-3 pb-2 text-xs text-[#FF0D0D]">{photoUpload.error}</p>}
              <div className="h-px bg-gray-100 my-1 mx-2" />
              <button
                type="button"
                role="menuitem"
                onClick={() => { setProfileOpen(false); setShowLogoutModal(true); }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-gray-700 hover:bg-red-50 hover:text-red-600 rounded-xl transition-colors"
              >
                <LogOut size={17} className="text-red-500" />
                {t("dt_logout")}
              </button>
            </div>
          )}
        </div>
      </div>

      <button
        className="lg:hidden"
        aria-label="Menu"
        aria-expanded={menuOpen}
        onClick={() => {
          setMenuOpen((p) => !p);
          setMobileCruiseOpen(false);
          setMobileDestOpen(false);
        }}
      >
        {menuOpen ? <X size={22} /> : <Menu size={22} />}
      </button>

      {menuOpen && (
        <div className="absolute top-full left-0 w-full max-h-[75vh] overflow-y-auto bg-white border-t border-gray-100 py-4 px-6 flex flex-col gap-3 text-sm text-[#313131] shadow-md lg:hidden">
          <Link to="/" onClick={() => setMenuOpen(false)}>{t("Home")}</Link>

          <div>
            <button
              type="button"
              onClick={() => setMobileCruiseOpen((p) => !p)}
              className="flex items-center gap-1.5 font-medium mb-1.5"
            >
              {t("Cruises")}
              <ChevronDown size={13} className={`transition-transform ${mobileCruiseOpen ? "rotate-180" : ""}`} />
            </button>
            {mobileCruiseOpen && (
              <div className="flex flex-col gap-1.5 pl-3 text-gray-500">
                {cruises.length === 0
                  ? <span className="text-gray-400">{t("dt_no_cruises_yet")}</span>
                  : cruises.map((c) => (
                      <Link key={c.id} to={`/explore?cruise=${c.id}`} onClick={() => { setMenuOpen(false); setMobileCruiseOpen(false); }} className="hover:text-[#3869EB] transition-colors">
                        {isAr && c.name_ar ? c.name_ar : c.name}
                      </Link>
                    ))}
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setMobileDestOpen((p) => !p)}
              className="flex items-center gap-1.5 font-medium mb-1.5"
            >
              {t("Destinations")}
              <ChevronDown size={13} className={`transition-transform ${mobileDestOpen ? "rotate-180" : ""}`} />
            </button>
            {mobileDestOpen && (
              <div className="flex flex-col gap-1.5 pl-3 text-gray-500">
                {destinations.length === 0
                  ? <span className="text-gray-400">{t("dt_no_destinations_yet")}</span>
                  : destinations.map(({ en, ar }) => (
                      <Link key={en} to={`/explore?destination=${encodeURIComponent(en)}`} onClick={() => { setMenuOpen(false); setMobileDestOpen(false); }} className="hover:text-[#3869EB] transition-colors">
                        {isAr && ar ? ar : en}
                      </Link>
                    ))}
              </div>
            )}
          </div>

          <Link to="/about" onClick={() => setMenuOpen(false)}>{t("About Us")}</Link>
          <a href="#footer-contact" onClick={goToContact}>{t("Contact Us")}</a>
          <button
            type="button"
            onClick={() => { setMenuOpen(false); setShowChat(true); }}
            className="flex items-center gap-2 font-medium text-start"
          >
            <MessageSquare size={15} /> {t("dt_support_chat")}
            {chatUnread > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold animate-pulse">
                {chatUnread > 9 ? "9+" : chatUnread}
              </span>
            )}
          </button>
          <hr />
          <div>
            <p className="text-xs text-gray-400 mb-2">{t("dt_language")}</p>
            <div className="flex flex-col gap-1">
              {LANGUAGES.map((lang) => (
                <div
                  key={lang.code}
                  onClick={() => { i18n.changeLanguage(lang.code); setMenuOpen(false); }}
                  className={`px-3 py-2 text-sm rounded cursor-pointer ${
                    i18n.language === lang.code
                      ? "bg-[#D9E7F9] text-[#0160B5] font-semibold"
                      : "text-gray-700 hover:bg-gray-100"
                  }`}
                >
                  {lang.label}
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <EditableAvatar
              name={activeUserName}
              src={profileImageUrl(photo)}
              size={44}
              busy={photoUpload.busy}
              onClick={photoUpload.choose}
              label={t("dt_change_photo")}
            />
            <div className="min-w-0">
              <p className="font-semibold truncate">{activeUserName || displayName}</p>
              <button
                type="button"
                onClick={photoUpload.choose}
                disabled={photoUpload.busy}
                className="text-xs font-medium text-[#3869EB] disabled:opacity-60"
              >
                {photoUpload.busy ? t("dt_uploading") : t("dt_change_photo")}
              </button>
            </div>
          </div>
          {photoUpload.error && <p className="text-xs text-[#FF0D0D] -mt-2">{photoUpload.error}</p>}
          <button
            type="button"
            onClick={() => { setMenuOpen(false); setShowLogoutModal(true); }}
            className="flex items-center gap-2 text-red-500 font-medium"
          >
            <LogOut size={15} /> {t("dt_logout")}
          </button>
        </div>
      )}
    </nav>

    {/* Rendered outside <nav>: the sticky nav's z-index would otherwise trap
        these fixed modals beneath other floating dashboard elements. */}
    <AnimatePresence>
      {showChat && <SupportCenterChat onClose={() => setShowChat(false)} liveTick={chatTick} role="traveler" />}
    </AnimatePresence>
    <ConfirmLogoutModal
      isOpen={showLogoutModal}
      loading={loggingOut}
      onClose={() => setShowLogoutModal(false)}
      onConfirm={handleConfirmLogout}
      dir={isAr ? "rtl" : "ltr"}
      title={t("dt_logout_title")}
      message={t("dt_logout_message")}
      rememberTitle={t("dt_logout_remember_title")}
      rememberText={t("dt_logout_remember_text")}
      cancelText={t("dt_logout_cancel")}
      confirmText={t("dt_logout")}
    />
    </>
  );
};

// ── Stat Card ─────────────────────────────────────────────────────────────────
const StatCard = ({ value, label, img }) => (
  <div className="bg-white rounded-2xl p-5 flex items-center justify-between shadow-sm border border-gray-100 flex-1 min-w-[140px]">
    <div>
      <p className="text-2xl font-semibold text-[#313131]">{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{label}</p>
    </div>
    <img src={img} alt={label} className="h-10 w-10 object-contain" />
  </div>
);

// ── Status Badge ──────────────────────────────────────────────────────────────
const StatusBadge = ({ status }) => {
  const { t } = useTranslation();
  const map = {
    Confirmed: "bg-green-100 text-green-600",
    Completed: "bg-blue-100 text-[#2563EB]",
    Pending:   "bg-yellow-100 text-yellow-600",
    Cancelled: "bg-red-100 text-red-500",
    Upcoming:  "bg-purple-100 text-purple-600",
  };
  return (
    <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${map[status] ?? "bg-gray-100 text-gray-500"}`}>
      {FILTER_LABEL_KEYS[status] ? t(FILTER_LABEL_KEYS[status]) : status}
    </span>
  );
};

const formatDate = (dateStr) => {
  if (!dateStr) return "—";

  // SeShat "flexible dates" bookings store this literal English sentence as
  // the departure_date — it's not a real date, so translate it as text.
  if (/^my dates are flexible$/i.test(dateStr.trim())) {
    return i18n.t("flexible_dates_opt");
  }

  // DD-MM-YYYY (legacy sample data format)
  const ddmmyyyy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(dateStr);
  if (ddmmyyyy) {
    const monthNames = ["January","February","March","April","May","June",
                        "July","August","September","October","November","December"];
    const [, day, month, year] = ddmmyyyy;
    return `${day} ${monthNames[parseInt(month, 10) - 1]} ${year}`;
  }

  // ISO / any format the Date constructor understands (real backend dates)
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString(i18n.language, { day: "numeric", month: "long", year: "numeric" });
  }

  return dateStr; // unrecognized format — show as-is rather than crash
};

// focus: set when a push notification opened this booking
// (/dashboardTraveller?booking=REF[&view=refund]) — scroll to it and open its
// details, or its refund tracker for a refund push
const BookingCard = ({ booking, onCancelled, onPaid, focus, onFocused }) => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const { status, title: titleEn, title_ar, operator: operatorEn, operator_ar, price, id, date, endDate, passengers, payment, image, cabinType } = booking;
  const title = isAr && title_ar ? title_ar : titleEn;
  const operator = isAr && operator_ar ? operator_ar : operatorEn;
  const [showModal, setShowModal]           = useState(false);
  const [showCancelFlow, setShowCancelFlow] = useState(false);
  const [showETicket, setShowETicket]       = useState(false);
  const [showPendingNotice, setShowPendingNotice] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [isRated, setIsRated] = useState(Boolean(booking.isRated));
  // Continue Booking (pending only): reopens the existing payment step for this
  // already-created booking reference — no new booking is created
  const [showPayment, setShowPayment] = useState(false);
  const [showPayConfirmation, setShowPayConfirmation] = useState(false);
  const paidRef = useRef(false);
  const isCancelled = status === "Cancelled";
  const isPending   = status === "Pending";
  // A completed trip only offers View Details and (until it has been rated)
  // Rate your Trip — its rating then shows inside View Details.
  const isCompleted = status === "Completed";
  // Only a confirmed (payment received), not yet completed booking can be
  // cancelled — a pending one has nothing to refund yet, so clicking Cancel
  // just explains why instead of opening the refund/policy flow.
  const canCancel   = status === "Confirmed";
  const canDownload = status === "Confirmed";
  const canRate = isCompleted && !isRated;

  const handleCancelClick = () => {
    if (canCancel) setShowCancelFlow(true);
    else if (isPending) setShowPendingNotice(true);
  };

  const cardRef = useRef(null);
  const [highlight, setHighlight] = useState(false);
  useEffect(() => {
    if (!focus) return undefined;
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (focus.refund && isCancelled) setShowCancelFlow(true);
    setHighlight(true);
    onFocused?.();
    return undefined;
  }, [focus]);
  useEffect(() => {
    if (!highlight) return undefined;
    const timer = setTimeout(() => setHighlight(false), 3000);
    return () => clearTimeout(timer);
  }, [highlight]);

  return (
    <>
      <div ref={cardRef} className={`bg-white rounded-2xl overflow-hidden shadow-sm border flex flex-col sm:flex-row transition-shadow ${
        highlight ? "border-[#3869EB] ring-2 ring-[#3869EB]/40" : "border-gray-100"}`}>
        <div className="sm:w-[220px] w-full h-48 sm:h-auto flex-shrink-0 overflow-hidden">
          <img
            src={image}
            alt={title}
            className="w-full h-full object-cover"
            onError={(e) => { e.currentTarget.src = LuxuryCruise; }}
          />
        </div>
        <div className="flex-1 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <StatusBadge status={status} />
              <h3 className="text-xl font-semibold text-[#313131] mt-1">{title}</h3>
              <p className="text-sm text-[#313131]">{operator}</p>
            </div>
            <p className="text-xl font-semibold text-[#03206C]">{price}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-2 gap-x-4 text-sm">
            <div>
              <p className="text-[#313131] text-xs">{t("dt_booking_id")}</p>
              <p className="font-semibold text-[#313131]">{id}</p>
            </div>
            <div>
              <p className="text-[#313131] text-xs">{t("dt_date")}</p>
              <p className="font-semibold text-[#313131]">{formatDate(date)}</p>
            </div>
            <div>
              <p className="text-[#313131] text-xs">{t("dt_passengers")}</p>
              <p className="font-semibold text-[#313131]">{passengers}</p>
            </div>
            <div>
              <p className="text-[#313131] text-xs">{t("dt_payment")}</p>
              <p className="font-semibold text-[#313131]">{payment === "PAID" ? t("payment_paid") : payment === "UNPAID" ? t("payment_unpaid") : payment}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowModal(true)}
              className="bg-[#1a1a2e] text-white text-xs font-medium px-4 py-2 rounded-lg hover:bg-[#16213e] transition-colors"
            >
              {t("se_view_details")}
            </button>
            {canCancel && (
              <button
                onClick={handleCancelClick}
                className="bg-[#FF4D4D] text-white text-xs font-medium px-4 py-2 rounded-lg hover:bg-red-600 transition-colors"
              >
                {t("dt_cancel_booking")}
              </button>
            )}
            {isPending && (
              <button
                onClick={() => setShowPayment(true)}
                className="bg-[#3869EB] text-white text-xs font-medium px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
              >
                {t("dt_continue_booking")}
              </button>
            )}
            {/* Only a paid booking that was cancelled has a refund to track */}
            {isCancelled && booking.hasRefund && (
              <button
                onClick={() => setShowCancelFlow(true)}
                className="bg-[#3869EB] text-white text-xs font-medium px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
              >
                {t("dt_track_refund")}
              </button>
            )}
            {canDownload && (
              <button
                onClick={() => setShowETicket(true)}
                className="bg-[#3869EB] text-white text-xs font-medium px-4 py-2 rounded-lg flex items-center gap-1.5 hover:bg-blue-700 transition-colors"
              >
                <Download size={13} /> {t("dt_download_eticket")}
              </button>
            )}
            {canRate && (
              <button
                onClick={() => setShowRating(true)}
                className="bg-gradient-to-r from-[#1748df] to-[#5798f5] text-white text-xs font-medium px-4 py-2 rounded-lg flex items-center gap-1.5 hover:opacity-90 transition-opacity"
              >
                <img src={travellerStarIcon} alt="" className="h-3.5 w-3.5 object-contain" /> {t("dt_rate_trip")}
              </button>
            )}
          </div>
        </div>
      </div>

      {showRating && (
        <RateYourTrip
          booking={{ ...booking, title, operator }}
          onClose={() => setShowRating(false)}
          onSubmitted={() => setIsRated(true)}
        />
      )}

      {showModal && (
        <BookingDetailsModal
          booking={booking}
          onClose={() => setShowModal(false)}
          onCancelClick={() => { setShowModal(false); handleCancelClick(); }}
          onDownloadClick={() => { setShowModal(false); setShowETicket(true); }}
          onRatingClick={() => { setShowModal(false); setShowRating(true); }}
          onContinueClick={() => { setShowModal(false); setShowPayment(true); }}
          canContinue={isPending}
          canCancel={canCancel}
          canDownload={canDownload}
          canRate={canRate}
          showRating={isCompleted && isRated}
        />
      )}
      {showCancelFlow && (
        <CancelBookingFlow
          booking={booking}
          onClose={() => setShowCancelFlow(false)}
          onCancelled={(bookingId) => { onCancelled?.(bookingId); }}
          initialStage={isCancelled ? "tracking" : "policy"}
        />
      )}
      {showETicket && (
        <ETicket
          bookingRef={id}
          cruiseName={title}
          shipName={operator}
          travelDates={`${formatDate(date)} - ${formatDate(endDate)}`}
          cabinType={cabinType || t("se_std_cabin")}
          duration={booking.duration || booking.cruise_duration}
          onClose={() => setShowETicket(false)}
        />
      )}
      {showPayment && (
        <PaymentFlow
          total={booking.totalAmount}
          bookingRef={id}
          realBookingRef={id}
          bookingPayload={{
            cruise_id:      booking.cruiseId,
            cruise_name:    titleEn,
            cabin_type:     cabinType,
            departure_date: date,
            return_date:    endDate,
            duration:       booking.duration,
            duration_text:  booking.duration,
          }}
          travelerData={{
            name:     booking.travelerName,
            email:    booking.travelerEmail,
            contact:  booking.travelerContact,
            age:      booking.travelerAge,
            passport: booking.travelerPassport,
          }}
          cruiseName={title}
          image={image}
          destination={(isAr && booking.destination_ar) || booking.destination || ""}
          duration={booking.duration}
          travelDates={endDate ? `${date} - ${endDate}` : (date || "")}
          selectedCabin={cabinType || "Standard"}
          initialPhase={5}
          showConfirmation={showPayConfirmation}
          setShowConfirmation={setShowPayConfirmation}
          onPaymentSuccess={() => { paidRef.current = true; }}
          onBack={() => setShowPayment(false)}
          onClose={() => {
            setShowPayment(false);
            // Paid → reload so this booking shows as Confirmed
            if (paidRef.current) { paidRef.current = false; onPaid?.(); }
          }}
        />
      )}
      {showPendingNotice && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-6 text-center shadow-2xl" dir={isAr ? "rtl" : "ltr"}>
            <p className="text-lg font-bold text-[#1a1a2e] mb-2">{t("dt_cancel_pending_title")}</p>
            <p className="text-sm text-gray-600 mb-6 leading-relaxed">{t("dt_cancel_pending_msg")}</p>
            <button
              onClick={() => setShowPendingNotice(false)}
              className="bg-[#3869EB] text-white text-sm font-semibold px-6 py-2.5 rounded-xl hover:bg-blue-700 transition-colors"
            >
              {t("dt_cancel_pending_ok")}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

// ── Tab ───────────────────────────────────────────────────────────────────────
// Phones: icon above a small label, so all four tabs fit across the screen
// (Profile used to be pushed off the edge) · sm up: the pill with icon + label
const Tab = ({ label, icon, active, onClick }) => (
  <button
    onClick={onClick}
    className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1.5 py-2 sm:px-5 sm:py-2.5 rounded-xl sm:rounded-full text-[11px] leading-tight text-center sm:text-sm font-medium transition-all sm:whitespace-nowrap min-w-0
      ${active
        ? "bg-[#FAFAFA] text-[#3869EB] shadow-sm"
        : "text-[#313131] hover:text-[#3869EB]"
      }`}
  >
    <img
      src={icon}
      alt={label}
      className="h-[18px] w-[18px] object-contain transition-all"
      style={active ? {
        filter: "invert(35%) sepia(90%) saturate(1200%) hue-rotate(204deg) brightness(95%) contrast(95%)"
      } : {
        filter: "brightness(0)"
      }}
    />
    {label}
  </button>
);

// ── Profile validators (mirrors the signup CreateAccount.jsx rules) ─────────
const ALLOWED_DOMAINS = [
  "gmail.com","outlook.com","hotmail.com","live.com","msn.com",
  "yahoo.com","yahoo.co.in","yahoo.co.uk",
  "icloud.com","me.com","mac.com",
  "aol.com","protonmail.com","proton.me",
  "zoho.com","gmx.com","yandex.com","mail.com",
  "rediffmail.com","indiatimes.com","in.com",
  "thestackly.com",
];

// Country code → expected local digit count (same table as signup)
const CC_DIGITS = {
  "1":10,"7":10,"20":10,"27":9,"30":10,"31":9,"32":9,"33":9,"34":9,
  "36":9,"39":10,"40":10,"41":9,"43":10,"44":10,"45":8,"46":9,"47":8,
  "48":9,"49":11,"51":9,"52":10,"54":10,"55":11,"56":9,"57":10,"58":10,
  "60":9,"61":9,"62":10,"63":10,"64":9,"65":8,"66":9,"81":10,"82":10,
  "84":9,"86":11,"90":10,"91":10,"92":10,"93":9,"94":9,"95":9,"98":10,
  "212":9,"213":9,"216":8,"218":9,"234":10,"249":9,"251":9,"254":9,
  "255":9,"256":9,"260":9,"263":9,"351":9,"352":9,"353":9,"355":9,
  "356":8,"357":8,"358":9,"359":9,"370":8,"371":8,"372":7,"380":9,
  "381":9,"385":9,"386":8,"387":8,"420":9,"421":9,"880":10,"886":9,
  "960":7,"961":8,"962":9,"963":9,"964":10,"965":8,"966":9,"967":9,
  "968":8,"970":9,"971":9,"972":9,"973":8,"974":8,"977":10,"994":9,
  "995":9,"996":9,"998":9,
};

// Keep only characters valid inside an email (single @), like signup's sanitizeEmail
const sanitizeEmail = (value) => {
  let hasAt = false;
  return value.split("").filter((ch) => {
    if (ch === "@") { if (hasAt) return false; hasAt = true; return true; }
    return /[a-zA-Z0-9._%+-]/.test(ch);
  }).join("");
};

// Reject sequential runs of 4+ chars (abcd / dcba) — same rule as signup validateName
const hasSequentialRun = (str) => {
  const lower = (str || "").toLowerCase().replace(/\s+/g, "");
  for (let i = 0; i <= lower.length - 4; i++) {
    let asc = true, desc = true;
    for (let j = i; j < i + 3; j++) {
      if (lower.charCodeAt(j + 1) !== lower.charCodeAt(j) + 1) asc = false;
      if (lower.charCodeAt(j + 1) !== lower.charCodeAt(j) - 1) desc = false;
    }
    if (asc || desc) return true;
  }
  return false;
};

const NAME_MIN = 3;
const NAME_MAX = 30;
// Let the user type a bit past the 30-letter limit so the validation error shows,
// but still guard against runaway paste input.
const NAME_INPUT_CAP = 60;

const validateNameField = (val, label) => {
  const v = (val || "").trim();
  if (!v) return `${label} is required.`;
  if (!/^[a-zA-Z؀-ۿ\s]+$/.test(v)) return `${label} can only contain letters.`;
  if (v.length < NAME_MIN) return `${label} must be at least ${NAME_MIN} letters.`;
  if (v.length > NAME_MAX) return `${label} cannot exceed ${NAME_MAX} letters.`;
  if (hasSequentialRun(v)) return `${label} cannot contain sequential letters (e.g. abcd).`;
  return "";
};

const validateEmailField = (val) => {
  const v = (val || "").trim();
  if (!v) return "Email is required.";
  if (v.length > 254) return "Email is too long.";
  if (!v.includes("@")) return "Email must contain @.";
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(v)) return "Enter a valid email address.";
  const [local, domainRaw] = v.split("@");
  const domain = domainRaw?.toLowerCase();
  if (!ALLOWED_DOMAINS.includes(domain)) return "Please use a valid email domain (e.g. gmail.com).";
  if (hasSequentialRun(local)) return "Email cannot contain sequential characters (e.g. abcd).";
  return "";
};

const validatePhoneField = (val) => {
  const v = (val || "").trim();
  if (!v) return "Phone number is required.";
  if (!v.startsWith("+")) return "Include the country code (e.g. +91).";
  const digits = v.slice(1).replace(/[\s\-()]/g, "");
  if (!/^\d+$/.test(digits)) return "Phone number can only contain digits.";
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    if (CC_DIGITS[code] !== undefined) {
      const local = digits.slice(len);
      const expected = CC_DIGITS[code];
      if (local.length !== expected)
        return `Enter ${expected} digits after +${code} (you entered ${local.length}).`;
      return "";
    }
  }
  if (digits.length < 7 || digits.length > 15) return "Enter a valid phone number.";
  return "";
};

// ── Saved cruise card (wired to real saved-cruises backend) ─────────────────
const SavedCruiseCard = ({ cruise, onUnsave }) => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const title = isAr && cruise.title_ar ? cruise.title_ar : cruise.title;
  return (
  <div className="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 flex flex-col">
    <div className="relative h-56 w-full overflow-hidden">
      <img
        src={cruise.image || LuxuryCruise}
        alt={title}
        className="w-full h-full object-cover"
        onError={(e) => { e.currentTarget.src = LuxuryCruise; }}
      />
      <button
        onClick={() => onUnsave(cruise.id)}
        aria-label={t("dt_remove_from_saved")}
        className="absolute top-3 right-3 flex items-center justify-center h-9 w-9 rounded-full bg-white/90 shadow-sm hover:scale-105 transition-transform"
      >
        <img src={savedHeartIcon} alt={t("dt_saved_cruises")} className="h-5 w-5 object-contain" />
      </button>
    </div>
    <div className="p-5 flex flex-col gap-3">
      <h3 className="text-[19px] font-bold text-[#1a1a2e] leading-snug line-clamp-2">{title}</h3>
      <p className="text-[#5E6282]">
        <span className="text-[17px] font-semibold text-[#1a1a2e]">{cruise.price}</span>
        <span className="text-[13px] text-[#5E6282]"> {t("se_per_person")}</span>
      </p>
      <a
        href={`/explore?cruise=${cruise.id}`}
        className="w-full text-center bg-gradient-to-r from-[#3869EB] via-[#6C4CE0] to-[#E08A3E] text-white text-[13px] font-semibold py-3 rounded-xl hover:opacity-90 transition-opacity"
      >
        {t("se_book_now")}
      </a>
    </div>
  </div>
  );
};

// ── Profile field (label + editable/read-only value) ────────────────────────
// Edit-mode inputs use the tinted blue style from the reference design.
const EDIT_INPUT_OK  = "border-[#4F6BED] bg-[#F4F6FF] focus:border-[#3869EB]";
const EDIT_INPUT_ERR = "border-[#FF0D0D] bg-red-50 focus:border-[#FF0D0D]";

const ProfileField = ({ label, value, editing, onChange, type = "text", maxLength, hasError }) => (
  <div className="flex flex-col gap-1.5">
    <label className="text-[13px] font-medium text-[#5E6282]">{label}</label>
    {editing ? (
      <input
        type={type}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full border rounded-xl px-4 py-2.5 text-[14px] text-[#1a1a2e] outline-none transition-colors ${hasError ? EDIT_INPUT_ERR : EDIT_INPUT_OK}`}
      />
    ) : (
      <p className="w-full border border-transparent bg-[#F7F9FC] rounded-xl px-4 py-2.5 text-[14px] text-[#1a1a2e]">
        {value || "—"}
      </p>
    )}
  </div>
);

// ── Booking mapping helpers ─────────────────────────────────────────────────
const STATUS_LABELS = {
  confirmed:       "Confirmed",
  completed:       "Completed",
  pending:         "Pending",
  pending_payment: "Pending",
  cancelled:       "Cancelled",
  cancel_requested: "Cancelled",   // cancelled by the traveler, its refund awaiting the admin
  initiated:       "Pending",
  cabin_selected:  "Pending",
  upcoming:        "Upcoming",
};

// image_url from the backend already starts with "/api/uploads/..." — strip the
// trailing /api from BASE (same convention as ETicket.jsx's QR code image) so we
// don't end up with a doubled "/api/api/uploads/..." path.
const resolveImageUrl = (path) =>
  !path ? null : /^https?:\/\//i.test(path) ? path : `${BASE.replace(/\/api\/?$/, "")}${path}`;

const parseBookingTime = (val) => {
  if (!val) return 0;
  if (typeof val === "number") return val;
  const ddmmyyyy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(val).trim());
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    return new Date(`${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T00:00:00Z`).getTime();
  }
  const t = new Date(val).getTime();
  return isNaN(t) ? 0 : t;
};

const sortBookingsByNewest = (list) =>
  [...list].sort((a, b) => {
    const timeA = parseBookingTime(a.createdAt || a.bookingDate);
    const timeB = parseBookingTime(b.createdAt || b.bookingDate);
    if (timeB !== timeA) return timeB - timeA;
    return String(b.id || "").localeCompare(String(a.id || ""), undefined, { numeric: true });
  });

const mapBooking = (b) => ({
  // A paid trip that has finished (one day after its last day) is Completed —
  // from then on it can be rated but no longer cancelled.
  status:     b.trip_status === "completed" && ["confirmed", "completed"].includes((b.booking_status || "").toLowerCase())
    ? "Completed"
    : STATUS_LABELS[(b.booking_status || "").toLowerCase()] || "Pending",
  title:      b.cruise_name || "Cruise Booking",
  title_ar:   b.cruise_name_ar || null,
  destination: b.destination || null,
  destination_ar: b.destination_ar || null,
  operator:   b.ship_name || "iCruise Partner Cruises",
  operator_ar: b.ship_name_ar || null,
  price:      `$${Number(b.total_amount || 0).toFixed(0)}`,
  totalAmount: Number(b.total_amount || 0),
  id:         b.booking_reference || b.id,
  booking_reference: b.booking_reference || b.id,
  bookingId:  b.booking_reference || b.id,
  duration:   b.cruise_duration || b.duration || null,
  cruise_duration: b.cruise_duration || b.duration || null,
  date:       b.departure_date,
  endDate:    b.return_date,
  passengers: String(b.number_of_guests ?? 1).padStart(2, "0"),
  // A refund exists only for a booking that was paid and then cancelled
  // (booking_refund_service) — it has a refund to track
  hasRefund:  Boolean(b.refund),
  // Paid: a "confirmed" / "completed" booking, or a cancelled one that was paid
  // first (it has a refund). Every other status (pending, pending_payment,
  // initiated, cabin_selected, or cancelled before paying) is UNPAID.
  payment:    ["confirmed", "completed"].includes((b.booking_status || "").toLowerCase()) || b.refund ? "PAID" : "UNPAID",
  paymentMethod: b.payment_method,   // "stripe" | "wallet" | ... — drives the cancel refund-destination choice
  cabinType:  b.cabin_type,
  ports:      Array.isArray(b.ports_of_call) ? b.ports_of_call : [],
  ports_ar:   Array.isArray(b.ports_of_call_ar) ? b.ports_of_call_ar : [],
  image:      resolveImageUrl(b.cruise_image) || LuxuryCruise,
  partnerName: b.partner_name || null,
  isRated:    b.is_rated || false,
  tripStatus: b.trip_status || "upcoming",
  createdAt:  b.created_at || b.booking_date || null,
  bookingDate: b.booking_date || null,
  // Used by Continue Booking (pending) to resume the payment step
  cruiseId:         b.cruise_id ?? null,
  travelerName:     b.traveler_name || "",
  travelerEmail:    b.traveler_email || "",
  travelerContact:  b.traveler_contact || "",
  travelerAge:      b.traveler_age ?? "",
  travelerPassport: b.traveler_passport || "",
});

const FILTER_OPTIONS = ["All Bookings", "Confirmed", "Completed", "Pending", "Cancelled"];
const FILTER_LABEL_KEYS = {
  "All Bookings": "dt_filter_all",
  "Confirmed":    "dt_filter_confirmed",
  "Completed":    "dt_filter_completed",
  "Pending":      "dt_filter_pending",
  "Cancelled":    "dt_filter_cancelled",
  "Upcoming":     "dt_upcoming_trips",
};

// ── Main Dashboard ────────────────────────────────────────────────────────────
const DashboardTraveller = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [activeTab, setActiveTab] = useState(() =>
    new URLSearchParams(window.location.search).get("tab")?.toLowerCase() === "wallet"
      ? "Wallet"
      : "My Bookings"
  );
  const [filter, setFilter]       = useState("All Bookings");
  const [filterOpen, setFilterOpen] = useState(false);
  const [bookings, setBookings]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [showChatbot, setShowChatbot] = useState(false);
  const { unread: chatUnread } = useChatInbox();

  // Saved cruises (wired to real backend: /traveler/saved-cruises)
  const [savedCruises, setSavedCruises] = useState([]);
  const [savedLoading, setSavedLoading] = useState(true);

  // Profile (wired to real backend: /auth/me)
  const [profile, setProfile]         = useState({ firstName: "", lastName: "", firstNameAr: "", lastNameAr: "", email: "", phone: "" });
  // Profile photo (Profile tab) — the same upload as the top-bar menu
  const [photo, setPhoto]             = useState(null);
  const photoUpload = useProfilePhotoUpload();
  useEffect(() => {
    const onPhoto = (e) => setPhoto(e.detail || null);
    window.addEventListener(PROFILE_PHOTO_EVENT, onPhoto);
    return () => window.removeEventListener(PROFILE_PHOTO_EVENT, onPhoto);
  }, []);
  const [profileDraft, setProfileDraft] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [profileErrors, setProfileErrors] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile]   = useState(false);
  const [saveError, setSaveError]           = useState("");

  // Email-change verification (OTP) — mirrors signup email verification
  const [emailVerified, setEmailVerified] = useState(true); // true until the email is changed
  const [otpSent, setOtpSent]     = useState(false);
  const [otpCode, setOtpCode]     = useState("");
  const [sendingOtp, setSendingOtp]   = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpMsg, setOtpMsg]       = useState("");   // info/success under the email box
  const [otpError, setOtpError]   = useState("");

  const emailChanged = profileDraft.email.trim().toLowerCase() !== (profile.email || "").trim().toLowerCase();

  // Real-time "already registered" checks (debounced), mirroring signup
  const emailDupTimer  = useRef(null);
  const mobileDupTimer = useRef(null);
  const [dupChecking, setDupChecking] = useState({ email: false, phone: false });

  const checkEmailDuplicate = (value) => {
    clearTimeout(emailDupTimer.current);
    const v = value.trim().toLowerCase();
    const changed = v !== (profile.email || "").trim().toLowerCase();
    if (!changed || validateEmailField(value)) { setDupChecking((d) => ({ ...d, email: false })); return; }
    setDupChecking((d) => ({ ...d, email: true }));
    emailDupTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE}/auth/me/check-email?email=${encodeURIComponent(v)}`, { credentials: "include" });
        const data = await res.json();
        if (data.exists) {
          setProfileErrors((e) => ({ ...e, email: "This email is already registered to another account." }));
          setEmailVerified(false);
        }
      } catch { /* silent */ }
      finally { setDupChecking((d) => ({ ...d, email: false })); }
    }, 500);
  };

  const checkMobileDuplicate = (value) => {
    clearTimeout(mobileDupTimer.current);
    const v = value.trim();
    if (validatePhoneField(value)) { setDupChecking((d) => ({ ...d, phone: false })); return; }
    setDupChecking((d) => ({ ...d, phone: true }));
    mobileDupTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE}/auth/me/check-mobile?mobile=${encodeURIComponent(v)}`, { credentials: "include" });
        const data = await res.json();
        if (data.exists) {
          setProfileErrors((e) => ({ ...e, phone: "This mobile number is already registered to another account." }));
        }
      } catch { /* silent */ }
      finally { setDupChecking((d) => ({ ...d, phone: false })); }
    }, 500);
  };

  // Save is allowed only when every field is filled, valid, unique, and (if the
  // email changed) verified — evaluated in real time.
  const profileComplete =
    profileDraft.firstName.trim() && profileDraft.lastName.trim() &&
    profileDraft.email.trim() && profileDraft.phone.trim();
  const canSaveProfile =
    !!profileComplete &&
    !Object.values(profileErrors).some(Boolean) &&
    !dupChecking.email && !dupChecking.phone &&
    (!emailChanged || emailVerified);

  // silent: a price refresh — no loading state, and a failed one keeps the list
  const loadSavedCruises = async ({ silent = false } = {}) => {
    if (!silent) setSavedLoading(true);
    try {
      const res = await fetch(`${BASE}/traveler/saved-cruises`, {
        credentials: "include",
        headers: { "Accept-Language": i18n.language?.startsWith("ar") ? "ar" : "en" },
      });
      if (!res.ok) { if (!silent) setSavedCruises([]); return; }
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.items || data.saved_cruises || []);
      setSavedCruises(list.map((c) => ({
        id:       c.id ?? c.cruise_id,
        title:    c.title || c.name || "Cruise",
        title_ar: c.title_ar || "",
        price:    c.price || c.starting_price || "",
        image:    resolveImageUrl(c.image || c.cruise_image || (Array.isArray(c.images) ? c.images[0] : null)) || LuxuryCruise,
      })));
    } catch {
      if (!silent) setSavedCruises([]);
    } finally {
      if (!silent) setSavedLoading(false);
    }
  };
  // The admin changed a price while this dashboard is open
  usePriceRefresh(() => loadSavedCruises({ silent: true }));

  const handleUnsave = async (cruiseId) => {
    setSavedCruises((prev) => prev.filter((c) => c.id !== cruiseId));
    try {
      await fetch(`${BASE}/traveler/save-cruise/${cruiseId}`, { method: "DELETE", credentials: "include" });
    } catch { /* revert on failure */ loadSavedCruises(); }
  };

  const loadProfile = async () => {
    try {
      const res = await fetch(`${BASE}/auth/me`, {
        credentials: "include",
        headers: { "Accept-Language": i18n.language?.startsWith("ar") ? "ar" : "en" },
      });
      if (!res.ok) return;
      const me = await res.json();
      const full = (me.full_name || me.name || "").trim();
      const [firstName, ...rest] = full.split(" ");
      const fullAr = (me.full_name_ar || "").trim();
      const [firstNameAr, ...restAr] = fullAr.split(" ");
      const next = {
        firstName: firstName || "",
        lastName:  rest.join(" ") || "",
        firstNameAr: fullAr ? (firstNameAr || "") : "",
        lastNameAr:  fullAr ? (restAr.join(" ") || "") : "",
        email:     me.email || "",
        phone:     me.mobile_number || me.phone || "",
      };
      setProfile(next);
      setProfileDraft(next);
      setPhoto(me.profile_image || null);
    } catch { /* ignore */ }
  };

  const resetVerification = () => {
    setEmailVerified(true);
    setOtpSent(false);
    setOtpCode("");
    setOtpMsg("");
    setOtpError("");
  };

  const startEditProfile = () => {
    // Seed the editable draft with whichever script the page is currently
    // showing (Arabic transliteration in AR mode, else the stored English
    // name) — the backend re-normalizes to English on save either way.
    setProfileDraft({
      ...profile,
      firstName: (isAr && profile.firstNameAr) || profile.firstName,
      lastName:  (isAr && profile.lastNameAr) || profile.lastName,
    });
    setProfileErrors({ firstName: "", lastName: "", email: "", phone: "" });
    setSaveError("");
    resetVerification();
    setEditingProfile(true);
  };

  const cancelEditProfile = () => {
    setEditingProfile(false);
    setProfileDraft(profile);
    setProfileErrors({ firstName: "", lastName: "", email: "", phone: "" });
    setSaveError("");
    resetVerification();
  };

  const onDraftChange = (field, value) => {
    setProfileDraft((p) => ({ ...p, [field]: value }));
    setSaveError("");
    if (field === "firstName") setProfileErrors((e) => ({ ...e, firstName: validateNameField(value, "First name") }));
    if (field === "lastName")  setProfileErrors((e) => ({ ...e, lastName: validateNameField(value, "Last name") }));
    if (field === "phone") {
      setProfileErrors((e) => ({ ...e, phone: validatePhoneField(value) }));
      checkMobileDuplicate(value);
    }
    if (field === "email") {
      setProfileErrors((e) => ({ ...e, email: validateEmailField(value) }));
      checkEmailDuplicate(value);
      // Any edit to the email invalidates a prior verification.
      const changed = value.trim().toLowerCase() !== (profile.email || "").trim().toLowerCase();
      setEmailVerified(!changed);
      setOtpSent(false);
      setOtpCode("");
      setOtpMsg("");
      setOtpError("");
    }
  };

  const handleSendEmailOtp = async () => {
    const err = validateEmailField(profileDraft.email);
    if (err) { setProfileErrors((e) => ({ ...e, email: err })); return; }
    setSendingOtp(true);
    setOtpError("");
    setOtpMsg("");
    try {
      const res = await fetch(`${BASE}/auth/me/send-email-otp`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: profileDraft.email.trim().toLowerCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setOtpSent(true);
        setOtpMsg(t("dt_otp_sent_to", { email: profileDraft.email.trim().toLowerCase() }));
      } else {
        setOtpError(data.detail || t("dt_otp_send_failed"));
      }
    } catch {
      setOtpError(t("wo_network_error_retry"));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (!/^\d{6}$/.test(otpCode)) { setOtpError("Enter the 6-digit OTP."); return; }
    setVerifyingOtp(true);
    setOtpError("");
    try {
      const res = await fetch(`${BASE}/auth/me/verify-email-otp`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: profileDraft.email.trim().toLowerCase(), otp: otpCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.verified) {
        setEmailVerified(true);
        setOtpSent(false);
        setOtpMsg("");
        setOtpError("");
      } else {
        setOtpError(data.detail || "Invalid or expired OTP.");
      }
    } catch {
      setOtpError("Network error. Please try again.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleSaveProfile = async () => {
    const errs = {
      firstName: validateNameField(profileDraft.firstName, "First name"),
      lastName:  validateNameField(profileDraft.lastName, "Last name"),
      email:     validateEmailField(profileDraft.email),
      phone:     validatePhoneField(profileDraft.phone),
    };
    setProfileErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    if (emailChanged && !emailVerified) {
      setSaveError("Please verify your new email before saving.");
      return;
    }
    setSavingProfile(true);
    setSaveError("");
    try {
      const full_name = `${profileDraft.firstName} ${profileDraft.lastName}`.trim();
      const body = { full_name, mobile_number: profileDraft.phone };
      if (emailChanged) body.email = profileDraft.email.trim().toLowerCase();
      const res = await fetch(`${BASE}/auth/me`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // Rebuild from the server's response (not the draft) — the backend just
        // re-normalized the name to English and recomputed full_name_ar, and
        // using the draft as-is would leave a stale Arabic split in place.
        const fullEn = (data.full_name || "").trim();
        const [fEn, ...rEn] = fullEn.split(" ");
        const fullAr = (data.full_name_ar || "").trim();
        const [fAr, ...rAr] = fullAr.split(" ");
        setProfile({
          firstName: fEn || "",
          lastName:  rEn.join(" ") || "",
          firstNameAr: fullAr ? (fAr || "") : "",
          lastNameAr:  fullAr ? (rAr.join(" ") || "") : "",
          email:     data.email || profileDraft.email,
          phone:     data.mobile_number || profileDraft.phone,
        });
        setEditingProfile(false);
        resetVerification();
      } else {
        setSaveError(data.detail || "Could not save your profile. Please try again.");
      }
    } catch {
      setSaveError("Network error. Please try again.");
    } finally {
      setSavingProfile(false);
    }
  };

  const loadBookings = async () => {
    setLoading(true);
    try {
      const meRes = await fetch(`${BASE}/auth/me`, {
        credentials: "include",
        headers: { "Accept-Language": i18n.language?.startsWith("ar") ? "ar" : "en" },
      });
      if (!meRes.ok) { setBookings([]); return; }
      const me = await meRes.json();
      const res  = await fetch(`${BASE}/booking-summary/by-email/${encodeURIComponent(me.email)}`, {
        credentials: "include",
        headers: { "Accept-Language": i18n.language?.startsWith("ar") ? "ar" : "en" },
      });
      const data = await res.json();
      const mapped = Array.isArray(data) ? data.map(mapBooking) : [];
      setBookings(sortBookingsByNewest(mapped));
    } catch {
      setBookings([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadBookings(); loadSavedCruises(); loadProfile(); }, [i18n.language]);

  const handleCancelled = (bookingId) => {
    // Only a confirmed (paid) booking can be cancelled here — its refund is now open
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, status: "Cancelled", hasRefund: true, payment: "PAID" } : b)));
  };

  const filtered = sortBookingsByNewest(
    filter === "All Bookings"
      ? bookings
      : bookings.filter((b) => b.status === filter)
  );

  // A push notification about a booking lands here as ?booking=REF (&view=refund)
  // — also while the dashboard is already open (sw.js → App navigates)
  const location = useLocation();
  const navigateTo = useNavigate();
  const searchParams = new URLSearchParams(location.search);
  const pushBooking = (
    searchParams.get("booking") ||
    searchParams.get("bookingId") ||
    searchParams.get("id") ||
    searchParams.get("highlight")
  )?.trim().toUpperCase() || "";
  const pushRefund = searchParams.get("view") === "refund";
  useEffect(() => {
    if (!pushBooking) return;
    setActiveTab("My Bookings");
    setFilter("All Bookings");
  }, [pushBooking, location.key]);
  const pushFocus = useRef(null);
  if (!pushBooking) pushFocus.current = null;
  else if (pushFocus.current?.key !== location.key) pushFocus.current = { key: location.key, refund: pushRefund };
  const focusFor = (b) => (
    pushBooking && (
      String(b.id || "").trim().toUpperCase() === pushBooking ||
      String(b.booking_reference || "").trim().toUpperCase() === pushBooking ||
      String(b.bookingId || "").trim().toUpperCase() === pushBooking
    ) ? pushFocus.current : null
  );
  // opened once — drop the params so a refresh doesn't open it again
  const clearPushParams = () => {
    const params = new URLSearchParams(location.search);
    params.delete("booking");
    params.delete("bookingId");
    params.delete("id");
    params.delete("highlight");
    params.delete("tab");
    params.delete("view");
    const rest = params.toString();
    navigateTo(`${location.pathname}${rest ? `?${rest}` : ""}`, { replace: true });
  };

  const isPast = (dateStr) => {
    const d = new Date(dateStr);
    return !isNaN(d.getTime()) && d.getTime() < Date.now();
  };

  const confirmedBookings = bookings.filter((b) => b.status === "Confirmed");
  const upcomingCount     = confirmedBookings.filter((b) => !isPast(b.date)).length;
  const completedCount    = bookings.filter((b) => b.status === "Completed").length;

  return (
    <div className="min-h-screen bg-[#f4f7fb] font-sans">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <div className="mb-8">
          <h1 className="text-3xl font-semibold text-[#313131]">{t("dt_my_dashboard")}</h1>
          <p className="text-sm text-gray-400 mt-1">{t("dt_manage_bookings")}</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
          <StatCard value={String(upcomingCount).padStart(2, "0")} label={t("dt_upcoming_trips")}    img={dashTravelUpcom}   />
          <StatCard value={String(completedCount).padStart(2, "0")} label={t("dt_completed")}         img={dashTravelcomp}    />
          <StatCard value={String(savedCruises.length).padStart(2, "0")}  label={t("dt_saved_cruises")}      img={dashTravelSaved}   />
        </div>

        <div className="grid grid-cols-4 w-full sm:flex sm:items-center sm:w-fit bg-[#FEFEFE] rounded-2xl sm:rounded-full px-1.5 py-1.5 sm:px-2 sm:py-2 gap-1 mb-8 shadow-sm border border-gray-100 max-w-full sm:overflow-x-auto" style={{ scrollbarWidth: "none" }}>
          <Tab label={t("dt_tab_my_bookings")} icon={myBookingsIcon} active={activeTab === "My Bookings"} onClick={() => setActiveTab("My Bookings")} />
          <Tab label={t("dt_tab_saved")}       icon={SavedIcon}      active={activeTab === "Saved"}        onClick={() => setActiveTab("Saved")} />
          <Tab label={t("dt_wallet")}      icon={WalletIcon}     active={activeTab === "Wallet"}       onClick={() => setActiveTab("Wallet")} />
          <Tab label={t("dt_tab_profile")}     icon={ProfileIcon}    active={activeTab === "Profile"}      onClick={() => setActiveTab("Profile")} />
        </div>

        {activeTab === "My Bookings" && (
          <>
            <div className="flex items-center justify-start gap-6 mb-6">
              <h2 className="text-2xl font-semibold text-[#313131]">{t("dt_tab_my_bookings")}</h2>
              <div className="relative">
                <button
                  onClick={() => setFilterOpen(!filterOpen)}
                  className="bg-[#1a1a2e] text-white text-sm font-medium px-4 py-2 rounded-xl flex items-center gap-2 hover:bg-[#16213e] transition-colors"
                >
                  {t(FILTER_LABEL_KEYS[filter])} <img src={allBookingsIcon} alt="filter" className="h-4 w-4 object-contain" />
                </button>
                {filterOpen && (
                  <div className="absolute right-0 mt-2 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden z-20 min-w-[160px]">
                    {FILTER_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        onClick={() => { setFilter(opt); setFilterOpen(false); }}
                        className={`w-full text-left px-4 py-2.5 text-sm hover:bg-blue-50 transition-colors
                          ${filter === opt ? "text-[#3869EB] font-semibold" : "text-[#313131]"}`}
                      >
                        {t(FILTER_LABEL_KEYS[opt])}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-5">
              {loading ? (
                <div className="text-center py-16 text-gray-400 text-sm">{t("dt_loading_bookings")}</div>
              ) : filtered.length > 0
                ? filtered.map((b, i) => (
                  <BookingCard key={b.id || i} booking={b} onCancelled={handleCancelled} onPaid={loadBookings}
                    focus={focusFor(b)} onFocused={clearPushParams} />
                ))
                : (
                  <div className="text-center py-16 text-gray-400 text-sm">
                    {t("dt_no_bookings_for")} <span className="font-semibold">{t(FILTER_LABEL_KEYS[filter])}</span>.
                  </div>
                )
              }
            </div>
          </>
        )}

        {activeTab === "Saved" && (
          <>
            <div className="flex items-center justify-start gap-3 mb-6">
              <h2 className="text-2xl font-semibold text-[#313131]">{t("dt_saved_cruises")}</h2>
              {!savedLoading && (
                <span className="text-sm text-gray-400">({savedCruises.length})</span>
              )}
            </div>
            {savedLoading ? (
              <div className="text-center py-16 text-gray-400 text-sm">{t("dt_loading_saved")}</div>
            ) : savedCruises.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {savedCruises.map((c) => (
                  <SavedCruiseCard key={c.id} cruise={c} onUnsave={handleUnsave} />
                ))}
              </div>
            ) : (
              <div className="text-center py-20 text-gray-400 text-sm">
                <img src={savedHeartIcon} alt="" className="h-10 w-10 object-contain mx-auto mb-3 opacity-60" />
                <p className="font-semibold text-base text-[#313131]">{t("dt_no_saved_cruises")}</p>
                <p>{t("dt_tap_heart_save")}</p>
              </div>
            )}
          </>
        )}

        {activeTab === "Profile" && (
          <div className="max-w-3xl">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-semibold text-[#1a1a2e]">{t("cb_traveler_info")}</h3>
                {!editingProfile && (
                  <button
                    onClick={startEditProfile}
                    className="flex items-center gap-2 border border-gray-200 text-[#1a1a2e] text-sm font-medium px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors"
                  >
                    <Pencil size={15} /> {t("dt_edit_profile")}
                  </button>
                )}
              </div>

              {/* Profile photo — shown next to the name in the top bar */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-7 pb-6 border-b border-gray-100">
                <EditableAvatar
                  name={[profile.firstName, profile.lastName].filter(Boolean).join(" ")}
                  src={profileImageUrl(photo)}
                  size={76}
                  busy={photoUpload.busy}
                  onClick={photoUpload.choose}
                  label={t("dt_change_photo")}
                />
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={photoUpload.choose}
                    disabled={photoUpload.busy}
                    className="inline-flex items-center gap-2 border border-[#3869EB] text-[#3869EB] text-sm font-medium px-4 py-2 rounded-xl hover:bg-[#EEF3FF] transition-colors disabled:opacity-60 disabled:cursor-wait"
                  >
                    <Camera size={16} />
                    {photoUpload.busy ? t("dt_uploading") : t("dt_change_photo")}
                  </button>
                  <input {...photoUpload.inputProps} />
                  <p className="text-xs text-gray-400 mt-2">{t("dt_photo_hint")}</p>
                  {photoUpload.error && <p className="text-xs text-[#FF0D0D] mt-1">{photoUpload.error}</p>}
                </div>
              </div>

              {/* First + Last name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <ProfileField
                    label={t("cb_first_name")}
                    value={editingProfile ? profileDraft.firstName : (isAr && profile.firstNameAr) || profile.firstName}
                    editing={editingProfile}
                    onChange={(v) => onDraftChange("firstName", v)}
                    maxLength={NAME_INPUT_CAP}
                    hasError={!!profileErrors.firstName}
                  />
                  {editingProfile && profileErrors.firstName && (
                    <p className="text-[#FF0D0D] text-xs mt-1">{profileErrors.firstName}</p>
                  )}
                </div>
                <div>
                  <ProfileField
                    label={t("cb_last_name")}
                    value={editingProfile ? profileDraft.lastName : (isAr && profile.lastNameAr) || profile.lastName}
                    editing={editingProfile}
                    onChange={(v) => onDraftChange("lastName", v)}
                    maxLength={NAME_INPUT_CAP}
                    hasError={!!profileErrors.lastName}
                  />
                  {editingProfile && profileErrors.lastName && (
                    <p className="text-[#FF0D0D] text-xs mt-1">{profileErrors.lastName}</p>
                  )}
                </div>
              </div>

              {/* Email + inline Verify */}
              <div className="mt-5">
                <label className="text-[13px] font-medium text-[#5E6282]">{t("cb_email")}</label>
                {editingProfile ? (
                  <>
                    <div className={`flex items-center gap-2 mt-1.5 border rounded-xl px-4 py-2.5 transition-colors ${profileErrors.email ? "border-[#FF0D0D] bg-red-50" : "border-[#4F6BED] bg-[#F4F6FF] focus-within:border-[#3869EB]"}`}>
                      <input
                        type="text"
                        value={profileDraft.email}
                        maxLength={254}
                        onChange={(e) => onDraftChange("email", sanitizeEmail(e.target.value))}
                        className="flex-1 bg-transparent outline-none text-[14px] text-[#1a1a2e]"
                        placeholder="you@gmail.com"
                        dir="ltr"
                      />
                      {dupChecking.email ? (
                        <span className="shrink-0 text-[11px] text-gray-400">{t("dt_checking")}</span>
                      ) : emailChanged && emailVerified ? (
                        <span className="shrink-0 text-[12px] font-semibold text-green-600 flex items-center gap-1">✓ {t("dt_verified")}</span>
                      ) : emailChanged ? (
                        <button
                          type="button"
                          onClick={handleSendEmailOtp}
                          disabled={sendingOtp || !!profileErrors.email}
                          className="shrink-0 text-[12px] font-semibold text-[#3869EB] hover:underline disabled:opacity-40"
                        >
                          {sendingOtp ? t("dt_sending") : otpSent ? t("resend_otp") : t("dt_verify")}
                        </button>
                      ) : null}
                    </div>
                    {profileErrors.email && <p className="text-[#FF0D0D] text-xs mt-1">{profileErrors.email}</p>}
                    {otpMsg && !profileErrors.email && <p className="text-[#3869EB] text-xs mt-1">{otpMsg}</p>}

                    {/* OTP entry (shown only until verified) */}
                    {emailChanged && otpSent && !emailVerified && (
                      <div className="mt-3 flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) => { setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setOtpError(""); }}
                          placeholder={t("dt_enter_otp")}
                          className="w-44 border border-[#4F6BED] bg-[#F4F6FF] rounded-xl px-4 py-2.5 text-[14px] tracking-widest outline-none focus:border-[#3869EB]"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyEmailOtp}
                          disabled={verifyingOtp}
                          className="bg-[#3869EB] text-white text-[13px] font-semibold px-4 py-2.5 rounded-xl hover:opacity-90 disabled:opacity-60"
                        >
                          {verifyingOtp ? t("dt_verifying") : t("dt_verify_otp")}
                        </button>
                      </div>
                    )}
                    {otpError && <p className="text-[#FF0D0D] text-xs mt-1">{otpError}</p>}
                  </>
                ) : (
                  <p className="mt-1.5 border border-transparent bg-[#F7F9FC] rounded-xl px-4 py-2.5 text-[14px] text-[#1a1a2e]">
                    {profile.email || "—"}
                  </p>
                )}
              </div>

              {/* Phone */}
              <div className="mt-5">
                <ProfileField
                  label={t("cb_phone_number")}
                  value={editingProfile ? profileDraft.phone : profile.phone}
                  editing={editingProfile}
                  onChange={(v) => onDraftChange("phone", v)}
                  type="tel"
                  hasError={!!profileErrors.phone}
                />
                {editingProfile && profileErrors.phone && (
                  <p className="text-[#FF0D0D] text-xs mt-1">{profileErrors.phone}</p>
                )}
                {editingProfile && !profileErrors.phone && dupChecking.phone && (
                  <p className="text-[11px] text-gray-400 mt-1">{t("dt_checking_availability")}</p>
                )}
                {editingProfile && !profileErrors.phone && !dupChecking.phone && (
                  <p className="text-[10px] text-gray-400 mt-1">{t("dt_phone_hint")}</p>
                )}
              </div>

              {saveError && <p className="text-[#FF0D0D] text-xs mt-4">{saveError}</p>}

              {/* Save + Cancel at the bottom (only while editing) */}
              {editingProfile && (
                <div className="flex items-center justify-end gap-3 mt-8">
                  <button
                    onClick={cancelEditProfile}
                    className="text-sm font-medium px-5 py-2.5 rounded-xl text-[#5E6282] hover:bg-gray-100 transition-colors"
                  >
                    {t("dt_cancel")}
                  </button>
                  <button
                    onClick={handleSaveProfile}
                    disabled={savingProfile || !canSaveProfile}
                    className="flex items-center gap-2 bg-[#3869EB] text-white text-sm font-medium px-5 py-2.5 rounded-xl hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {savingProfile ? t("dt_saving") : t("dt_save_profile")}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "Wallet" && (
          <WalletSection />
        )}
      </main>
      <Footer />

      {/* ── Push notifications opt-in (booking updates, refunds, price drops) ── */}
      <EnableNotificationsPrompt />

      {/* ── Help & Support chatbot ── */}
      {!showChatbot && (
        <button
          onClick={() => setShowChatbot(true)}
          className="fixed bottom-6 right-6 z-[60] h-14 w-14 rounded-full shadow-lg hover:scale-105 transition-transform bg-white"
          aria-label={t("dt_open_support_chat")}
        >
          <img src={chatbotIcon} alt={t("dt_support")} className="h-full w-full object-contain rounded-full" />
          {chatUnread > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1.5 flex items-center justify-center rounded-full bg-red-500 text-white text-[11px] font-bold shadow-md animate-pulse">
              {chatUnread > 9 ? "9+" : chatUnread}
            </span>
          )}
        </button>
      )}
      {showChatbot && (
        <DashboardChatbot
          onClose={() => setShowChatbot(false)}
          userName={((isAr && profile.firstNameAr) || profile.firstName) || t("dt_traveler_fallback")}
          chatUnread={chatUnread}
        />
      )}
    </div>
  );
};

export default DashboardTraveller;
