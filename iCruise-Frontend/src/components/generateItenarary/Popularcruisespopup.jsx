import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";

const BASE = import.meta.env.VITE_API_BASE_URL;

// ── Fallback background assets (rotated per card when no API image) ───────────
import bg1 from "../../assets/nile-img.png";
import bg2 from "../../assets/cruiseFull.png";
import bg3 from "../../assets/curiseImageHD.png";
import bg4 from "../../assets/journey-img.png";

// ── Panel background texture ──────────────────────────────────────────────────
import panelBg   from "../../assets/inner-bg.png";
import icruiseLogo from "../../assets/icruise-logo.png";
import { seshatPopupStyle } from "./seshatTheme";
import { formatDay, formatRange } from "../../utils/sailingDates";

// ── Icon assets (mapped from original sprint4 icons) ─────────────────────────
import dateIcon   from "../../assets/event-icon.png";
import dollarIcon from "../../assets/make-payment-icon.png";
import modeIcon   from "../../assets/cruise-icon.png";
import ratingIcon from "../../assets/ratings.png";
import bookBtn    from "../../assets/booking-confirm.png";

const FALLBACK_BGS = [bg1, bg2, bg3, bg4];

// ── Badge Arabic translations ──────────────────────────────────────────────────
const BADGE_AR = {
  "Same Destination":         "نفس الوجهة",
  "Same Destination & Style": "نفس الوجهة والأسلوب",
  "Same Travel Style":        "نفس أسلوب السفر",
  "Similar Duration":         "مدة مماثلة",
  "Same Budget Range":        "نفس نطاق الميزانية",
  "Popular Choice":           "اختيار شائع",
  "Trending Now":             "الأكثر طلباً الآن",
  "Most Booked":              "الأكثر حجزاً",
  "Top Rated":                "الأعلى تقييماً",
  "Featured":                 "مميز",
  "Promotional":              "ترويجي",
  "High Priority":            "أولوية عالية",
  "High Bookings":            "حجوزات عالية",
  "Popular Cruises":          "رحلات شائعة",
  "Frequently Booked":        "يُحجز كثيراً",
};

// ── Poppins font ──────────────────────────────────────────────────────────────
if (!document.getElementById("poppins-font")) {
  const link = document.createElement("link");
  link.id = "poppins-font";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap";
  document.head.appendChild(link);
}
const F = "'Poppins',sans-serif";

// ── Skeleton card ─────────────────────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div
      style={{
        borderRadius: 14,
        height: 190,
        background: "rgba(255,255,255,0.18)",
        animation: "pop-shimmer 1.4s ease-in-out infinite",
      }}
    />
  );
}

// ── Skeleton section ──────────────────────────────────────────────────────────
function Skeleton() {
  return (
    <>
      <style>{`@keyframes pop-shimmer{0%,100%{opacity:0.6}50%{opacity:1}}`}</style>
      {[1, 2, 3].map((s) => (
        <div key={s} style={{ marginBottom: 24 }}>
          <div style={{ height: 18, width: 160, background: "rgba(255,255,255,0.2)", borderRadius: 6, marginBottom: 12 }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12 }}>
            {[1, 2, 3, 4].slice(0, s === 1 ? 4 : 3).map((i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

// ── Cruise Card ───────────────────────────────────────────────────────────────
function CruiseCard({ cruise, index, isAr, onBook, onView, showRating = false }) {
  const name = isAr ? (cruise.name_ar || cruise.name) : cruise.name;
  const price = cruise.price || cruise.budget_label || "—";
  const nights = cruise.nights;
  const tag = isAr ? (cruise.tag_ar || cruise.tag || "") : (cruise.tag || "");
  const badgeText = isAr ? (BADGE_AR[cruise.badge] || cruise.badge) : cruise.badge;
  // Travelers' reviews (the ratings table); nothing made up when there are none
  const rating = cruise.rating != null && cruise.reviews > 0 ? Number(cruise.rating).toFixed(1) : null;

  const bgSrc = FALLBACK_BGS[index % FALLBACK_BGS.length];

  return (
    <div
      style={{
        position: "relative",
        borderRadius: 14,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 4px 18px rgba(0,0,0,0.25)",
        fontFamily: F,
      }}
    >
      {/* Background image */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `url("${encodeURI(bgSrc)}")`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      />
      {/* Blue gradient overlay */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(145deg,rgba(17,85,187,0.88) 0%,rgba(21,101,192,0.86) 45%,rgba(25,118,210,0.84) 100%)",
        }}
      />
      {/* Shine */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse at 70% 10%,rgba(255,255,255,0.09) 0%,transparent 60%)",
          pointerEvents: "none",
        }}
      />

      {/* Content */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          padding: "13px 13px 11px",
          display: "flex",
          flexDirection: "column",
          flex: 1,
        }}
      >
        {/* Badge */}
        {cruise.badge && (
          <span
            style={{
              alignSelf: "flex-start",
              background: "linear-gradient(135deg,#27A1FF,#008BFF)",
              color: "#fff",
              fontSize: 9,
              fontWeight: 600,
              fontFamily: F,
              padding: "2px 8px",
              borderRadius: 20,
              marginBottom: 6,
              letterSpacing: "0.3px",
            }}
          >
            {badgeText}
          </span>
        )}

        {/* Name */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            margin: "0 0 10px",
          }}
        >
          <img
            src={icruiseLogo}
            alt=""
            style={{ width: 16, height: 16, objectFit: "contain", flexShrink: 0 }}
          />
          <p
            style={{
              color: "#fff",
              fontWeight: 700,
              fontSize: 14,
              fontFamily: F,
              margin: 0,
              lineHeight: 1.3,
              textAlign: "center",
            }}
          >
            {name}
          </p>
        </div>

        {/* Details */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
          {/* Start sailing → return sailing */}
          {cruise.sailing_start_date && (
            <span style={{ color: "#fff", fontSize: 12, fontWeight: 600, fontFamily: F, display: "flex", alignItems: "center", gap: 7 }}>
              <img src={dateIcon} alt="" style={{ width: 13, height: 13, objectFit: "contain" }} />
              {formatRange(cruise.sailing_start_date, cruise.sailing_end_date, isAr)}
            </span>
          )}
          {cruise.booking_closes_on && (
            <span style={{ color: "#FDE68A", fontSize: 11.5, fontWeight: 600, fontFamily: F, display: "flex", alignItems: "center", gap: 7 }}>
              <img src={dateIcon} alt="" style={{ width: 13, height: 13, objectFit: "contain" }} />
              {isAr ? "يُغلق الحجز: " : "Booking closes "}{formatDay(cruise.booking_closes_on, isAr)}
            </span>
          )}
          {nights != null && (
            <span style={{ color: "#fff", fontSize: 12, fontWeight: 500, fontFamily: F, display: "flex", alignItems: "center", gap: 7 }}>
              <img src={dateIcon} alt="" style={{ width: 13, height: 13, objectFit: "contain" }} />
              {isAr ? `${nights} ليالٍ` : `${nights} Nights`}
            </span>
          )}
          <span style={{ color: "#fff", fontSize: 12, fontWeight: 500, fontFamily: F, display: "flex", alignItems: "center", gap: 7 }}>
            <img src={dollarIcon} alt="" style={{ width: 13, height: 13, objectFit: "contain" }} />
            {price}
          </span>
          {tag && (
            <span style={{ color: "#fff", fontSize: 12, fontWeight: 500, fontFamily: F, display: "flex", alignItems: "center", gap: 7 }}>
              <img src={modeIcon} alt="" style={{ width: 13, height: 13, objectFit: "contain" }} />
              {tag}
            </span>
          )}
          {/* Rating — only shown in Trending section */}
          {showRating && (
            <span style={{ color: "#FFD700", fontSize: 12, fontWeight: 600, fontFamily: F, display: "flex", alignItems: "center", gap: 7 }}>
              <img src={ratingIcon} alt="" style={{ width: 13, height: 13, objectFit: "contain" }} />
              {rating
                ? `${rating} ★ (${cruise.reviews})`
                : (isAr ? "لا توجد تقييمات بعد" : "No reviews yet")}
            </span>
          )}
        </div>

        {/* View + Book buttons */}
        <div style={{ display: "flex", gap: 7, marginTop: "auto" }}>
          {/* View button */}
          <button
            onClick={() => onView && onView(cruise)}
            style={{
              flex: "0 0 38%",
              padding: "7px 0",
              borderRadius: 8,
              background: "rgba(255,255,255,0.14)",
              border: "1px solid rgba(255,255,255,0.42)",
              color: "#fff",
              fontSize: 12,
              fontWeight: 500,
              fontFamily: F,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              backdropFilter: "blur(3px)",
            }}
          >
            {/* Eye icon */}
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            {isAr ? "عرض" : "View"}
          </button>

          {/* Book Now button */}
          <button
            onClick={() => onBook && onBook(cruise)}
            style={{
              flex: 1,
              padding: "7px 0",
              borderRadius: 8,
              background: "linear-gradient(135deg,#1565C0 0%,#1976D2 60%,#42A5F5 100%)",
              border: "none",
              color: "#fff",
              fontSize: 12,
              fontWeight: 700,
              fontFamily: F,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <img src={bookBtn} alt="" style={{ width: 13, height: 13, objectFit: "contain" }} />
            {isAr ? "احجز" : "Book"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Inline icons for the read-only cruise details dialog ──────────────────────
const ViewIco = {
  Close:   () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  Map:     () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>,
  Ship:    () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M3 17l.9 3H20.1l.9-3"/><path d="M3 13l9-9 9 9"/><path d="M12 4v9"/></svg>,
  Cal:     () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  Clock:   () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  Dollar:  () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v12M9 9.5h4.5a1.5 1.5 0 010 3H10.5a1.5 1.5 0 000 3H15"/></svg>,
  Sparkle: () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M12 2l2 7h7l-5.5 4 2 7L12 16l-5.5 4 2-7L3 9h7z"/></svg>,
};

// ── Detail row for the cruise details dialog ───────────────────────────────────
function ViewDetailRow({ icon, label, val }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <span style={{ marginTop: 2, flexShrink: 0 }}>{icon}</span>
      <span style={{ width: 140, flexShrink: 0, opacity: 0.85, fontFamily: F }}>{label}</span>
      <span style={{ fontWeight: 600, fontSize: 12, fontFamily: F, wordBreak: "break-word" }}>{val || "—"}</span>
    </div>
  );
}

// ── Parse the cruise's port field, which may be a JSON array string,
// a real array, or a plain comma/slash separated string ──────────────────────
function parsePortList(port) {
  if (Array.isArray(port)) return port.map((p) => String(p).trim()).filter(Boolean);
  if (!port) return [];
  const trimmed = String(port).trim();
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((p) => String(p).trim()).filter(Boolean);
    } catch {
      // fall through to plain-string parsing
    }
  }
  return trimmed
    .replace(/^\[|\]$/g, "")
    .split(/[,/]/)
    .map((p) => p.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

// ── Cruise Details dialog (read-only "View") ───────────────────────────────────
function CruiseViewDialog({ cruise, isAr, onClose }) {
  if (!cruise) return null;

  const name        = isAr ? (cruise.name_ar || cruise.name) : cruise.name;
  const destination = isAr ? (cruise.destination_ar || cruise.destination) : cruise.destination;
  const duration    = cruise.nights != null
    ? (isAr ? `${cruise.nights} ليالٍ` : `${cruise.nights} Nights`)
    : "—";
  const price      = cruise.price || cruise.budget_label || "—";
  const travelDate = isAr ? "تواريخ مرنة" : "Flexible Dates";
  const longDay = (iso) => formatDay(iso, isAr, { day: "numeric", month: "long", year: "numeric" });

  const portsEn = parsePortList(cruise.port);
  const portsAr = parsePortList(cruise.port_ar);
  const ports = isAr && portsAr.length === portsEn.length && portsAr.length ? portsAr : portsEn;

  // The child-fare offer leads Onboard Highlights when the cruise has one
  const childFare = (isAr && cruise.child_fare_note_ar) || cruise.child_fare_note || "";
  const highlights = [
    ...(childFare ? [childFare] : []),
    ...((isAr && cruise.description_ar) || cruise.description || "")
      .split(".")
      .map((s) => s.trim())
      .filter((s) => s.length > 10)
      .slice(0, 4),
  ];

  const whyRecommend = isAr
    ? (BADGE_AR[cruise.recommendation_tag] || cruise.tag_ar || cruise.recommendation_tag || cruise.tag || "")
    : (cruise.recommendation_tag || cruise.tag || "");

  const details = [
    { icon: <ViewIco.Map />,    label: isAr ? "الوجهة" : "Destination",        val: destination },
    { icon: <ViewIco.Ship />,   label: isAr ? "اسم الرحلة" : "Cruise Name",     val: name },
    // The cruise's own start / return sailing
    ...(cruise.sailing_start_date
      ? [
          { icon: <ViewIco.Cal />, label: isAr ? "بدء الإبحار" : "Start Sailing",  val: longDay(cruise.sailing_start_date) },
          { icon: <ViewIco.Cal />, label: isAr ? "العودة" : "Return Sailing",     val: longDay(cruise.sailing_end_date) || "—" },
          ...(cruise.booking_closes_on
            ? [{ icon: <ViewIco.Cal />, label: isAr ? "يُغلق الحجز" : "Booking Closes", val: longDay(cruise.booking_closes_on) }]
            : []),
        ]
      : [{ icon: <ViewIco.Cal />, label: isAr ? "تاريخ السفر" : "Travel Date", val: travelDate }]),
    { icon: <ViewIco.Clock />,  label: isAr ? "المدة" : "Duration",            val: duration },
    { icon: <ViewIco.Dollar />, label: isAr ? "السعر التقديري" : "Estimated Price", val: price },
  ];

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: F, padding: 16 }}
      dir={isAr ? "rtl" : "ltr"}
    >
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }} />
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: "95%",
          maxWidth: 480,
          maxHeight: "90vh",
          overflowY: "auto",
          borderRadius: 16,
          padding: "20px 22px",
          color: "#fff",
          textAlign: "left",
          boxShadow: "0 20px 60px rgba(13,71,161,0.35)",
          ...seshatPopupStyle,
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14 }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, fontFamily: F, margin: 0, lineHeight: 1.3 }}>
            {isAr ? "تفاصيل الرحلة" : "Cruise Details"}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{ width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "50%", background: "rgba(255,255,255,0.25)", border: "none", cursor: "pointer", flexShrink: 0 }}
          >
            <ViewIco.Close />
          </button>
        </div>

        {/* Detail rows */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12, fontSize: 12 }}>
          {details.map(({ icon, label, val }) => (
            <ViewDetailRow key={label} icon={icon} label={label} val={val} />
          ))}
        </div>

        <div style={{ borderTop: "1px solid rgba(255,255,255,0.3)", margin: "8px 0" }} />

        {/* Ports Covered */}
        {ports.length > 0 && (
          <>
            <div style={{ padding: "12px 0" }}>
              <p style={{ fontSize: 14, fontWeight: 700, fontFamily: F, margin: "0 0 8px" }}>
                {isAr ? "الموانئ المشمولة" : "Ports Covered"}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, fontFamily: F }}>
                {ports.map((port, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: "#86efac", fontWeight: 700 }}>→</span>
                    <span>{port}</span>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ borderTop: "1px solid rgba(255,255,255,0.3)" }} />
          </>
        )}

        {/* Onboard Highlights */}
        {highlights.length > 0 && (
          <div style={{ padding: "12px 0" }}>
            <p style={{ fontSize: 14, fontWeight: 700, fontFamily: F, margin: "0 0 8px" }}>
              {isAr ? "أبرز الأنشطة على متن السفينة" : "Onboard Highlights"}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, fontFamily: F }}>
              {highlights.map((h, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span>•</span>
                  <span>{h}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Why we recommend this */}
        {whyRecommend && (
          <>
            <div style={{ borderTop: "1px solid rgba(255,255,255,0.3)" }} />
            <div style={{ padding: "12px 0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <ViewIco.Sparkle />
                <p style={{ fontSize: 13, fontWeight: 600, fontFamily: F, margin: 0 }}>
                  {isAr ? "لماذا نوصي بهذه الرحلة" : "Why we recommend this"}
                </p>
              </div>
              <p style={{ fontSize: 12, fontStyle: "italic", opacity: 0.85, fontFamily: F, margin: 0 }}>
                "{whyRecommend}"
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Section ───────────────────────────────────────────────────────────────────
function Section({ title, cruises, isAr, onBook, onView, showRating = false }) {
  if (!cruises || cruises.length === 0) return null;
  return (
    <div style={{ marginBottom: 24 }}>
      <h3
        style={{
          color: "#fff",
          fontWeight: 700,
          fontSize: 16,
          fontFamily: F,
          margin: "0 0 12px",
          textAlign: isAr ? "right" : "left",
        }}
      >
        {title}
      </h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12, alignItems: "stretch" }}>
        {cruises.map((c, i) => (
          <CruiseCard key={c.id || i} cruise={c} index={i} isAr={isAr} onBook={onBook} onView={onView} showRating={showRating} />
        ))}
      </div>
    </div>
  );
}

// ── Popup Root ────────────────────────────────────────────────────────────────
export default function PopularCruisesPopup({
  onClose,
  onBookCruise,
  destinationId    = null,
  durationId       = null,
  budgetCategoryId = null,
  travelStyleId    = null,
}) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const [data,    setData]    = useState({ recommended: [], similar: [], trending: [], mapping_empty: false, reco_empty: false });
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [viewCruise, setViewCruise] = useState(null);

  const doRetry = () => { setLoading(true); setError(""); setRetryCount(c => c + 1); };

  useEffect(() => {
    if (!loading) return;
    const p = new URLSearchParams();
    if (destinationId)    p.set("destination_id",     destinationId);
    if (durationId)       p.set("duration_id",        durationId);
    if (budgetCategoryId) p.set("budget_category_id", budgetCategoryId);
    if (travelStyleId)    p.set("travel_style_id",    travelStyleId);

    fetch(`${BASE}/recommendations/popular?${p}`, { credentials: "include" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json) => {
        // Defensive: ensure all sections are arrays regardless of API shape
        const safe = {
          recommended:   Array.isArray(json?.recommended)   ? json.recommended   : [],
          similar:       Array.isArray(json?.similar)       ? json.similar       : [],
          trending:      Array.isArray(json?.trending)      ? json.trending      : [],
          mapping_empty: json?.mapping_empty === true,
          reco_empty:    json?.reco_empty    === true,
        };
        setData(safe);
        setLoading(false);
      })
      .catch((err) => {
        console.error("[PopularCruisesPopup] fetch error:", err);
        setError(isAr ? "تعذّر تحميل التوصيات." : "Failed to load recommendations.");
        setLoading(false);
      });
  }, [loading, retryCount, destinationId, durationId, budgetCategoryId, travelStyleId]);

  const handleBook = (cruise) => {
    if (onBookCruise) onBookCruise(cruise);
    else onClose();
  };

  const isMappingEmpty = !loading && !error && data.mapping_empty === true;
  const isRecoEmpty    = !loading && !error && !data.mapping_empty && data.reco_empty === true;

  const isEmpty =
    !loading &&
    !error &&
    !data.mapping_empty &&
    !data.reco_empty &&
    !data.recommended?.length &&
    !data.similar?.length &&
    !data.trending?.length;

  const sections = [
    { key: "recommended", title: isAr ? "موصى به لك" : "Recommended For You",               cruises: data.recommended, showRating: false },
    { key: "similar",     title: isAr ? "مشابه لاهتماماتك" : "Similar to Your Interests",  cruises: data.similar,     showRating: false },
    { key: "trending",    title: isAr ? "الأكثر طلباً في ميزانيتك" : "Trending in Your Budget", cruises: data.trending, showRating: true  },
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: F,
      }}
      dir={isAr ? "rtl" : "ltr"}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(0,0,0,0.45)",
          backdropFilter: "blur(4px)",
        }}
      />

      {/* Panel */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          ...seshatPopupStyle,
          borderRadius: 16,
          width: "90%",
          maxWidth: 672,
          maxHeight: "90vh",
          boxShadow: "0 20px 60px rgba(13,71,161,0.35)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Panel background texture */}
        <img
          src={panelBg}
          alt=""
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.15,
            pointerEvents: "none",
            zIndex: 0,
          }}
        />

        {/* Scrollable content */}
        <div
          style={{
            position: "relative",
            zIndex: 1,
            overflowY: "auto",
            padding: "24px 22px 28px",
            scrollbarWidth: "thin",
            scrollbarColor: "rgba(255,255,255,0.3) transparent",
            minHeight: 200,
          }}
        >
          {/* Close button */}
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              position: "absolute",
              top: 14,
              [isAr ? "left" : "right"]: 14,
              background: "rgba(255,255,255,0.25)",
              border: "none",
              borderRadius: "50%",
              width: 28,
              height: 28,
              cursor: "pointer",
              color: "#0D47A1",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 16,
              fontWeight: 700,
              fontFamily: F,
            }}
          >
            ×
          </button>

          {/* Heading */}
          <h2
            style={{
              color: "#fff",
              fontWeight: 800,
              fontSize: 18,
              fontFamily: F,
              margin: "0 0 20px",
              textAlign: isAr ? "right" : "left",
              paddingRight: isAr ? 0 : 36,
              paddingLeft: isAr ? 36 : 0,
            }}
          >
            {isAr ? "الرحلات الشعبية" : "Popular Cruises"}
          </h2>

          {/* Loading */}
          {loading && <Skeleton />}

          {/* Error */}
          {!loading && error && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "48px 0", gap: 14 }}>
              <span style={{ fontSize: 40 }}>🚢</span>
              <p style={{ color: "#fff", fontSize: 14, fontFamily: F, textAlign: "center", margin: 0 }}>{error}</p>
              <button
                onClick={doRetry}
                style={{
                  color: "#fff",
                  background: "rgba(255,255,255,0.2)",
                  border: "1px solid rgba(255,255,255,0.4)",
                  borderRadius: 8,
                  padding: "8px 20px",
                  cursor: "pointer",
                  fontFamily: F,
                  fontSize: 13,
                }}
              >
                {isAr ? "إعادة المحاولة" : "Retry"}
              </button>
            </div>
          )}

          {/* Mapping empty — admin hasn't set up cruise mappings */}
          {isMappingEmpty && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "48px 0", gap: 14, textAlign: "center" }}>
              <span style={{ fontSize: 44 }}>⚙️</span>
              <p style={{ color: "#fff", fontSize: 15, fontWeight: 700, fontFamily: F, margin: 0 }}>
                {isAr ? "لم يتم إعداد ربط الرحلات بعد" : "Cruise mappings not configured yet"}
              </p>
              <p style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, fontFamily: F, margin: 0 }}>
                {isAr ? "يرجى التواصل مع المسؤول لإعداد الرحلات، ثم حاول مجدداً." : "Please ask your administrator to configure cruise mappings, then try again."}
              </p>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={doRetry}
                  style={{ color: "#fff", background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.4)", borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontFamily: F, fontSize: 13 }}>
                  {isAr ? "إعادة المحاولة" : "Retry"}
                </button>
                <button
                  onClick={onClose}
                  style={{ color: "#fff", background: "rgba(37,99,235,0.85)", border: "none", borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontFamily: F, fontSize: 13, fontWeight: 700 }}>
                  {isAr ? "حسناً" : "OK"}
                </button>
              </div>
            </div>
          )}

          {/* Admin removed all recommendations */}
          {isRecoEmpty && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "56px 0", gap: 16, textAlign: "center" }}>
              <span style={{ fontSize: 44 }}>🚢</span>
              <p style={{ color: "#fff", fontSize: 16, fontWeight: 700, fontFamily: F, margin: 0 }}>
                {isAr ? "لا توجد توصيات متاحة" : "No Recommendations Available"}
              </p>
              <p style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, fontFamily: F, margin: 0 }}>
                {isAr
                  ? "لم يتم تكوين أي توصيات بعد من قِبل المسؤول."
                  : "No recommendations have been configured by the admin yet."}
              </p>
              <button
                onClick={onClose}
                style={{ color: "#fff", background: "rgba(37,99,235,0.85)", border: "none", borderRadius: 10, padding: "10px 28px", cursor: "pointer", fontFamily: F, fontSize: 13, fontWeight: 700 }}>
                {isAr ? "حسناً" : "OK"}
              </button>
            </div>
          )}

          {/* Empty — cruises configured but none match session filters */}
          {isEmpty && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "56px 0", gap: 16, textAlign: "center" }}>
              <span style={{ fontSize: 48 }}>🔍</span>
              <p style={{ color: "#fff", fontSize: 16, fontWeight: 700, fontFamily: F, margin: 0 }}>
                {isAr ? "لا توجد رحلات متاحة حالياً" : "No cruises available right now"}
              </p>
              <p style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, fontFamily: F, margin: 0 }}>
                {isAr ? "يرجى المحاولة مرة أخرى لاحقاً." : "Please try again later."}
              </p>
              <button
                onClick={onClose}
                style={{
                  color: "#fff",
                  background: "rgba(37,99,235,0.85)",
                  border: "none",
                  borderRadius: 10,
                  padding: "10px 28px",
                  cursor: "pointer",
                  fontFamily: F,
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {isAr ? "حسناً" : "OK"}
              </button>
            </div>
          )}

          {/* Sections */}
          {!loading && !error && !isEmpty && !isRecoEmpty && !isMappingEmpty &&
            sections.map(({ key, title, cruises, showRating }) => (
              <Section key={key} title={title} cruises={cruises} isAr={isAr} onBook={handleBook} onView={setViewCruise} showRating={showRating} />
            ))}
        </div>
      </div>

      {/* Read-only cruise details popup */}
      <CruiseViewDialog cruise={viewCruise} isAr={isAr} onClose={() => setViewCruise(null)} />
    </div>
  );
}
