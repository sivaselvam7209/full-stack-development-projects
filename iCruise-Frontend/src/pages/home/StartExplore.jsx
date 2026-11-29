import { Fragment, useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { arDest } from "../../utils/arMaps";
import { useArList } from "../../utils/liveTranslate";
import { viewLocationAr } from "../../utils/viewLocations";
import { deckLabel } from "../../components/seatmap/seatMapData";
import usePriceRefresh from "../../hooks/usePriceRefresh";
import { enablePushForSavedCruise } from "../../utils/pushNotifications";
import EnableNotificationsPrompt from "../../components/EnableNotificationsPrompt.jsx";
import cruiseImg     from "../../assets/StartExplore_cruise.png";
import filtersIcon   from "../../assets/StartExplore_filters.png";
import searchIcon    from "../../assets/StartExplore_search.png";
import locationIcon  from "../../assets/StartExplore_location.png";
import CruiseBooking from "./CruiseBooking";
import ImageCarousel from "../../components/ImageCarousel";
import PortsOfCallCard from "../../components/PortsOfCallCard";
import viewDetailsImg from "../../assets/StartExplore_viewDetails.png";
import shareIcon     from "../../assets/StartExplore_share.png";
import saveIcon      from "../../assets/StartExplore_save.png";
import chatIcon      from "../../assets/StartExplore_chat.png";
import checkIcon     from "../../assets/StartExplore_check.png";
import durationIcon  from "../../assets/StartExplore_duration.png";
import membersIcon   from "../../assets/StartExplore_members.png";
import CruiseHolidaySearch from "../../components/explore/CruiseHolidaySearch";
import { PortsLine, SailingClosedNote, SailingDatesLine, SailingDatesPanel } from "../../components/explore/SailingInfo";
import { EMPTY_HOLIDAY_SEARCH, holidaySearchCount, matchesHolidaySearch } from "../../utils/holidaySearch";
import { bookingClosesOn, canBookSailing, formatDay, sailingStatus } from "../../utils/sailingDates";
import ExploreIntro from "../../components/explore/ExploreIntro";
import { exploreIntroDue, settleExploreIntro } from "../../utils/exploreIntro";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const API  = BASE.replace(/\/+$/, "");

// Arabic name/location/badge for cruise records come from the DB's *_ar columns
// (auto-translated on create/update) — fall back to the English value if a
// specific cruise hasn't been (re)translated yet.
const arField = (isAr, en, ar) => (isAr && ar ? ar : en);

// True only when the text actually contains Arabic script — a stored "_ar"
// value that's really just the untranslated English (a free-text port name
// the translator had no dictionary entry for, e.g. "covai") must not be
// trusted, or the traveler sees raw English sitting inside the Arabic UI.
const hasArabicText = (value) => /[؀-ۿ]/.test(String(value || ""));

// Amenities are short free-text tags pulled straight from cabin inclusions
// (no _ar column) — translate the common ones locally; anything unrecognized
// (a partner's custom tag) falls back to the raw English text.
const AR_AMENITIES = {
  "Wi-Fi":            "واي فاي",
  "WiFi":             "واي فاي",
  "Pool":             "مسبح",
  "Swimming Pool":    "مسبح",
  "Spa":              "منتجع صحي",
  "Restaurant":       "مطعم",
  "Bar":              "بار",
  "Sun Deck":         "سطح الشمس",
  "Jacuzzi":          "جاكوزي",
  "Recreation Area":  "منطقة ترفيهية",
  "Entertainment":    "ترفيه",
  "Gym":              "صالة رياضية",
  "Fitness Center":   "مركز لياقة بدنية",
  "Private Bathroom": "حمام خاص",
  "Air Conditioning": "تكييف هواء",
  "TV":               "تلفاز",
  "Kids Pool":        "مسبح للأطفال",
  "Water Sports":     "رياضات مائية",
  "Diving Center":    "مركز غوص",
  "Sea Balcony View": "إطلالة شرفة على البحر",
  "Room Service":     "خدمة الغرف",
};
const arAmenity = (isAr, a) => (isAr ? (AR_AMENITIES[a] || a) : a);

// "X Days / Y Nights" is built server-side as ready-made English text — rebuild
// it client-side from the raw counts (also included in the payload) so it
// translates. Falls back to the server string for older cached data.
const daysNightsText = (t, cruise) => {
  if (cruise?.num_days == null) return `${cruise?.days || ""} / ${cruise?.nights || ""}`.replace(/^\s*\/\s*$/, "");
  const days = cruise.num_days;
  const nights = cruise.num_nights ?? Math.max(0, days - 1);
  if (days === 1 && nights === 0) return `1 ${t("se_days_unit")}`;
  return `${days} ${t("se_days_unit")} / ${nights} ${t("se_nights_lbl")}`;
};

const guestsText = (t, cruise) =>
  cruise?.capacity ? t("se_guests_upto", { count: cruise.capacity }) : t("se_limited_spots");

// Every seat of the sailing on sale is booked (the backend's seat inventory).
// Only while the sailing is still on sale — one under way already says
// booking is closed.
const isSoldOut = (cruise) => Boolean(cruise?.sold_out) && canBookSailing(cruise);

// Booking closes N days before departure: the sailing shown departs soon and
// can no longer be booked (its next sailing, if any, isn't open yet)
const isBookingClosed = (cruise) => sailingStatus(cruise) === "booking_closed";

// A stamp over a cruise photo ("Sold out", "Booking closed"): a soft dark
// fade with a frosted label. pointer-events-none keeps the photo arrows
// working underneath.
function PhotoStamp({ title, sub, large = false }) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-gradient-to-t from-[#0F172A]/60 via-[#0F172A]/25 to-[#0F172A]/10">
      <div className={`flex flex-col items-center rounded-2xl border border-white/40 bg-white/15 text-white shadow-[0_8px_30px_rgba(0,0,0,0.25)] backdrop-blur-md ${large ? "px-7 py-3.5" : "px-5 py-2.5"}`}>
        <span className={`font-bold ${large ? "text-xl" : "text-[15px]"} ${isAr ? "" : "uppercase tracking-[0.25em]"}`}>
          {title}
        </span>
        <span className={`mt-0.5 font-medium text-white/85 ${large ? "text-xs" : "text-[11px]"}`}>{sub}</span>
      </div>
    </div>
  );
}

function SoldOutOverlay({ large = false }) {
  const { t } = useTranslation();
  return <PhotoStamp title={t("se_sold_out")} sub={t("se_sold_out_sub")} large={large} />;
}

// "Booking closed · Sails Dec 2, 2026"
function BookingClosedOverlay({ cruise, large = false }) {
  const { t, i18n } = useTranslation();
  const sails = formatDay(cruise?.sailing_start_date, i18n.language === "ar");
  return <PhotoStamp title={t("se_booking_closed")} sub={t("se_booking_closed_sails", { date: sails })} large={large} />;
}

// Free text typed into the listing form (programmes, port descriptions, the
// highlights summarised from them) has no stored Arabic — live-translate it.
const keepText = (value) => value;
// …and keep the English when no real translation comes back (never spell an
// English sentence out in Arabic letters)
const AS_TEXT = { transliterate: false };

// "Departure Port" … "Destination Port" — Port 1 departs, the last port is the destination
const portRole = (t, index, total) => {
  if (total <= 1) return t("se_port_round");
  if (index === 0) return t("se_port_departure");
  if (index === total - 1) return t("se_port_destination");
  return t("se_port_n", { n: index + 1 });
};

// The child-fare highlight comes with its Arabic; the rest is live-translated
const highlightAr = (cruise) => (value) => {
  if (value === cruise?.child_fare_note && cruise?.child_fare_note_ar) return cruise.child_fare_note_ar;
  if (value === cruise?.cabin_views_note && cruise?.cabin_views_note_ar) return cruise.cabin_views_note_ar;
  return value;
};

// The card's top three highlights (summarised by the backend from the
// listing's programmes); nothing is shown for a cruise without any yet.
function CardHighlights({ cruise, isAr }) {
  const { t } = useTranslation();
  const stored = isAr && cruise?.highlights_ar?.length ? cruise.highlights_ar.slice(0, 3) : null;
  const live = useArList(stored ? [] : (cruise?.highlights || []).slice(0, 3), isAr, highlightAr(cruise), AS_TEXT);
  const items = stored || live;
  if (items.length === 0) return <div className="flex-1" />;
  return (
    <>
      <p className="text-xs font-semibold text-[#1E293B] mb-1">{t("se_package_highlights")}</p>
      <ul className="text-xs text-gray-500 space-y-1 mb-3 flex-1">
        {items.map((h, i) => (
          <li key={i} className="flex items-start gap-1">
            <span className="text-[#2563EB] mt-0.5">•</span> <bdi>{h}</bdi>
          </li>
        ))}
      </ul>
    </>
  );
}

const SORT_OPTIONS = [
  { value: "most_popular",  labelKey: "se_sort_popular" },
  { value: "price_low",     labelKey: "se_sort_price_low" },
  { value: "price_high",    labelKey: "se_sort_price_high" },
  { value: "highest_rated", labelKey: "se_sort_rated" },
  { value: "quick_cruise",  labelKey: "se_sort_quick" },
];

const DURATION_RANGES = [
  { key: "3-4",   labelKey: "se_dur1" },
  { key: "4-6",   labelKey: "se_dur2" },
  { key: "6-8",   labelKey: "se_dur3" },
  { key: "8plus", labelKey: "se_dur4" },
];

// ─── Star Rating ────────────────────────────────────────────────────────────

// Travelers' reviews (the ratings table) — a cruise nobody has rated yet says so
function StarRating({ rating, reviews }) {
  const { t } = useTranslation();
  const rated = rating != null && reviews > 0;
  const num = rated ? parseFloat(rating) || 0 : 0;
  return (
    <span className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => {
        const filled  = i <= Math.floor(num);
        const partial = !filled && i === Math.ceil(num) && num % 1 >= 0.5;
        return (
          <svg
            key={i}
            className={`w-3.5 h-3.5 ${filled || partial ? "text-[#F5A623]" : "text-gray-300"}`}
            fill="currentColor"
            viewBox="0 0 20 20"
          >
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        );
      })}
      <span className="text-gray-500 text-xs ms-1">
        {rated ? `${num.toFixed(1)} (${t("se_reviews_count", { count: reviews })})` : t("se_no_reviews")}
      </span>
    </span>
  );
}

// ─── Image Carousel ─────────────────────────────────────────────────────────

// ImageCarousel moved to ../../components/ImageCarousel.jsx (shared with CruiseBooking.jsx)

// ─── Share Modal — E-Ticket + Link Sharing ──────────────────────────────────

function ShareModal({ cruise, onClose }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const title = arField(isAr, cruise.title, cruise.title_ar);
  const badge = arField(isAr, cruise.badge, cruise.badge_ar);
  const location = arField(isAr, cruise.location, cruise.location_ar);
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/explore?cruise=${cruise.id}`;
  const barPattern = [3,1,2,1,3,2,1,3,1,2,1,3,2,1,2,3,1,2,1,3,1,2,3,1,2,1,3,2,1,2];

  const copy = () => {
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 py-8 overflow-y-auto"
      onClick={onClose}
    >
      <div className="w-full max-w-[360px]" onClick={(e) => e.stopPropagation()}>

        {/* ── E-Ticket card ── */}
        <div className="rounded-3xl overflow-hidden shadow-2xl">

          {/* Header */}
          <div className="bg-gradient-to-br from-[#041F6C] to-[#1e5fa8] px-5 pt-5 pb-7 relative">
            <button onClick={onClose} className="absolute top-3 right-4 text-white/50 hover:text-white text-lg leading-none">✕</button>

            <div className="flex items-center gap-2 mb-4">
              <div className="w-7 h-7 bg-white/20 rounded-full flex items-center justify-center">
                <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M3 17h2v2H3v-2zm4 0h10v2H7v-2zm12 0h2v2h-2v-2zM2 13h20v2H2v-2zM5 9l2-4h10l2 4H5z"/>
                </svg>
              </div>
              <span className="text-white font-bold text-xs tracking-wide">{t("iCruiseEgypt")}</span>
              <span className="ml-auto text-white/40 text-[9px] uppercase tracking-widest font-semibold">{t("se_cruise_pass")}</span>
            </div>

            {/* Route */}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-white/50 text-[9px] uppercase tracking-widest mb-0.5">{t("se_route_from")}</p>
                <p className="text-white font-bold text-lg">{t("se_cairo")}</p>
                <p className="text-white/60 text-[11px]">{t("se_egypt")}</p>
              </div>
              <div className="flex-1 flex items-center gap-1 px-3">
                <div className="flex-1 border-t border-dashed border-white/25" />
                <svg className="w-5 h-5 text-white/50 shrink-0" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M3 17h2v2H3v-2zm4 0h10v2H7v-2zm12 0h2v2h-2v-2zM2 13h20v2H2v-2zM5 9l2-4h10l2 4H5z"/>
                </svg>
                <div className="flex-1 border-t border-dashed border-white/25" />
              </div>
              <div className="text-end">
                <p className="text-white/50 text-[9px] uppercase tracking-widest mb-0.5">{t("se_route_to")}</p>
                <p className="text-white font-bold text-lg truncate max-w-[90px]">{(location || "Nile").split(",")[0]}</p>
                <p className="text-white/60 text-[11px]">{t("se_nile_river")}</p>
              </div>
            </div>
          </div>

          {/* Perforation */}
          <div className="bg-[#f0f2f5] relative h-5 flex items-center">
            <div className="absolute -left-3 w-6 h-6 bg-[#f0f2f5] rounded-full" />
            <div className="absolute -right-3 w-6 h-6 bg-[#f0f2f5] rounded-full" />
            <div className="w-full border-t-2 border-dashed border-gray-300 mx-5" />
          </div>

          {/* Body */}
          <div className="bg-white px-5 pt-4 pb-5">
            <h3 className="font-bold text-[#1E293B] text-[15px] mb-3 leading-snug">{title}</h3>

            <div className="grid grid-cols-3 gap-x-3 gap-y-2 mb-4">
              {[
                { label: t("se_duration_lbl"), value: cruise?.num_days != null ? `${cruise.num_days} ${t("se_days_unit")}` : (cruise.days || "—") },
                { label: t("se_nights_lbl"),   value: cruise?.num_nights != null ? `${cruise.num_nights} ${t("se_nights_lbl")}` : (cruise.nights || "—") },
                { label: t("se_price_from"),     value: cruise.price || "$0", highlight: true },
                { label: t("se_class_lbl"),    value: arField(isAr, cruise.tag, cruise.tag_ar) || "Luxury" },
                { label: t("se_rating_lbl"),   value: cruise.rating != null && cruise.reviews > 0 ? `★ ${Number(cruise.rating).toFixed(1)}` : t("se_no_reviews") },
                { label: t("se_type_lbl"),     value: badge || "Nile Cruise" },
              ].map(({ label, value, highlight }) => (
                <div key={label}>
                  <p className="text-[9px] text-gray-400 uppercase tracking-wider">{label}</p>
                  <p className={`text-xs font-bold truncate ${highlight ? "text-[#0160B5]" : "text-[#1E293B]"}`}>{value}</p>
                </div>
              ))}
            </div>

            {/* Barcode */}
            <div className="border-t border-dashed border-gray-200 pt-3 flex flex-col items-center gap-1">
              <div className="flex items-end gap-[2px] h-9">
                {barPattern.map((w, i) => (
                  <div key={i} style={{ width: `${w * 2}px` }} className={`${i % 2 === 0 ? "bg-[#1E293B]" : "bg-transparent"} h-full rounded-[1px]`} />
                ))}
              </div>
              <p className="text-[9px] text-gray-400 tracking-[0.15em] font-mono">
                ICR-{String(cruise.id).padStart(4,"0")}-{(cruise.badge||"NILE").replace(/\s/g,"").toUpperCase().slice(0,4)}
              </p>
            </div>
          </div>
        </div>

        {/* ── Share this cruise ── */}
        <div className="mt-3 bg-white rounded-2xl shadow-lg px-4 py-4">
          <p className="text-xs font-semibold text-gray-600 mb-3 text-center">{t("se_share_cruise")}</p>

          {/* Native OS share button */}
          <button
            onClick={async () => {
              try {
                await navigator.share({
                  title: cruise.title,
                  text: `🚢 ${cruise.title} — ${cruise.days||"5 Days"} from ${cruise.price||"$0"}/person`,
                  url: link,
                });
              } catch (e) {
                if (e.name !== "AbortError") {
                  // navigator.share not supported — copy link as fallback
                  navigator.clipboard.writeText(link).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }).catch(() => {});
                }
              }
            }}
            className="w-full flex items-center justify-center gap-2 bg-[#041F6C] hover:bg-[#0160B5] text-white font-semibold py-3 rounded-xl transition text-sm mb-3 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/>
            </svg>
            {t("se_share_btn")}
          </button>

          {/* Copy link */}
          <div className="flex items-center gap-2 bg-[#F7F9FC] border border-gray-200 rounded-xl px-3 py-2.5">
            <svg className="w-3.5 h-3.5 text-gray-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/>
            </svg>
            <span className="flex-1 text-[11px] text-gray-500 truncate font-mono">{link}</span>
            <button
              onClick={copy}
              className={`text-[11px] font-bold px-3 py-1 rounded-lg transition ${copied ? "bg-green-500 text-white" : "bg-[#041F6C] text-white hover:bg-[#0160B5]"}`}
            >
              {copied ? `✓ ${t("se_copied")}` : t("se_copy")}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── Cruise Card ─────────────────────────────────────────────────────────────

function CruiseCard({ cruise, onViewDetails, savedIds, onToggleSave, onShare }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const title = arField(isAr, cruise.title, cruise.title_ar);
  const badge = arField(isAr, cruise.badge, cruise.badge_ar);
  const isSaved = savedIds.has(cruise.id);

  const priceNum    = parseInt((cruise.price    || "$0").replace(/[^0-9]/g, ""), 10);
  const oldPriceNum = parseInt((cruise.oldPrice || "$0").replace(/[^0-9]/g, ""), 10);
  const soldOut = isSoldOut(cruise);
  const closed = isBookingClosed(cruise);
  const dimmed = soldOut || closed;

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden flex flex-col font-poppins">
      <div className="relative">
        <div className={dimmed ? "grayscale-[55%]" : ""}>
          <ImageCarousel
            images={cruise.images}
            fallback={cruiseImg}
            title={title}
            savings={dimmed ? 0 : cruise.savings || 0}
          />
        </div>
        {soldOut && <SoldOutOverlay />}
        {closed && <BookingClosedOverlay cruise={cruise} />}
      </div>

      <div className="p-4 flex flex-col flex-1">
        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <span className="bg-black text-white text-[10px] font-medium px-2 py-1 rounded-full max-w-full truncate">{badge}</span>
          {soldOut && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" aria-hidden="true" /> {t("se_sold_out")}
            </span>
          )}
          <SailingClosedNote cruise={cruise} compact />
        </div>

        <h3 className="font-semibold text-[#1E293B] text-base">{title}</h3>
        {/* Sailing dates, then every port of call (in place of the destination) */}
        <SailingDatesLine cruise={cruise} className="mt-1" />
        <PortsLine cruise={cruise} className="mt-1.5 mb-2.5" />

        <div className="mb-2">
          <StarRating rating={cruise.rating} reviews={cruise.reviews} />
        </div>

        <div className="flex items-center gap-2 text-xs text-[#5E6282] mb-3">
          <img src={durationIcon} alt="" className="w-3 h-3 object-contain" />
          <span>{daysNightsText(t, cruise)}</span>
        </div>

        <CardHighlights cruise={cruise} isAr={isAr} />

        <p className={`flex items-center gap-1 text-xs mb-3 ${dimmed ? "text-rose-600 font-medium" : "text-gray-500"}`}>
          <img src={membersIcon} alt="" className="w-3 h-3 object-contain" />
          {soldOut ? t("se_sold_out_sub")
            : closed ? t("se_booking_closed_on", { date: formatDay(bookingClosesOn(cruise), isAr) })
            : guestsText(t, cruise)}
        </p>

        <div className="border-t border-gray-100 pt-3 mt-auto">
          <div className="flex items-end justify-between mb-2">
            <div>
              {oldPriceNum > priceNum && !dimmed && (
                <span className="text-xs text-gray-400 line-through block">{cruise.oldPrice}</span>
              )}
              <span className={`text-base font-semibold ${dimmed ? "text-gray-400" : "text-[#03206C]"}`}>{cruise.price}</span>
              <span className="text-xs text-gray-500">{t("se_per_person")}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onToggleSave(cruise)}
                title={isSaved ? t("se_unsave") : t("se_save")}
                className={`p-1.5 rounded-lg border transition ${isSaved ? "border-red-300 bg-red-50" : "border-gray-200 hover:bg-gray-50"}`}
              >
                <svg className={`w-4 h-4 transition-colors ${isSaved ? "text-red-500" : "text-gray-400"}`} fill={isSaved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
              </button>
              <button
                onClick={() => onShare(cruise)}
                title={t("se_share_btn")}
                className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50"
              >
                <img src={shareIcon} alt={t("se_share_btn")} className="w-4 h-4 opacity-50" />
              </button>
              <button
                onClick={() => onViewDetails(cruise)}
                className={soldOut
                  ? "border border-[#03206C]/25 text-[#03206C] bg-white hover:bg-[#F1F5FF] text-xs font-medium px-4 py-2 rounded-lg"
                  : "bg-gradient-to-r from-[#041F6C] to-[#0160B5] text-white text-xs font-medium px-4 py-2 rounded-lg"}
              >
                {t("se_view_details")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Detail Tabs ─────────────────────────────────────────────────────────────

const TABS = ["Overview", "Itinerary", "Cabins", "Included"];
const TAB_LABEL_KEYS = { Overview: "se_tab_overview", Itinerary: "se_tab_itinerary", Cabins: "se_tab_cabins", Included: "se_tab_included" };

// Fallback content shown only when the backend hasn't supplied cabins for a
// cruise — built from t() so it also renders in Arabic.
const getDefaultIncluded = (t) => ({
  included: [t("se_inc1"), t("se_inc2"), t("se_inc3"), t("se_inc4"), t("se_inc5")],
  excluded: [t("se_exc1"), t("se_exc2"), t("se_exc3"), t("se_exc4"), t("se_exc5")],
});

const getDefaultDetailCabins = (t) => [
  { name: t("se_std_cabin"),   sleeps: 2, available: 20, features: [t("inc_basic_room"), t("inc_std_meals"), t("inc_common_areas")], price: "$1,200", price_raw: 1200 },
  { name: t("se_dlx_cabin"),   sleeps: 2, available: 15, features: [t("inc_sea_view"), t("inc_premium_room"), t("inc_free_wifi")],    price: "$1,400", price_raw: 1400 },
  { name: t("se_suite_cabin"), sleeps: 2, available: 8,  features: [t("inc_luxury_suite"), t("inc_private_balcony"), t("inc_vip_services")], price: "$1,800", price_raw: 1800 },
];


function CruiseDetails({ cruise, onBack, onBookNow, savedIds, onToggleSave, onShare, onChatSeShat }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const title = arField(isAr, cruise?.title, cruise?.title_ar);
  const badge = arField(isAr, cruise?.badge, cruise?.badge_ar);
  const location = arField(isAr, cruise?.location, cruise?.location_ar);
  const [activeTab, setActiveTab] = useState("Overview");
  const [selectedCabinIdx, setSelectedCabinIdx] = useState(null);
  const [bookAttempted, setBookAttempted] = useState(false);

  // The itinerary exactly as listed: one stop per port, with the port's
  // description and programmes from the Add/Edit Cruise form
  const itinerary = Array.isArray(cruise?.itinerary) ? cruise.itinerary : [];
  const included  = getDefaultIncluded(t);
  const cabins    = cruise?.cabins?.length ? cruise.cabins : getDefaultDetailCabins(t);

  // Arabic: stored *_ar values first, live translation for the free text
  const itineraryTitlesEn = itinerary.map((stop) => stop.title || "");
  const itineraryTitlesArFallback = useArList(itineraryTitlesEn, isAr, arDest);
  const itineraryDescriptionsAr = useArList(itinerary.map((stop) => stop.description || ""), isAr, keepText, AS_TEXT);
  // Each cabin type's description from the Add/Edit Cruise form (Arabic: live translation)
  const cabinDescriptionsAr = useArList(cabins.map((cabin) => cabin.description || ""), isAr, keepText, AS_TEXT);
  // …and its View / Location choices (Arabic: the standard names, else live translation)
  const viewsAr = useArList(cabins.flatMap((cabin) => cabin.view_locations || []), isAr, viewLocationAr, AS_TEXT);
  const cabinViews = (index) => {
    const own = cabins[index].view_locations || [];
    if (!isAr) return own;
    const start = cabins.slice(0, index).reduce((sum, cabin) => sum + (cabin.view_locations || []).length, 0);
    return own.map((view, k) => viewsAr[start + k] || view);
  };
  const programsEn = itinerary.flatMap((stop) => stop.tags || []);
  const programsAr = useArList(programsEn, isAr, keepText, AS_TEXT);
  const stopPrograms = (index) => {
    const start = itinerary.slice(0, index).reduce((sum, stop) => sum + (stop.tags || []).length, 0);
    const own = itinerary[index].tags || [];
    if (!isAr) return own;
    if (itinerary[index].tags_ar?.length === own.length) return itinerary[index].tags_ar;
    return own.map((tag, k) => programsAr[start + k] || tag);
  };

  // Overview: highlights summarised from the programmes, amenities from the
  // cruise's cabin types (the amenities catalog)
  const highlightsEn = cruise?.highlights || [];
  const highlightsLive = useArList(highlightsEn, isAr, highlightAr(cruise), AS_TEXT);
  const highlights = isAr && cruise?.highlights_ar?.length ? cruise.highlights_ar : highlightsLive;
  const amenitiesEn = cruise?.amenities || [];
  const amenities = useArList(amenitiesEn, isAr, (a) => AR_AMENITIES[a] || a, AS_TEXT);

  const selectedCabin = selectedCabinIdx !== null ? cabins[selectedCabinIdx] : null;
  const isSaved = savedIds.has(cruise?.id);
  // Booking without AI books sailings from tomorrow on — and only with seats left
  const soldOut = isSoldOut(cruise);
  const closed = isBookingClosed(cruise);
  const bookable = canBookSailing(cruise) && !soldOut;

  const handleBookNow = () => {
    if (!bookable) return;
    setBookAttempted(true);
    if (!selectedCabin) return;
    onBookNow?.(cruise, selectedCabin);
  };

  return (
    <section className="w-full bg-[#F7F9FC] min-h-screen py-10 text-[#1E293B] font-poppins">
      <div className="px-3 pb-0 pt-0">
        <button
          onClick={onBack}
          className="group flex items-center gap-1.5 mb-3"
        >
          <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#041F6C] to-[#0160B5] flex items-center justify-center text-white shadow transition-all duration-200 group-hover:scale-110 group-hover:shadow-md">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </span>
          <span className="text-xs font-semibold text-[#1E293B] group-hover:text-[#0160B5] transition-colors">{t("se_back_to_cruises")}</span>
        </button>
      </div>
      <div className="max-w-7xl mx-auto px-4 lg:px-20">

        <div className="flex flex-col lg:flex-row gap-8">
          <div className="flex-1 min-w-0">
            <div className="relative">
              <div className={soldOut || closed ? "grayscale-[55%]" : ""}>
                <ImageCarousel images={cruise?.images} fallback={viewDetailsImg} title={title} savings={soldOut || closed ? 0 : cruise?.savings || 0} height="h-80" />
              </div>
              {soldOut && <SoldOutOverlay large />}
              {closed && <BookingClosedOverlay cruise={cruise} large />}
            </div>
            <div className="mt-4" />

            <div className="flex flex-wrap gap-2 mb-4 text-xs font-semibold">
              <span className="bg-[#2962FF] text-white px-4 py-1.5 rounded-full">{badge || "Nile Cruise"}</span>
              {arField(isAr, cruise?.tag, cruise?.tag_ar) && (
                <span className="border border-gray-300 text-[#1E293B] px-4 py-1.5 rounded-full">{arField(isAr, cruise?.tag, cruise?.tag_ar)}</span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-1.5 break-words">{title}</h1>
            <SailingDatesLine cruise={cruise} className="mb-1.5" />
            <PortsLine cruise={cruise} className="mb-3" />

            <div className="flex items-center gap-4 mb-6">
              <StarRating rating={cruise?.rating} reviews={cruise?.reviews} />
              <span className="text-sm text-gray-500">{daysNightsText(t, cruise)}</span>
            </div>

            {(cruise?.description || cruise?.description_ar) && (
              <p className="text-[15px] leading-relaxed text-gray-600 mb-8"><bdi>{arField(isAr, cruise?.description, cruise?.description_ar)}</bdi></p>
            )}

            <div className="flex bg-[#EEF2F6] rounded-full p-1.5 mb-8 shadow-sm max-w-2xl font-semibold text-xs sm:text-sm overflow-x-auto">
              {TABS.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex-1 min-w-0 rounded-full py-2 sm:py-2.5 px-1 text-center whitespace-nowrap transition-colors ${activeTab === tab ? "bg-white shadow-sm text-[#1E293B]" : "text-gray-500 hover:text-black"}`}
                >
                  {t(TAB_LABEL_KEYS[tab])}
                </button>
              ))}
            </div>

            {activeTab === "Overview" && (
              <>
                {highlights.length > 0 && (
                  <>
                    <h3 className="text-xl font-semibold mb-4">{t("se_highlights")}</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-y-4 gap-x-8 mb-8 text-[15px] text-gray-700">
                      {highlights.map((h, i) => (
                        <div key={i} className="flex items-start gap-3">
                          <img src={checkIcon} alt="" className="w-5 h-5 object-contain shrink-0 mt-0.5" />
                          <span className="min-w-0 break-words"><bdi>{h}</bdi></span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {amenities.length > 0 && (
                  <>
                    <h3 className="text-xl font-semibold mb-4">{t("se_amenities")}</h3>
                    <div className="flex flex-wrap gap-2 text-[10px] font-semibold text-black mb-8">
                      {amenities.map((a, i) => (
                        <span key={i} className="bg-[#ECECEC] px-3 py-1.5 rounded-md">{a}</span>
                      ))}
                    </div>
                  </>
                )}
                {highlights.length === 0 && amenities.length === 0 && (
                  <p className="text-gray-500 mb-8">{t("se_overview_empty")}</p>
                )}
              </>
            )}

            {activeTab === "Itinerary" && (
              <div className="flex flex-col gap-6 mb-10">
                {itinerary.length === 0 && (
                  <p className="text-gray-500">{t("se_itinerary_empty")}</p>
                )}
                {itinerary.map((stop, i) => {
                  // The stored title_ar can be the raw English name left over
                  // from a failed translation (no dictionary entry) — only
                  // trust it when it's actually Arabic script; otherwise use
                  // the live-translation/transliteration fallback.
                  const stopTitle = isAr && !hasArabicText(stop.title_ar)
                    ? (itineraryTitlesArFallback[i] || stop.title)
                    : arField(isAr, stop.title, stop.title_ar);
                  const stopDescription = isAr
                    ? (stop.description_ar || itineraryDescriptionsAr[i] || stop.description)
                    : stop.description;
                  const programs = stopPrograms(i);
                  return (
                    <div key={i} className="border border-gray-200 rounded-2xl p-6 bg-[#F7F9FC]">
                      <div className="flex items-start gap-4">
                        <div className="w-9 h-9 shrink-0 rounded-full bg-[#2962FF] text-white flex items-center justify-center font-semibold">{i + 1}</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[#2962FF] mb-0.5">
                            {portRole(t, i, itinerary.length)}
                          </p>
                          <h4 className={`text-lg font-bold break-words ${stopDescription || programs.length ? "mb-1" : ""}`}>{stopTitle}</h4>
                          {stopDescription && (
                            <p className={`text-gray-500 break-words ${programs.length ? "mb-4" : ""}`}><bdi>{stopDescription}</bdi></p>
                          )}
                          {programs.length > 0 && (
                            // Programmes in order: Programme 1 > Programme 2 > …
                            <div className="flex flex-wrap items-center gap-2">
                              {programs.map((tag, ti) => (
                                <Fragment key={ti}>
                                  {ti > 0 && (
                                    <svg className="w-4 h-4 text-gray-400 shrink-0 rtl:rotate-180" fill="none" stroke="currentColor"
                                      strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                    </svg>
                                  )}
                                  <span className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm font-medium break-words">{tag}</span>
                                </Fragment>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === "Cabins" && (
              <div className="flex flex-col gap-4 mb-10">
                {cabins.map((cabin, idx) => {
                  const isSelected = idx === selectedCabinIdx;
                  // Live count from the seat inventory — 0 means every cabin of this type is taken
                  const soldOut = Boolean(cabin.sold_out);
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={soldOut}
                      onClick={() => { setSelectedCabinIdx(idx); setBookAttempted(false); }}
                      className={`w-full text-start rounded-2xl p-6 shadow-sm border-2 transition-all duration-200 ${
                        soldOut
                          ? "bg-gray-50 border-transparent opacity-60 cursor-not-allowed"
                          : isSelected
                          ? "bg-white border-[#2563EB] shadow-[0_0_0_4px_rgba(37,99,235,0.08)]"
                          : "bg-white border-transparent hover:border-gray-200 hover:shadow-md"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        {/* Left */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-3 mb-1">
                            {/* Radio indicator */}
                            <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              isSelected ? "border-[#2563EB] bg-[#2563EB]" : "border-gray-300"
                            }`}>
                              {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                            <h4 className="text-[17px] font-bold text-[#1E293B]">{cabin.name}</h4>
                          </div>
                          <p className="text-sm text-gray-400 ms-7 mb-3">
                            {soldOut ? t("se_sold_out") : `${cabin.available ?? 20} ${t("se_available")}`}
                            {cabin.deck ? ` · ${deckLabel(cabin.deck, isAr)}` : ""}
                          </p>
                          {cabin.description && (
                            <p className="text-sm text-[#475569] ms-7 -mt-1.5 mb-3 leading-relaxed [overflow-wrap:anywhere]">
                              <bdi>{(isAr && cabinDescriptionsAr[idx]) || cabin.description}</bdi>
                            </p>
                          )}
                          {cabinViews(idx).length > 0 && (
                            <p className="flex items-start gap-1.5 text-sm text-[#475569] ms-7 -mt-1 mb-3 [overflow-wrap:anywhere]">
                              <svg className="w-4 h-4 shrink-0 mt-0.5 text-[#2563EB]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                                <circle cx="12" cy="12" r="2.75" />
                              </svg>
                              <span className="min-w-0">
                                <span className="font-semibold text-[#1E293B]">{t("se_view_location")}:</span>{" "}
                                {cabinViews(idx).join(" · ")}
                              </span>
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2 ms-7">
                            {(cabin.features || []).map((f, fi) => (
                              <span
                                key={fi}
                                className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                                  isSelected
                                    ? "border-[#2563EB]/30 text-[#2563EB] bg-blue-50"
                                    : "border-gray-300 text-gray-600 bg-white"
                                }`}
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Right — price */}
                        <div className="text-end shrink-0">
                          <div className={`text-2xl font-bold ${isSelected ? "text-[#2563EB]" : "text-[#1E293B]"}`}>
                            {cabin.price}
                          </div>
                          <div className="text-xs text-gray-400 mt-0.5">{t("se_per_person")}</div>
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 mt-2 text-[11px] text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full font-semibold">
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                              {t("se_selected")}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === "Included" && (
              <div className="mb-10">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                  <div>
                    <h4 className="flex items-center gap-2 text-xl font-semibold mb-5">
                      <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      {t("se_whats_included")}
                    </h4>
                    <div className="space-y-4 text-[15px] text-gray-700">
                      {included.included.map((item, i) => (
                        <div key={i} className="flex items-center gap-3">
                          <img src={checkIcon} alt="" className="w-5 h-5 object-contain" /> {item}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="flex items-center gap-2 text-xl font-semibold mb-5">
                      <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                      {t("se_whats_not_included")}
                    </h4>
                    <div className="space-y-4 text-[15px] text-gray-700">
                      {included.excluded.map((item, i) => (
                        <div key={i} className="flex items-center gap-3">
                          <svg className="w-5 h-5 text-red-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                          {item}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="w-full lg:w-[350px] flex flex-col gap-6">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              {/* Price header */}
              <div className="bg-gradient-to-r from-[#2563EB] to-[#041F6C] px-6 py-5">
                {cruise?.oldPrice && cruise.oldPrice !== cruise.price && (
                  <div className="text-white/60 line-through text-sm mb-1">{cruise.oldPrice}</div>
                )}
                <div className="text-2xl font-bold text-white">
                  {cruise?.price}<span className="text-sm font-normal text-white/80">{t("se_per_person")}</span>
                </div>
                <p className="text-xs text-white/70 mt-1">{t("se_incl_taxes_fees")}</p>
              </div>

              {/* Details + actions */}
              <div className="p-6">
                <SailingDatesPanel cruise={cruise} className="mb-5" />
                <div className="space-y-3 text-sm mb-6">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-gray-500"><img src={durationIcon} alt="" className="w-4 h-4 object-contain" />{t("se_duration_lbl")}</span>
                    <span className="font-semibold text-[#1E293B]">{daysNightsText(t, cruise)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-gray-500"><img src={locationIcon} alt="" className="w-4 h-4 object-contain" />{t("se_route_lbl")}</span>
                    <span className="font-semibold text-[#1E293B] text-end">{location}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-gray-500"><img src={membersIcon} alt="" className="w-4 h-4 object-contain" />{t("se_availability_lbl")}</span>
                    <span className={`font-semibold ${soldOut || closed ? "text-rose-600" : "text-[#1E293B]"}`}>
                      {soldOut ? t("se_sold_out") : closed ? t("se_booking_closed") : guestsText(t, cruise)}
                    </span>
                  </div>
                </div>

                {soldOut ? (
                  <div role="status" className="flex items-start gap-2 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5 mb-3">
                    <svg className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 5.636a9 9 0 11-12.728 12.728A9 9 0 0118.364 5.636zM5.636 5.636l12.728 12.728" />
                    </svg>
                    <p className="text-xs text-rose-800 font-medium">{t("se_sold_out_long")}</p>
                  </div>
                ) : !bookable && <SailingClosedNote cruise={cruise} />}
                <button
                  onClick={handleBookNow}
                  disabled={!bookable}
                  className={`w-full font-semibold py-3 rounded-lg flex items-center justify-center gap-2 mb-2 transition-all ${
                    !bookable
                      ? "bg-gray-200 text-gray-500 cursor-not-allowed"
                      : selectedCabin
                        ? "bg-gradient-to-r from-[#2563EB] to-[#041F6C] text-white shadow-md hover:shadow-lg"
                        : "bg-gradient-to-r from-[#2563EB] to-[#041F6C] text-white opacity-90"
                  }`}
                >
                  {soldOut ? t("se_sold_out") : bookable ? t("se_book_now") : t("se_booking_closed")}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>

                {bookAttempted && !selectedCabin && (
                  <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 mb-3">
                    <svg className="w-4 h-4 text-amber-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-xs text-amber-700 font-medium">{t("se_select_cabin_first")}</p>
                  </div>
                )}
                <div className="flex gap-4">
                  <button
                    onClick={() => onToggleSave(cruise)}
                    className={`flex-1 border rounded-lg py-2.5 flex items-center justify-center gap-2 text-sm font-medium ${isSaved ? "border-red-300 bg-red-50 text-red-600" : "border-gray-300 bg-white text-gray-700"}`}
                  >
                    <svg className={`w-4 h-4 transition-colors ${isSaved ? "text-red-500" : "text-gray-400"}`} fill={isSaved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                    </svg>
                    {isSaved ? t("se_saved") : t("se_save")}
                  </button>
                  <button
                    onClick={() => onShare(cruise)}
                    className="flex-1 border border-gray-300 bg-white rounded-lg py-2.5 flex items-center justify-center gap-2 text-sm font-medium text-gray-700"
                  >
                    <img src={shareIcon} alt="" className="w-4 h-4" /> {t("se_share_btn")}
                  </button>
                </div>
              </div>
            </div>

            <PortsOfCallCard cruise={cruise} />

            <div className="bg-[#EEF4FB] rounded-xl p-6">
              <h4 className="text-xl font-semibold mb-2">{t("Need Help")}</h4>
              <p className="text-sm text-gray-600 mb-4 leading-relaxed">{t("Chat Description")}</p>
              <button
                onClick={() => onChatSeShat?.()}
                className="w-full border border-gray-400 bg-transparent rounded-lg py-2.5 flex items-center justify-center gap-2 text-sm font-medium text-gray-800"
              >
                <img src={chatIcon} alt="" className="w-4 h-4" /> {t("Chat Button")}
              </button>
            </div>

            <div className="bg-[#EEF4FB] rounded-xl p-6">
              <h4 className="text-xl font-semibold mb-4">{t("se_why_book")}</h4>
              <div className="space-y-3 text-sm text-gray-700">
                {[t("se_why1"), t("se_why2"), t("se_why3"), t("se_why4")].map((r, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <img src={checkIcon} alt="" className="w-4 h-4 object-contain" /> {r}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Filter Panel ─────────────────────────────────────────────────────────────

function FilterPanel({ priceRange, setPriceRange, durationChecks, setDurationChecks, amenityChecks, setAmenityChecks, amenities, onApply, onClear }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  return (
    <div className="bg-white border border-[#F4B740] rounded-xl p-5 mb-6 grid grid-cols-1 md:grid-cols-3 gap-6">
      {/* Price Range */}
      <div>
        <h4 className="font-semibold text-sm mb-3">{t("se_price_range")}</h4>
        <input
          type="range"
          min={0}
          max={3000}
          step={50}
          value={priceRange[1]}
          onChange={(e) => setPriceRange([priceRange[0], Number(e.target.value)])}
          className="w-full accent-[#2563EB]"
        />
        <div className="flex justify-between text-xs text-gray-500 mt-1">
          <span>${priceRange[0]}</span>
          <span>${priceRange[1]}</span>
        </div>
      </div>

      {/* Duration */}
      <div>
        <h4 className="font-semibold text-sm mb-3">{t("se_duration_lbl")}</h4>
        {DURATION_RANGES.map(({ key, labelKey }) => (
          <label key={key} className="flex items-center gap-2 mb-2 cursor-pointer text-sm">
            <input
              type="checkbox"
              checked={!!durationChecks[key]}
              onChange={(e) => setDurationChecks((p) => ({ ...p, [key]: e.target.checked }))}
              className="w-4 h-4 accent-[#2563EB]"
            />
            {t(labelKey)}
          </label>
        ))}
      </div>

      {/* Amenities */}
      <div>
        <h4 className="font-semibold text-sm mb-3">{t("se_amenities")}</h4>
        <div className="max-h-36 overflow-y-auto space-y-2">
          {amenities.map((a) => (
            <label key={a} className="flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={!!amenityChecks[a]}
                onChange={(e) => setAmenityChecks((p) => ({ ...p, [a]: e.target.checked }))}
                className="w-4 h-4 accent-[#2563EB]"
              />
              {arAmenity(isAr, a)}
            </label>
          ))}
        </div>
      </div>

      <div className="md:col-span-3 flex justify-end gap-3 pt-2 border-t border-gray-100">
        <button onClick={onClear}  className="px-5 py-2 border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50">{t("se_clear_all")}</button>
        <button onClick={onApply} className="px-5 py-2 bg-[#1E293B] text-white rounded-lg text-sm font-medium">{t("se_apply_filters")}</button>
      </div>
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

const SEARCH_RE = /[^a-zA-Z0-9؀-ۿ\s]/;

function ExplorePage() {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const navigate = useNavigate();
  const location = useLocation();

  // ── state ──────────────────────────────────────────────────
  const [search, setSearch]               = useState("");
  const [searchErr, setSearchErr]         = useState("");
  const [viewLocation, setViewLocation]       = useState("all");
  const [viewLocations, setViewLocations]     = useState([]);
  const [viewOpen, setViewOpen]           = useState(false);
  const [sortBy, setSortBy]               = useState("most_popular");
  const [sortOpen, setSortOpen]           = useState(false);
  const [showFilters, setShowFilters]     = useState(false);
  const [priceRange, setPriceRange]       = useState([0, 3000]);
  const [durationChecks, setDurationChecks] = useState({});
  const [amenityChecks, setAmenityChecks] = useState({});
  const [amenities, setAmenities]         = useState(["Wi-Fi", "Pool", "Spa", "Restaurant", "Bar", "Sun Deck", "Jacuzzi", "Recreation Area"]);
  const [savedIds, setSavedIds]           = useState(new Set());
  const [currentUser, setCurrentUser]     = useState(undefined); // undefined=loading, null=guest
  const [selectedDestName, setSelectedDestName] = useState("");
  // "Explore Cruise Holidays" — where to, month, nights, cruise
  const [holidaySearch, setHolidaySearch] = useState(EMPTY_HOLIDAY_SEARCH);
  // The Filters panel was applied (price / duration / amenities)
  const [filtersApplied, setFiltersApplied] = useState(false);

  const [cruises, setCruises]             = useState([]);
  const [loading, setLoading]             = useState(true);
  const [selectedCruise, setSelectedCruise] = useState(null);
  const [bookingCruise, setBookingCruise] = useState(null);
  const [bookingCabin, setBookingCabin]   = useState(null);

  // ── Fetch current user — redirect to login if not authenticated ────────
  useEffect(() => {
    const handleRedirect = () => {
      setCurrentUser(null);
      navigate("/login?redirect=" + encodeURIComponent(location.pathname + location.search), { replace: true });
    };

    fetch(`${API}/auth/me`, { credentials: "include" })
      .then((r) => r.ok ? r.json() : null)
      .then((u) => {
        if (u) {
          setCurrentUser(u);
        } else {
          handleRedirect();
        }
      })
      .catch(handleRedirect);
  }, [navigate, location]);

  // ── Fetch the View / Location choices + amenities ───────────
  useEffect(() => {
    fetch(`${API}/traveler/view-locations`).then((r) => r.ok ? r.json() : []).then(setViewLocations).catch(() => {});
    fetch(`${API}/traveler/amenities`).then((r) => r.ok ? r.json() : []).then((a) => a.length && setAmenities(a)).catch(() => {});
  }, []);
  // View / Location names as shown (Arabic: the standard ones' stored name, a
  // partner's own live-translated)
  const viewNames = useArList(
    viewLocations.map((v) => v.name), isAr,
    (name) => viewLocations.find((v) => v.name === name)?.name_ar || viewLocationAr(name), AS_TEXT,
  );

  // ── Push alerts for a signed-in traveler: EnableNotificationsPrompt (below)
  // links this browser to them, or offers to turn notifications on — a
  // traveler who books from here without opening the dashboard still gets
  // the booking pushes ──
  const currentUserId = currentUser?.id;
  const isTraveler = String(currentUser?.role || "").toLowerCase() === "traveler";

  // ── Fetch saved cruise IDs (if logged in) ─────────────────
  useEffect(() => {
    if (!currentUser) return;
    fetch(`${API}/traveler/saved-cruises/ids`, { credentials: "include" })
      .then((r) => r.ok ? r.json() : [])
      .then((ids) => setSavedIds(new Set(ids)))
      .catch(() => {});
  }, [currentUser]);

  // The query behind the list on screen (sort, type and any filters) — a
  // price refresh asks for exactly that list again
  const listQueryRef = useRef("");

  // ── Fetch cruises (re-runs on sort/type change) ────────────
  const fetchCruises = useCallback(async (activeSort = sortBy, activeView = viewLocation) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ sort: activeSort });
      if (activeView && activeView !== "all") params.set("view_location", activeView);
      listQueryRef.current = params.toString();
      const res = await fetch(`${API}/traveler/cruises?${params}`);
      setCruises(res.ok ? await res.json() : []);
    } catch {
      setCruises([]);
    } finally {
      setLoading(false);
    }
  }, [sortBy, viewLocation]);

  useEffect(() => { fetchCruises(); }, [fetchCruises]);

  // ── Admin price changes reach an open page ─────────────────
  // Back on this tab (or a price push arrived): fresh prices for the list, the
  // cruise open in details and the one being booked — no "loading" flash.
  usePriceRefresh(() => {
    if (listQueryRef.current) {
      fetch(`${API}/traveler/cruises?${listQueryRef.current}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((list) => { if (Array.isArray(list)) setCruises(list); })
        .catch(() => {});
    }
    for (const [open, setOpen] of [[selectedCruise, setSelectedCruise], [bookingCruise, setBookingCruise]]) {
      if (!open?.id) continue;
      fetch(`${API}/traveler/cruises/${open.id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((fresh) => { if (fresh) setOpen((cur) => (cur?.id === fresh.id ? { ...cur, ...fresh } : cur)); })
        .catch(() => {});
    }
  });

  // ── Handle deep link ?cruise=ID ───────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const cruiseId = params.get("cruise");
    if (cruiseId) {
      fetch(`${API}/traveler/cruises/${cruiseId}`)
        .then((r) => r.ok ? r.json() : null)
        .then((c) => { if (c) setSelectedCruise(c); })
        .catch(() => {});
    }
  }, [location.search]);

  // ── The details page opens at its top, not at the list's scroll position
  const openCruiseId = selectedCruise?.id;
  useEffect(() => {
    // (plain x, y: older iOS Safari rejects behavior "instant")
    if (openCruiseId != null) window.scrollTo(0, 0);
  }, [openCruiseId]);

  // ── Handle deep link ?destination=NAME ──────────────────────
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const destName = params.get("destination");
    if (destName) {
      setSelectedDestName(decodeURIComponent(destName));
    } else {
      setSelectedDestName("");
    }
  }, [location.search]);

  // ── Handle return after login ──────────────────────────────
  useEffect(() => {
    if (currentUser === undefined) return; // still loading
    const raw = sessionStorage.getItem("pending_cruise_booking");
    if (!raw || !currentUser) return;
    try {
      const { cruise, cabin } = JSON.parse(raw);
      sessionStorage.removeItem("pending_cruise_booking");
      if (!canBookSailing(cruise) || isSoldOut(cruise)) {
        // It sails today (or already has), or sold out — show its details, booking closed
        setSelectedCruise(cruise);
        return;
      }
      setBookingCruise(cruise);
      setBookingCabin(cabin || null);
    } catch {}
  }, [currentUser]);

  // ── Handlers ───────────────────────────────────────────────
  const handleSearch = (val) => {
    setSearch(val);
    if (SEARCH_RE.test(val)) {
      setSearchErr(t("se_search_special_chars"));
    } else if (val.length > 50) {
      setSearchErr(t("se_search_too_long"));
    } else {
      setSearchErr("");
    }
  };

  const handleViewDetails = async (cruise) => {
    try {
      const res = await fetch(`${API}/traveler/cruises/${cruise.id}`);
      setSelectedCruise(res.ok ? await res.json() : cruise);
    } catch {
      setSelectedCruise(cruise);
    }
  };

  const handleBookNow = (cruise, cabin) => {
    if (!canBookSailing(cruise) || isSoldOut(cruise)) return;
    if (!currentUser) {
      sessionStorage.setItem("pending_cruise_booking", JSON.stringify({ cruise, cabin }));
      navigate("/login?redirect=" + encodeURIComponent(location.pathname + location.search));
      return;
    }
    setBookingCruise(cruise);
    setBookingCabin(cabin || null);
    setSelectedCruise(null);
  };

  const handleNativeShare = async (cruise) => {
    const link = `${window.location.origin}/explore?cruise=${cruise.id}`;
    try {
      await navigator.share({
        title: cruise.title,
        text: `🚢 ${cruise.title} — ${cruise.days || "5 Days"} from ${cruise.price || "$0"}/person`,
        url: link,
      });
    } catch (e) {
      if (e.name !== "AbortError") {
        navigator.clipboard.writeText(link).catch(() => {});
      }
    }
  };

  const handleToggleSave = async (cruise) => {
    if (!currentUser) {
      sessionStorage.setItem("pending_cruise_booking", JSON.stringify({ cruise, cabin: null }));
      navigate("/login?redirect=" + encodeURIComponent(location.pathname + location.search));
      return;
    }
    const isSaved = savedIds.has(cruise.id);
    if (isSaved) {
      await fetch(`${API}/traveler/save-cruise/${cruise.id}`, { method: "DELETE", credentials: "include" });
      setSavedIds((s) => { const n = new Set(s); n.delete(cruise.id); return n; });
    } else {
      // Saved = wants its price alerts: turn push on for this browser (the
      // prompt needs this click, so it starts before the save request)
      enablePushForSavedCruise().catch(() => {});
      await fetch(`${API}/traveler/save-cruise/${cruise.id}`, { method: "POST", credentials: "include" });
      setSavedIds((s) => new Set([...s, cruise.id]));
    }
  };

  const handleApplyFilters = () => {
    const params = new URLSearchParams({ sort: sortBy });
    if (viewLocation !== "all") params.set("view_location", viewLocation);
    if (priceRange[0] > 0)   params.set("price_min", priceRange[0]);
    if (priceRange[1] < 3000) params.set("price_max", priceRange[1]);
    const durations = Object.entries(durationChecks).filter(([, v]) => v).map(([k]) => k).join(",");
    if (durations) params.set("duration_ranges", durations);
    const amenitiesParam = Object.entries(amenityChecks).filter(([, v]) => v).map(([k]) => k).join(",");
    if (amenitiesParam) params.set("amenities_filter", amenitiesParam);

    setLoading(true);
    setFiltersApplied(params.toString() !== new URLSearchParams({ sort: sortBy }).toString());
    listQueryRef.current = params.toString();
    fetch(`${API}/traveler/cruises?${params}`)
      .then((r) => r.ok ? r.json() : [])
      .then(setCruises)
      .catch(() => setCruises([]))
      .finally(() => { setLoading(false); setShowFilters(false); });
  };

  const handleClearFilters = () => {
    setFiltersApplied(false);
    setPriceRange([0, 3000]);
    setDurationChecks({});
    setAmenityChecks({});
    fetchCruises();
    setShowFilters(false);
  };

  const handleSortChange = (val) => {
    setSortBy(val);
    setSortOpen(false);
    fetchCruises(val, viewLocation);
  };

  const handleViewChange = (val) => {
    setViewLocation(val);
    setViewOpen(false);
    fetchCruises(sortBy, val);
  };

  // ── Filter cruises client-side by search text & destination ─────────────
  const displayed = cruises.filter((c) => {
    if (!matchesHolidaySearch(c, holidaySearch)) return false;
    if (selectedDestName) {
      const destTerm = selectedDestName.toLowerCase();
      const loc = (c.location || "").toLowerCase();
      const locAr = (c.location_ar || "").toLowerCase();
      const desc = (c.description || "").toLowerCase();
      const descAr = (c.description_ar || "").toLowerCase();
      const title = (c.title || "").toLowerCase();
      const titleAr = (c.title_ar || "").toLowerCase();
      if (
        !loc.includes(destTerm) && !locAr.includes(destTerm) &&
        !desc.includes(destTerm) && !descAr.includes(destTerm) &&
        !title.includes(destTerm) && !titleAr.includes(destTerm)
      ) {
        return false;
      }
    }
    if (searchErr || !search.trim()) return true;
    // Match against both languages so an Arabic query finds Arabic-named
    // cruises too, not just whichever language the traveler happens to view.
    const term = search.toLowerCase();
    return (
      c.title?.toLowerCase().includes(term) ||
      c.title_ar?.toLowerCase().includes(term) ||
      c.location?.toLowerCase().includes(term) ||
      c.location_ar?.toLowerCase().includes(term)
    );
  });

  // ── Views ──────────────────────────────────────────────────
  if (bookingCruise) {
    return (
      <CruiseBooking
        cruise={bookingCruise}
        selectedCabin={bookingCabin}
        currentUser={currentUser}
        onBack={() => { setSelectedCruise(bookingCruise); setBookingCruise(null); setBookingCabin(null); }}
        onExit={() => { setSelectedCruise(null); setBookingCruise(null); setBookingCabin(null); }}
      />
    );
  }

  if (selectedCruise) {
    return (
      <>
        <CruiseDetails
          cruise={selectedCruise}
          onBack={() => setSelectedCruise(null)}
          onBookNow={handleBookNow}
          savedIds={savedIds}
          onToggleSave={handleToggleSave}
          onShare={handleNativeShare}
          onChatSeShat={() => navigate("/", { state: { openSeShat: true } })}
        />
      </>
    );
  }

  const sortLabelKey = SORT_OPTIONS.find((o) => o.value === sortBy)?.labelKey || "se_sort_popular";
  // Anything narrowing the list: the holiday search, the search box, a cruise
  // type, the Filters panel, or a destination link
  const searching = holidaySearchCount(holidaySearch) > 0 || Boolean(search.trim() && !searchErr)
    || viewLocation !== "all" || filtersApplied || Boolean(selectedDestName);
  const viewLabel = viewLocation === "all"
    ? t("se_view_location")
    : viewNames[viewLocations.findIndex((v) => v.name === viewLocation)] || viewLocation;

  return (
    <section className="w-full bg-[#F7F9FC] min-h-screen py-10 font-poppins">
      {currentUserId && isTraveler && <EnableNotificationsPrompt key={currentUserId} />}
      <div className="max-w-7xl mx-auto px-4 lg:px-20">
        <CruiseHolidaySearch cruises={cruises} applied={holidaySearch} onApply={setHolidaySearch} />

        {/* A results heading only once the traveler has searched or filtered */}
        {searching && (
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 mb-4">
            <h2 className="text-xl sm:text-2xl font-semibold text-[#1E293B]">
              {t("se_results_title")} <span className="text-[#0160B5]">({displayed.length})</span>
            </h2>
            {displayed.length > 0 && (
              <p className="text-xs sm:text-sm text-gray-500">
                {displayed.length} {displayed.length === 1 ? t("se_cruise_singular") : t("se_cruise_plural")} {t("se_available_by_seshat")}
              </p>
            )}
          </div>
        )}

        {/* ── Search + Sort Bar ── */}
        <div className="flex flex-col md:flex-row gap-3 border-2 border-[#F4B740] rounded-xl p-3 mb-2 bg-white relative">
          {/* Search (min-w-0: it gives way, so the row fits a tablet — the
              Arabic labels beside it are longer) */}
          <div className={`flex-1 min-w-0 flex items-center gap-2 rounded-lg px-4 py-3 ${searchErr ? "bg-red-50" : "bg-[#E5E5E5]"}`}>
            <img loading="lazy" src={searchIcon} alt="" className="w-4 h-4 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder={t("se_search_placeholder")}
              maxLength={60}
              className="flex-1 min-w-0 w-full text-[13px] font-semibold bg-transparent outline-none text-[#1E293B] placeholder-[#1E293B]"
            />
          </div>

          {/* View / Location: cruises with a cabin type that has it */}
          <div className="relative">
            <button
              onClick={() => { setViewOpen((p) => !p); setSortOpen(false); }}
              className="text-[13px] font-semibold px-4 py-3 rounded-lg bg-[#E5E5E5] flex items-center gap-2 text-[#1E293B] min-w-[160px] justify-between"
            >
              <span className="truncate max-w-[150px]">{viewLabel}</span>
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
            </button>
            {viewOpen && (
              <div className="absolute top-full start-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-20 min-w-[220px] overflow-hidden">
                {[{ value: "all", label: t("se_all_views") }, ...viewLocations.map((v, i) => ({ value: v.name, label: viewNames[i] || v.name }))].map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => handleViewChange(opt.value)}
                    className={`w-full text-left px-4 py-3 text-sm hover:bg-gray-50 flex items-center justify-between ${viewLocation === opt.value ? "font-semibold text-[#2563EB]" : "text-[#1E293B]"}`}
                  >
                    {opt.label}
                    {viewLocation === opt.value && <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Sort Dropdown */}
          <div className="relative">
            <button
              onClick={() => { setSortOpen((p) => !p); setViewOpen(false); }}
              className="text-[13px] font-semibold px-4 py-3 rounded-lg bg-[#E5E5E5] flex items-center gap-2 text-[#1E293B] min-w-[160px] justify-between"
            >
              <span>{t(sortLabelKey)}</span>
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
            </button>
            {sortOpen && (
              <div className="absolute top-full start-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-20 min-w-[200px] overflow-hidden">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => handleSortChange(opt.value)}
                    className={`w-full text-left px-4 py-3 text-sm hover:bg-gray-50 flex items-center justify-between ${sortBy === opt.value ? "font-semibold text-[#2563EB]" : "text-[#1E293B]"}`}
                  >
                    {t(opt.labelKey)}
                    {sortBy === opt.value && <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Filters Button */}
          <button
            onClick={() => setShowFilters((p) => !p)}
            className={`text-[13px] font-semibold px-4 py-3 rounded-lg flex items-center gap-2 transition ${showFilters ? "bg-[#2563EB] text-white" : "bg-[#E5E5E5] text-[#1E293B]"}`}
          >
            <img loading="lazy" src={filtersIcon} alt="" className="w-4 h-4" />
            {t("se_filters_btn")}
          </button>
        </div>

        {/* Search error */}
        {searchErr && <p className="text-[#FF0D0D] text-xs mb-2 px-1">{searchErr}</p>}

        {/* Filter Panel */}
        {showFilters && (
          <FilterPanel
            priceRange={priceRange}
            setPriceRange={setPriceRange}
            durationChecks={durationChecks}
            setDurationChecks={setDurationChecks}
            amenityChecks={amenityChecks}
            setAmenityChecks={setAmenityChecks}
            amenities={amenities}
            onApply={handleApplyFilters}
            onClear={handleClearFilters}
          />
        )}

        {/* Cruise Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-6">
            {[1, 2, 3].map((i) => <div key={i} className="bg-white rounded-xl h-80 animate-pulse" />)}
          </div>
        ) : displayed.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-6">
            {displayed.map((cruise) => (
              <CruiseCard
                key={cruise.id}
                cruise={cruise}
                onViewDetails={handleViewDetails}
                savedIds={savedIds}
                onToggleSave={handleToggleSave}
                onShare={handleNativeShare}
              />
            ))}
          </div>
        ) : (
          <div className="text-center text-gray-500 py-16 mt-6">
            <p className="text-lg font-medium mb-2">{t("se_no_cruises")}</p>
            <p className="text-sm">{t("se_try_adjusting")}</p>
          </div>
        )}
      </div>

      {/* Close dropdowns on outside click */}
      {(sortOpen || viewOpen) && (
        <div className="fixed inset-0 z-10" onClick={() => { setSortOpen(false); setViewOpen(false); }} />
      )}
    </section>
  );
}

// Opened by the landing page's Start Exploring button: the cinematic intro
// plays first (components/explore/ExploreIntro.jsx, utils/exploreIntro.js),
// then the page settles into place as the scene drops away. Every click
// plays it; a refresh or Back doesn't.
export default function StartExplore() {
  const [intro, setIntro] = useState(exploreIntroDue);
  const [arriving, setArriving] = useState(false);
  useEffect(() => { settleExploreIntro(); }, []);

  return (
    <>
      {intro && (
        <ExploreIntro
          onDrop={() => setArriving(true)}
          onDone={() => { setIntro(false); setArriving(false); }}
        />
      )}
      <div className={arriving ? "xi-page-arrive" : undefined}>
        <ExplorePage />
      </div>
    </>
  );
}
