// ─── ItenararyResult.jsx — SeShat AI planning / recommendation dialogs ─────────
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { arDest, arLookup, arCruiseName, AR_STYLE } from "../../utils/arMaps";
import { useArText, useArList } from "../../utils/liveTranslate";
import { formatDay } from "../../utils/sailingDates";

import { seshatPopupStyle } from "./seshatTheme";

// Recommendation dialog icons
import crdClose          from "../../assets/crd-close.png";
import crdArrow          from "../../assets/crd-arrow.png";
import crdDestination    from "../../assets/crd-destination.png";
import crdName           from "../../assets/crd-cruise-name.png";
import crdTravelDate     from "../../assets/crd-travel-date.png";
import crdDuration       from "../../assets/crd-duration.png";
import crdPrice          from "../../assets/crd-estd-price.png";
import crdFamilyFriendly from "../../assets/crd-family-friendly.png";
import crdEntertainment  from "../../assets/crd-entertainment.png";
import crdTempleTour     from "../../assets/crd-temple-tour.png";
import crdLuxuryDining   from "../../assets/crd-luxury-dining.png";
import crdRelax          from "../../assets/crd-relax.png";
import crdRecommend      from "../../assets/crd-recomend.png";

import PopularCruisesPopup from "./Popularcruisespopup";


// Onboard-highlight icon by what the highlight is about; the design's five
// icons in order when nothing matches.
const HIGHLIGHT_ICONS = [crdFamilyFriendly, crdEntertainment, crdTempleTour, crdLuxuryDining, crdRelax];
const HIGHLIGHT_RULES = [
  [/famil|kid|child/i,                                   crdFamilyFriendly],
  [/entertain|music|show|night|party/i,                  crdEntertainment],
  [/temple|tour|guided|cultur|museum|histor|excursion/i, crdTempleTour],
  [/dining|dinner|food|cuisine|meal|restaurant/i,        crdLuxuryDining],
  [/pool|relax|spa|wellness|deck|sunset/i,               crdRelax],
];
const highlightIcon = (text, index) =>
  HIGHLIGHT_RULES.find(([pattern]) => pattern.test(text || ""))?.[1] || HIGHLIGHT_ICONS[index % HIGHLIGHT_ICONS.length];

// ─── Inline SVG icons (no missing assets) ─────────────────────────────────────
const Ico = {
  Close:    () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  Arrow:    () => <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><polyline points="9 18 15 12 9 6"/></svg>,
  Tick:     () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>,
  Map:      () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>,
  Ship:     () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M3 17l.9 3H20.1l.9-3"/><path d="M3 13l9-9 9 9"/><path d="M12 4v9"/></svg>,
  Cal:      () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  Clock:    () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  Dollar:   () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v12M9 9.5h4.5a1.5 1.5 0 010 3H10.5a1.5 1.5 0 000 3H15"/></svg>,
  Star:     () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  People:   () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>,
  Music:    () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>,
  Building: () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  Dining:   () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 002-2V2M7 2v20M21 15V2H17v13"/><path d="M17 15a2 2 0 002 2h2v5h-6v-5a2 2 0 012-2z"/></svg>,
  Relax:    () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M2 12h20M2 16c2-2 4-3 6-3s4 1 6 3 4 3 6 3"/></svg>,
  Sparkle:  () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M12 2l2 7h7l-5.5 4 2 7L12 16l-5.5 4 2-7L3 9h7z"/></svg>,
  Search:   () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  Wallet:   () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>,
  Spin:     () => (
    <>
      <div style={{ width:14, height:14, border:"2px solid rgba(255,255,255,0.3)", borderTopColor:"white", borderRadius:"50%", animation:"itin-spin 0.8s linear infinite", flexShrink:0 }}/>
      <style>{`@keyframes itin-spin{to{transform:rotate(360deg)}}`}</style>
    </>
  ),
};

// ─── Shared overlay ───────────────────────────────────────────────────────────
function DialogOverlay({ children }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      {children}
    </div>
  );
}

// ─── Card shell ───────────────────────────────────────────────────────────────
function Card({ wide = false, children }) {
  return (
    <div
      className={`relative z-10 rounded-2xl px-6 py-5 ${wide ? "w-[95%] max-w-2xl" : "w-[95%] max-w-xl"} max-h-[92vh] overflow-y-auto shadow-2xl text-left text-white`}
      style={seshatPopupStyle}>
      {children}
    </div>
  );
}

// ─── Recommendation detail row: icon · label · value ─────────────────────────
function Row({ icon, label, value }) {
  return (
    <div className="flex gap-2 items-start">
      <img src={icon} loading="lazy" alt="" className="w-3 h-3 mt-[3px] shrink-0" />
      <span className="w-[150px] shrink-0">{label}</span>
      <span className="break-words min-w-0">{value || "—"}</span>
    </div>
  );
}

// ─── Close button ─────────────────────────────────────────────────────────────
function CloseBtn({ onClick }) {
  return (
    <button onClick={onClick}
      className="w-6 h-6 flex items-center justify-center rounded-full bg-white/25 hover:bg-white/40 transition shrink-0">
      <Ico.Close/>
    </button>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// PROCESSING DIALOG
// Props: open, phase("validating"|"planning"), startingPoint, destination,
//        cruiseName, travelDate, duration, budget, tripStyle
// ═════════════════════════════════════════════════════════════════════════════
export function ProcessingDialog({
  open, phase, startingPoint = "", destination, cruiseName, travelDate, duration, budget, tripStyle,
  destination_ar = "", cruiseName_ar = "", duration_ar = "", budget_ar = "", tripStyle_ar = "",
}) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  if (!open) return null;

  const isPlanning = phase === "planning";

  const dispStart   = isAr ? (arDest(startingPoint) || startingPoint) : startingPoint;
  const dispDest    = isAr ? (destination_ar || arDest(destination) || destination) : destination;
  const dispCruise  = isAr ? (cruiseName_ar  || arCruiseName(cruiseName) || cruiseName || "أي رحلة") : (cruiseName || "Any");
  const dispDur     = isAr ? (duration_ar    || duration) : duration;
  const dispBudget  = isAr ? (budget_ar      || budget)   : budget;
  const dispStyle   = isAr ? (tripStyle_ar   || tripStyle) : tripStyle;

  const prefs = [
    ...(startingPoint ? [{ Icon: Ico.Map, label: isAr ? "نقطة الانطلاق:" : "Starting Point:", val: dispStart }] : []),
    { Icon: Ico.Map,    label: isAr ? "الوجهة:" : "Destination:", val: dispDest },
    { Icon: Ico.Ship,   label: isAr ? "اسم الرحلة:" : "Cruise Name:", val: dispCruise },
    { Icon: Ico.Cal,    label: isAr ? "شهر السفر:" : "Travel Month:", val: travelDate },
    { Icon: Ico.Clock,  label: isAr ? "المدة:" : "Duration:", val: dispDur },
    { Icon: Ico.Dollar, label: isAr ? "الميزانية:" : "Budget:", val: dispBudget },
    { Icon: Ico.Star,   label: isAr ? "أسلوب السفر:" : "Travel Style:", val: dispStyle },
  ];

  const inventoryChecks = [
    isAr ? "السفن السياحية المتاحة للوجهات المحددة" : "Available cruises for selected destinations",
    isAr ? "الرحلات التي تتطابق مع التواريخ المختارة" : "Sailings matching chosen dates",
    isAr ? "السفينة السياحية التي تتطابق مع أسلوب السفر" : "Cruise ship matching travel style",
    isAr ? "بيانات الشعبية التاريخية" : "Historical popularity data",
  ];

  return (
    <DialogOverlay>
      <Card>
        <h3 className="text-[16px] font-semibold mb-4">
          {isPlanning
            ? (isAr ? "إنشاء خطة رحلتك الشخصية" : "Creating your personalized cruise plan")
            : (isAr ? "التحقق من حجزك" : "Validating your booking")}
        </h3>

        {isPlanning ? (
          <>
            <p className="text-[13px] font-semibold mb-3 opacity-90">
              {isAr ? "تحليل تفضيلاتك:" : "Analyzing your preferences:"}
            </p>
            <div className="space-y-2.5 text-[12px] mb-4">
              {prefs.map(({ Icon, label, val }) => (
                <div key={label} className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0"><Icon/></span>
                  <span className="opacity-80 w-28 shrink-0">{label}</span>
                  <span className="font-semibold min-w-0 break-words">{val || "—"}</span>
                </div>
              ))}
            </div>
            <p className="text-[13px] font-semibold mb-2 opacity-90">
              {isAr ? "فحص مخزون الرحلات:" : "Checking Cruise Inventory:"}
            </p>
            <div className="space-y-2 text-[12px]">
              {inventoryChecks.map(item => (
                <div key={item} className="flex items-center gap-2">
                  <Ico.Tick/><span className="opacity-85">{item}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[12px] mt-3 font-medium">
              <Ico.Spin/>
              <span>{isAr ? "تحسين أفضل تطابق لك" : "Optimizing best match for you"}</span>
            </div>
          </>
        ) : (
          <div className="space-y-3 text-[12px] mt-2">
            <p className="text-[13px] font-semibold opacity-90">{isAr ? "جارٍ التحقق:" : "Checking:"}</p>
            <div className="flex items-center gap-2"><Ico.Tick/><span>{isAr ? "توفر الرحلة البحرية" : "Cruise Availability"}</span></div>
            <div className="flex items-center gap-2"><Ico.Tick/><span>{isAr ? "صحة تاريخ السفر" : "Travel Date Validity"}</span></div>
            <div className="flex items-center gap-2"><Ico.Spin/><span className="font-medium">{isAr ? "يرجى الانتظار" : "Please Wait"}</span></div>
          </div>
        )}
      </Card>
    </DialogOverlay>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// CRUISE RESULT DIALOG
// Props: open, isAltRec, onProceed, onAlternate, onEdit, onClose,
//        startingPoint, destination, cruiseName, travelDate, duration,
//        estimatedPrice, ports[], highlights[], whyRecommend
// ═════════════════════════════════════════════════════════════════════════════
export function CruiseResultDialog({
  open, isAltRec = false,
  onProceed, onAlternate, onEdit, onClose,
  startingPoint = "", destination = "", cruiseName = "", travelDate = "", duration = "",
  estimatedPrice = "", ports = [], highlights = [], whyRecommend = "",
  destination_ar = "", cruiseName_ar = "", duration_ar = "",
  highlights_ar = [], whyRecommend_ar = "",
  // The cruise's own start / return sailing (YYYY-MM-DD) — shown in place of
  // the travel date asked for in the planner
  sailingStart = "", sailingEnd = "",
  // That sailing's last booking day (YYYY-MM-DD)
  bookingClosesOn = "",
}) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  // ── Dynamic translation (API) for any English text not covered by static maps ─
  // Hooks must be called unconditionally (before early return)
  const _rawDest  = destination_ar || arDest(destination) || destination;
  const _rawName  = cruiseName_ar  || arCruiseName(cruiseName) || cruiseName;
  const _rawWhy   = isAr ? (whyRecommend_ar || whyRecommend) : whyRecommend;

  // For dest/name: only hit API when static map returned the original English back
  const destNeedsApi  = isAr && _rawDest  === destination  && !!destination;
  const nameNeedsApi  = isAr && _rawName  === cruiseName   && !!cruiseName;

  const apiDest  = useArText(destNeedsApi ? destination : "", isAr);
  const apiName  = useArText(nameNeedsApi ? cruiseName  : "", isAr);
  const apiWhy   = useArText(_rawWhy, isAr);
  // Starting point (AI-provided port name): static map first, then API
  const _rawStart     = arDest(startingPoint) || startingPoint;
  const startNeedsApi = isAr && _rawStart === startingPoint && !!startingPoint;
  const apiStart = useArText(startNeedsApi ? startingPoint : "", isAr);

  // ── Port translation: static map first, then API for unknowns ──────────────
  const arPorts = useArList(ports, isAr, arDest);

  if (!open) return null;

  const dispStart  = isAr ? ((startNeedsApi && apiStart) || _rawStart) : startingPoint;
  const dispDest   = isAr ? (destination_ar || arDest(destination) || apiDest || destination) : destination;
  const dispCruise = isAr ? (cruiseName_ar  || arCruiseName(cruiseName) || apiName || cruiseName) : cruiseName;
  const dispDur    = isAr ? (duration_ar    || duration) : duration;
  const dispWhy    = apiWhy || _rawWhy;
  const dispHighlights = highlights.map((h, i) =>
    isAr ? (highlights_ar[i] || arLookup(AR_STYLE, h) || h) : h
  );
  const dispPorts = isAr ? arPorts : ports;

  // Starting Point is the one set on the cruise listing (passed in by the caller)
  const details = [
    ...(startingPoint ? [{ icon: crdDestination, label: t("rec_starting_point"), val: dispStart }] : []),
    { icon: crdDestination, label: t("rec_destination"), val: dispDest },
    { icon: crdName,        label: t("rec_cruise_name"), val: dispCruise },
    ...(sailingStart
      ? [
          { icon: crdTravelDate, label: t("rec_start_sailing"),  val: formatDay(sailingStart, isAr, { day: "numeric", month: "long", year: "numeric" }) },
          { icon: crdTravelDate, label: t("rec_return_sailing"), val: formatDay(sailingEnd, isAr, { day: "numeric", month: "long", year: "numeric" }) || "—" },
          ...(bookingClosesOn
            ? [{ icon: crdTravelDate, label: t("rec_booking_closes"), val: formatDay(bookingClosesOn, isAr, { day: "numeric", month: "long", year: "numeric" }) }]
            : []),
        ]
      : [{ icon: crdTravelDate, label: t("rec_travel_date"), val: travelDate }]),
    { icon: crdDuration,    label: t("rec_duration"),    val: dispDur },
    { icon: crdPrice,       label: t("rec_est_price"),   val: estimatedPrice },
  ];

  return (
    <DialogOverlay>
      <div
        className="relative z-10 rounded-2xl px-6 py-5 w-[95%] max-w-xl max-h-[90vh] overflow-y-auto shadow-xl text-start text-white"
        style={seshatPopupStyle}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-[18px] font-semibold">
            {isAltRec ? (isAr ? "توصيتك البديلة" : "Your Alternate Recommendation") : t("rec_title")}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 shrink-0 cursor-pointer">
            <img src={crdClose} loading="lazy" alt="" className="w-3 h-3" />
          </button>
        </div>

        {/* Details */}
        <div className="text-[12px] space-y-1 mb-3">
          {details.map(({ icon, label, val }) => (
            <Row key={label} icon={icon} label={label} value={val}/>
          ))}
        </div>

        {/* Routes covered */}
        {dispPorts.length > 0 && (
          <>
            <div className="border-t border-white/70" />
            <div>
              <p className="text-[14px] font-medium mt-3 mb-3">{t("ports_covered")}</p>
              <div className="text-[12px] space-y-1.5">
                {dispPorts.map((port, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <img src={crdArrow} loading="lazy" alt="" className="w-3 h-3 shrink-0 rtl:-scale-x-100" />
                    <p>{port}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Onboard Highlights */}
        {dispHighlights.length > 0 && (
          <>
            <div className="border-t border-white/70 my-2" />
            <div>
              <p className="text-[14px] font-medium mt-3 mb-3">{t("onboard_highlights")}</p>
              <div className="text-[12px] space-y-1.5">
                {dispHighlights.map((h, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <img src={highlightIcon(highlights[i], i)} loading="lazy" alt="" className="w-3 h-3 shrink-0" />
                    <p>{h}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Why we recommend */}
        {whyRecommend && (
          <>
            <div className="border-t border-white/70 my-2" />
            <div>
              <div className="flex items-center gap-2">
                <img src={crdRecommend} loading="lazy" alt="" className="w-3 h-3 shrink-0" />
                <p className="text-[14px] font-medium mt-3 mb-3">{t("why_recommend")}</p>
              </div>
              <p className="text-[13px] italic">"{dispWhy}"</p>
            </div>
          </>
        )}

        {/* Buttons */}
        <div className="flex gap-3 mt-10">
          <button onClick={onProceed}
            className="flex-1 py-2 rounded-md text-sm font-medium text-white cursor-pointer transition hover:opacity-90"
            style={{ background: "linear-gradient(to right, #2563EB, #1D4ED8)" }}>
            {t("proceed_btn")}
          </button>
          <button onClick={onEdit}
            className="flex-1 py-2 rounded-md text-sm font-medium text-white cursor-pointer"
            style={{ backgroundColor: "#FFFFFF59" }}>
            {t("edit_btn")}
          </button>
          <button onClick={onAlternate}
            className="flex-1 py-2 rounded-md text-sm font-medium text-white cursor-pointer"
            style={{ backgroundColor: "#141414" }}>
            {t("alternate_cruise_btn")}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// ALTERNATE CRUISE DIALOG — same structure as CruiseResultDialog
// ═════════════════════════════════════════════════════════════════════════════
export function AlternateCruiseDialog({
  open, onProceed, onAlternate, onEdit, onClose,
  destination = "", cruiseName = "", travelDate = "", duration = "",
  estimatedPrice = "", ports = [], highlights = [], whyRecommend = "",
  sailingStart = "", sailingEnd = "", bookingClosesOn = "",
}) {
  if (!open) return null;

  // Re-use CruiseResultDialog with isAltRec=true
  return (
    <CruiseResultDialog
      open={open} isAltRec={true}
      onProceed={onProceed} onAlternate={onAlternate} onEdit={onEdit} onClose={onClose}
      destination={destination} cruiseName={cruiseName} travelDate={travelDate}
      duration={duration} estimatedPrice={estimatedPrice}
      ports={ports} highlights={highlights} whyRecommend={whyRecommend}
      sailingStart={sailingStart} sailingEnd={sailingEnd} bookingClosesOn={bookingClosesOn}
    />
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// NO MATCHES DIALOG
// Props: open, onClose, onEdit, destinationId, durationId, budgetCategoryId, travelStyleId
// ═════════════════════════════════════════════════════════════════════════════
export function NoMatches({ open, onClose, onEdit, onBook, destinationId, durationId, budgetCategoryId, travelStyleId }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [showPopular,       setShowPopular]       = useState(false);
  const [selectedCruise,    setSelectedCruise]    = useState(null); // cruise picked from popular list

  if (!open) return null;

  // When user clicks "Book Now" on a popular cruise card → show personal recommendation dialog
  const handleBookFromPopular = (cruise) => {
    setShowPopular(false);
    setSelectedCruise(cruise);
  };

  const nights    = selectedCruise?.nights;
  const durText   = nights ? (isAr ? `${nights} ليالٍ` : `${nights} Nights`) : "";
  const price     = selectedCruise?.price || selectedCruise?.budget_label || "";
  // The child-fare offer leads Onboard Highlights when the cruise has one
  const highlights = [
    ...(selectedCruise?.child_fare_note ? [selectedCruise.child_fare_note] : []),
    ...(selectedCruise?.tag && selectedCruise.tag !== "Cruise" ? [selectedCruise.tag] : []),
  ];
  const highlightsAr = [
    ...(selectedCruise?.child_fare_note ? [selectedCruise.child_fare_note_ar || ""] : []),
    ...(selectedCruise?.tag && selectedCruise.tag !== "Cruise" ? [selectedCruise.tag_ar || ""] : []),
  ];

  // Parse cruise_port column (JSON array or comma-separated string)
  const ports = (() => {
    const raw = selectedCruise?.port;
    if (!raw) return [];
    const s = String(raw).trim();
    if (s.startsWith("[")) {
      try { const arr = JSON.parse(s); if (Array.isArray(arr)) return arr.map(p => String(p).trim()).filter(Boolean); }
      catch (e) {}
    }
    return s.split(",").map(p => p.trim()).filter(Boolean);
  })();

  return (
    <>
      <DialogOverlay>
        <div
          className="relative z-10 rounded-2xl w-[90%] max-w-lg px-6 py-6 shadow-2xl text-white"
          style={seshatPopupStyle}>

          {/* Header */}
          <div className="flex items-start justify-between mb-3">
            <div className="flex items-center gap-2">
              <Ico.Search/>
              <div>
                <h2 className="text-[16px] font-bold">{t("no_cruise_title")}</h2>
                <p className="text-[11px] opacity-70 mt-0.5">{t("no_cruise_criteria")}</p>
              </div>
            </div>
            <CloseBtn onClick={onClose}/>
          </div>

          <p className="text-[13px] mb-4 opacity-85">⚠️ {t("no_matches_msg")}</p>

          {/* Suggestions */}
          <div className="bg-white/15 rounded-xl p-4 space-y-2.5 mb-5">
            <p className="text-[13px] font-semibold">{t("suggestions_label")}</p>
            {[
              { Icon: Ico.Wallet,  text: `→ ${t("sug_budget")}` },
              { Icon: Ico.Clock,   text: `→ ${t("sug_duration")}` },
              { Icon: Ico.Cal,     text: `→ ${t("sug_dates")}` },
            ].map(({ Icon, text }) => (
              <div key={text} className="flex items-center gap-2 text-[12px]">
                <Icon/><span>{text}</span>
              </div>
            ))}
          </div>

          {/* Buttons */}
          <div className="flex gap-3">
            <button onClick={onEdit}
              className="flex-1 py-2.5 rounded-lg text-[13px] font-semibold border border-white/40 cursor-pointer hover:bg-white/10 transition"
              style={{ background: "rgba(255,255,255,0.15)" }}>
              {t("edit_btn")}
            </button>
            <button onClick={() => setShowPopular(true)}
              className="flex-1 py-2.5 rounded-lg text-[13px] font-semibold cursor-pointer hover:opacity-90 transition"
              style={{ background: "linear-gradient(to right,#2563EB,#1D4ED8)" }}>
              {t("popular_cruises_btn")}
            </button>
          </div>
        </div>
      </DialogOverlay>

      {/* Popular Cruises popup */}
      {showPopular && (
        <PopularCruisesPopup
          onClose={() => setShowPopular(false)}
          onBookCruise={handleBookFromPopular}
          destinationId={destinationId}
          durationId={durationId}
          budgetCategoryId={budgetCategoryId}
          travelStyleId={travelStyleId}
        />
      )}

      {/* Personal recommendation dialog — opens when user picks a cruise from popular list */}
      {selectedCruise && (
        <CruiseResultDialog
          open={true}
          isAltRec={false}
          onClose={() => setSelectedCruise(null)}
          onProceed={() => {
            setSelectedCruise(null);
            if (onBook) onBook(selectedCruise);
            else onClose();
          }}
          onAlternate={() => {
            setSelectedCruise(null);
            setShowPopular(true); // go back to popular list to pick another
          }}
          onEdit={() => {
            setSelectedCruise(null);
            onEdit();
          }}
          cruiseName={selectedCruise.name || ""}
          startingPoint={selectedCruise.starting_point || ""}
          destination={selectedCruise.destination || ""}
          cruiseName_ar={selectedCruise.name_ar || ""}
          destination_ar={selectedCruise.destination_ar || ""}
          travelDate={isAr ? "مواعيدي مرنة" : "Flexible Dates"}
          sailingStart={selectedCruise.sailing_start_date || ""}
          sailingEnd={selectedCruise.sailing_end_date || ""}
          bookingClosesOn={selectedCruise.booking_closes_on || ""}
          duration={durText}
          estimatedPrice={price}
          ports={ports}
          highlights={highlights}
          highlights_ar={highlightsAr}
          whyRecommend={
            isAr
              ? `رحلة إلى ${selectedCruise.destination_ar || arDest(selectedCruise.destination || "") || selectedCruise.destination || ""} تتوافق مع تفضيلاتك`
              : `Cruise to ${selectedCruise.destination || ""} matching your preferences`
          }
        />
      )}
    </>
  );
}
