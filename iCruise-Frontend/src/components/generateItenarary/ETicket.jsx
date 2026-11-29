import React, { useRef, useState, useEffect } from "react";
import { X, Download, Printer, Share2, MapPin, QrCode, Ship, User, Calendar, Ticket } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useEticketPdf } from "./ETicketPdf";
import { PASSENGER_TABLE_COLS } from "./eticketCanvas";
import { setBookingActive } from "../MaintenanceGate";
import { arDest, arCruiseName, arPassengerName } from "../../utils/arMaps";
import { useArText, useArList } from "../../utils/liveTranslate";


/* ── QR placeholder (shown while backend QR loads) ── */
function QRPlaceholder() {
  return (
    <svg viewBox="0 0 37 37" width="120" height="120" style={{ display:"block" }} xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="10" height="10" rx="1.5" fill="#000"/>
      <rect x="2.5" y="2.5" width="7" height="7" rx="1" fill="#fff"/>
      <rect x="4" y="4" width="4" height="4" rx="0.5" fill="#000"/>
      <rect x="26" y="1" width="10" height="10" rx="1.5" fill="#000"/>
      <rect x="27.5" y="2.5" width="7" height="7" rx="1" fill="#fff"/>
      <rect x="29" y="4" width="4" height="4" rx="0.5" fill="#000"/>
      <rect x="1" y="26" width="10" height="10" rx="1.5" fill="#000"/>
      <rect x="2.5" y="27.5" width="7" height="7" rx="1" fill="#fff"/>
      <rect x="4" y="29" width="4" height="4" rx="0.5" fill="#000"/>
      {[
        [14,1],[16,1],[18,1],[20,1],[14,3],[18,3],[22,3],[14,5],[16,5],[20,5],[22,5],
        [14,7],[18,7],[20,7],[14,9],[16,9],[18,9],[22,9],
        [1,14],[3,14],[5,14],[7,14],[9,14],[13,14],[15,14],[17,14],[19,14],[21,14],[23,14],
        [26,14],[28,14],[30,14],[32,14],[34,14],[36,14],
        [1,16],[5,16],[9,16],[13,16],[17,16],[21,16],[25,16],[29,16],[33,16],
        [1,18],[3,18],[7,18],[11,18],[15,18],[19,18],[23,18],[27,18],[31,18],[35,18],
        [1,20],[5,20],[9,20],[13,20],[17,20],[21,20],[25,20],[29,20],[33,20],
        [1,22],[3,22],[7,22],[11,22],[15,22],[19,22],[23,22],[27,22],[31,22],[35,22],
        [14,26],[18,26],[22,26],[14,28],[16,28],[20,28],[24,28],
        [14,30],[18,30],[22,30],[14,32],[16,32],[20,32],[24,32],[14,34],[18,34],[22,34],
      ].map(([x,y],i) => <rect key={i} x={x} y={y} width="1.8" height="1.8" rx="0.3" fill="#000"/>)}
    </svg>
  );
}

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const AR_CABIN_TYPE = { Standard: "قياسي", Deluxe: "ديلوكس", Suite: "جناح" };
// Reverse of the above — cabin_type is free-text on the backend, so a booking
// can end up with the Arabic name stored directly (e.g. typed on an Arabic
// session before this field had translation). Without this, English mode
// would show that raw Arabic value unchanged instead of translating it back.
const EN_CABIN_TYPE = { "قياسي": "Standard", "ديلوكس": "Deluxe", "جناح": "Suite" };

export const formatDuration = (raw, isAr = false) => {
  if (raw === null || raw === undefined) return "—";
  let str = String(raw).trim();
  if (!str) return "—";

  str = str.replace(/^duration:\s*/i, "").trim();

  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    if (isAr) return num === 1 ? "يوم واحد" : `${num} أيام`;
    return num === 1 ? "1 Day" : `${num} Days`;
  }

  const dayMatch = str.match(/^(\d+)\s*days?$/i);
  if (dayMatch) {
    const num = parseInt(dayMatch[1], 10);
    if (isAr) return num === 1 ? "يوم واحد" : `${num} أيام`;
    return num === 1 ? "1 Day" : `${num} Days`;
  }

  const nightMatch = str.match(/^(\d+)\s*nights?$/i);
  if (nightMatch) {
    const num = parseInt(nightMatch[1], 10);
    if (isAr) return num === 1 ? "ليلة واحدة" : `${num} ليالي`;
    return num === 1 ? "1 Night" : `${num} Nights`;
  }

  const ndMatch = str.match(/^(\d+)\s*nights?\s*[/,-]\s*(\d+)\s*days?$/i);
  if (ndMatch) {
    const n = parseInt(ndMatch[1], 10);
    const d = parseInt(ndMatch[2], 10);
    if (isAr) {
      const nStr = n === 1 ? "ليلة واحدة" : `${n} ليالي`;
      const dStr = d === 1 ? "يوم واحد" : `${d} أيام`;
      return `${nStr} / ${dStr}`;
    }
    const nStr = n === 1 ? "1 Night" : `${n} Nights`;
    const dStr = d === 1 ? "1 Day" : `${d} Days`;
    return `${nStr} / ${dStr}`;
  }

  return str;
};

export default function ETicket({
  onClose,
  onResolved,
  bookingRef       = "BK-2026-000123",
  ticketId,
  qrCodeUrl:  qrCodeUrlInitial = null,
  cruiseName       = "Nile Explorer Premium",
  shipName         = "",
  nights,
  duration,
  cruiseDuration,
  travelerName     = "John Doe",
  travelerAge      = "30",
  travelerPassport = "A1234567",
  travelDates      = "July 18 - July 23",
  cabinType        = "Deluxe Cabin",
  destination      = "",
  ports            = [],
  departurePort    = "",
  returnPort       = "",
}) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  // ticketContentRef captures ONLY the ticket body (no close/action buttons) for PDF/print
  const ticketContentRef = useRef(null);

  // Backend-resolved ticket id and QR code
  const [resolvedTicketId, setResolvedTicketId] = useState(ticketId || null);
  const [qrCodeUrl, setQrCodeUrl] = useState(qrCodeUrlInitial);

  // Cruise duration resolved from backend (overrides empty/missing props)
  const [resolvedDuration, setResolvedDuration] = useState(duration || cruiseDuration || null);

  // Passenger data resolved from backend (overrides empty/missing props)
  const [resolvedName,     setResolvedName]     = useState(travelerName     || "");
  const [resolvedAge,      setResolvedAge]       = useState(travelerAge      || "");
  const [resolvedPassport, setResolvedPassport] = useState(travelerPassport || "");
  const [resolvedShip,     setResolvedShip]     = useState(shipName         || "");

  // Every passenger on a multi-traveler booking — GET /bookings/{ref} already
  // returns the full list (falling back to the single legacy traveler itself),
  // so the ticket doesn't need a separate endpoint. Empty until that fetch
  // resolves; the render below falls back to the single resolvedName/Age/
  // Passport trio (still true for the demo/preview props and the brief window
  // before the fetch lands).
  const [resolvedPassengers, setResolvedPassengers] = useState([]);
  // Real cabin codes of the booking (cruises with a seat map), in passenger
  // order — empty for cruises without seat inventory.
  const [resolvedCabinCodes, setResolvedCabinCodes] = useState([]);

  // Cruise route — resolved from the booking's cruise (cruise.cruisePort)
  const [resolvedDestination,    setResolvedDestination]    = useState(destination    || "");
  const [resolvedPorts,          setResolvedPorts]          = useState(ports          || []);
  const [resolvedDeparturePort,  setResolvedDeparturePort]  = useState(departurePort  || "");
  const [resolvedReturnPort,     setResolvedReturnPort]     = useState(returnPort     || "");

  // Arabic counterparts (populated from the booking-detail fetch below, which
  // exposes the linked cruise's translated fields — same order as resolvedPorts).
  const [resolvedCruiseNameAr,   setResolvedCruiseNameAr]   = useState("");
  const [resolvedDestinationAr,  setResolvedDestinationAr]  = useState("");
  const [resolvedPortsAr,        setResolvedPortsAr]        = useState([]);
  const [resolvedShipNameAr,     setResolvedShipNameAr]     = useState("");
  const [resolvedNameAr,         setResolvedNameAr]         = useState("");

  // True only when the text actually contains Arabic script — a stored "_ar"
  // field can be the raw English left over from a failed/unknown translation
  // (e.g. a free-text port name like "kodumudi" with no dictionary meaning),
  // and that must never be trusted just because it's non-empty.
  const hasArabicText = (value) => /[؀-ۿ]/.test(String(value || ""));

  // Live-translation fallback for whichever fields the booking-detail fetch
  // didn't supply a genuinely-Arabic "_ar" value for (free-text names/ports
  // typed by an admin with no valid Arabic counterpart saved yet).
  const needsCruiseNameApi  = isAr && !hasArabicText(resolvedCruiseNameAr)  && arCruiseName(cruiseName) === cruiseName && !!cruiseName;
  const needsDestinationApi = isAr && !hasArabicText(resolvedDestinationAr) && arDest(resolvedDestination) === resolvedDestination && !!resolvedDestination;
  const apiCruiseName   = useArText(needsCruiseNameApi  ? cruiseName          : "", isAr);
  const apiDestination  = useArText(needsDestinationApi ? resolvedDestination : "", isAr);
  const arPortsFallback = useArList(resolvedPorts, isAr, arDest);

  const getPassengerDisplayName = (p, index) => {
    if (!isAr) return p?.name || resolvedName || travelerName || "—";
    if (hasArabicText(p?.name_ar)) return p.name_ar;
    if ((index === 0 || p?.is_primary) && hasArabicText(resolvedNameAr)) return resolvedNameAr;
    if (hasArabicText(p?.name)) return p.name;
    return arPassengerName(p?.name || resolvedName || travelerName) || "—";
  };

  const dName         = isAr ? ((hasArabicText(resolvedNameAr) && resolvedNameAr) || arPassengerName(resolvedName || travelerName)) : (resolvedName || travelerName);
  const dCruiseName   = isAr ? ((hasArabicText(resolvedCruiseNameAr) && resolvedCruiseNameAr) || arCruiseName(cruiseName) || apiCruiseName || cruiseName) : cruiseName;
  const dDestination  = isAr ? ((hasArabicText(resolvedDestinationAr) && resolvedDestinationAr) || arDest(resolvedDestination) || apiDestination || resolvedDestination) : resolvedDestination;
  const dShip         = isAr && hasArabicText(resolvedShipNameAr) ? resolvedShipNameAr : resolvedShip;
  // Per-port validation — a mixed array (some ports translated, some not)
  // must fall back per entry, not all-or-nothing for the whole list.
  const dPorts        = resolvedPorts.map((p, i) => {
    if (!isAr) return p;
    if (hasArabicText(resolvedPortsAr[i])) return resolvedPortsAr[i];
    if (arPortsFallback[i] && arPortsFallback[i] !== p) return arPortsFallback[i];
    return p;
  });
  const portIndex     = (p) => resolvedPorts.indexOf(p);
  const dPort = (p) => {
    if (!p) return p;
    const i = portIndex(p);
    if (isAr && i !== -1 && hasArabicText(resolvedPortsAr[i])) return resolvedPortsAr[i];
    if (isAr && i !== -1 && arPortsFallback[i] && arPortsFallback[i] !== resolvedPorts[i]) return arPortsFallback[i];
    if (isAr && hasArabicText(p)) return p;
    return p;
  };

  const tid = resolvedTicketId || `ET-${Math.random().toString(36).slice(2,10).toUpperCase()}`;

  // Cabin type should be English in the DB, but translate for display either
  // way — a stray Arabic value must still resolve back to English when the
  // traveler is in English mode, not just pass through unchanged.
  const cabinTypeKey = (cabinType || "").replace(/\s*cabin\s*$/i, "").trim();
  const cabinTypeKeyNorm = cabinTypeKey.toLowerCase();
  const arCabinMatch = Object.keys(AR_CABIN_TYPE).find((k) => k.toLowerCase() === cabinTypeKeyNorm);
  const cabinTypeDisplay = isAr
    ? (arCabinMatch ? AR_CABIN_TYPE[arCabinMatch] : cabinType)
    : (EN_CABIN_TYPE[cabinTypeKey] || cabinType);

  // Cabin number — the booking's real cabins when the cruise has a seat map
  // (each passenger's own cabin is in the passenger table below). Otherwise it
  // isn't stored anywhere, so it's derived deterministically from the booking
  // reference + cabin type (same booking always shows the same number, instead
  // of a fresh random one on every render/download/share).
  const cabinNumber = resolvedCabinCodes.length ? (
    resolvedCabinCodes.length <= 3
      ? resolvedCabinCodes.join(", ")
      : `${resolvedCabinCodes.slice(0, 3).join(", ")} +${resolvedCabinCodes.length - 3}`
  ) : (() => {
    const type = (cabinType || "").toLowerCase();
    const prefix = type.includes("suite")   ? "SU"
                 : type.includes("deluxe")  ? "DE"
                 : type.includes("standard")? "ST"
                 : "CB";
    const seed = `${bookingRef}-${cabinType}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    const deck = "ABCD"[hash % 4];
    const number = (hash % 100) + 1; // 1–100
    return `${prefix}-${deck}-${String(number).padStart(3, "0")}`;
  })();

  // Every passenger on the ticket, falling back to the single primary traveler
  // trio when the multi-passenger list hasn't resolved yet (demo props, or a
  // fetch that hasn't landed). Seat numbers aren't stored anywhere — a cruise
  // has no real seat map — so they're derived the same deterministic way as
  // cabinNumber above: one shared row for the whole booking (stable across
  // reopens/downloads), with each passenger getting the next letter in that
  // row, same as how a travel-group booking is actually seated together.
  const rawPassengerList = resolvedPassengers.length
    ? resolvedPassengers
    : [{ name: resolvedName || travelerName, age: resolvedAge, passport: resolvedPassport, is_primary: true }];
  const passengerList = rawPassengerList.map((p, i) => ({
    ...p,
    name: getPassengerDisplayName(p, i),
  }));
  const seatRow = (() => {
    const seed = `${bookingRef}-seats`;
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    return (hash % 40) + 1; // 1–40
  })();
  // 15 distinct letters (I/O skipped, matching real seat-map convention) — one
  // for each of the up-to-15 passengers a booking can now have, so no two
  // passengers on the same booking ever land on the same seat letter.
  const SEAT_LETTERS = "ABCDEFGHJKLMNPQ";
  // The passenger's real cabin when the booking has one; the derived seat otherwise.
  const seatFor = (index) =>
    passengerList[index]?.seat || resolvedCabinCodes[index] || `${seatRow}${SEAT_LETTERS[index % SEAT_LETTERS.length]}`;

  const [departurePart, returnPart] = travelDates.split(" - ");
  const departure = departurePart || "";
  // Reformat every date through the current UI language rather than trusting
  // whatever format the caller passed in — callers vary (raw "DD-MM-YYYY"
  // from one booking flow, an already-English "Month Day, Year" string from
  // another), and without this an Arabic session can end up with an English
  // month name sitting right next to an Arabic-formatted date on one ticket.
  const formatTicketDate = (value) => {
    if (!value || /flexible/i.test(String(value))) return value;
    const ddmmyyyy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(value).trim());
    const parsed = ddmmyyyy
      ? new Date(Number(ddmmyyyy[3]), Number(ddmmyyyy[2]) - 1, Number(ddmmyyyy[1]))
      : new Date(value);
    if (isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString(isAr ? "ar-EG" : "en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };
  // The backend always stores the flexible-dates marker in English
  // ("My Dates are Flexible") — re-translate it for display so Arabic
  // sessions see it in Arabic, matching the rest of the traveler UI.
  const departureDisplay = /flexible/i.test(departure) ? t("flexible_dates_opt") : formatTicketDate(departure);
  const returnDate = (() => {
    if (returnPart) return formatTicketDate(returnPart);
    if (!departure || /flexible/i.test(departure)) return null;
    try {
      const d = new Date(departure);
      if (!isNaN(d.getTime())) {
        const r = new Date(d);
        const daysFromDur = (() => {
          const raw = resolvedDuration || duration || cruiseDuration;
          if (raw) {
            const m = String(raw).match(/(\d+)\s*days?/i) || String(raw).match(/^\d+$/);
            if (m) return parseInt(m[1] || m[0], 10);
          }
          if (nights != null && !isNaN(Number(nights))) return Number(nights) + 1;
          return null;
        })();
        if (daysFromDur != null && daysFromDur >= 1) {
          r.setDate(r.getDate() + daysFromDur - 1);
          return formatTicketDate(r.toISOString());
        }
      }
    } catch (e) {}
    return null;
  })();

  // While the e-ticket summary is open, defer the maintenance popup so it doesn't
  // interrupt the booking summary; it appears once this closes.
  useEffect(() => {
    setBookingActive(true);
    return () => setBookingActive(false);
  }, []);

  // Fetch (or generate) e-ticket from backend to get unique QR code.
  // Skip if a snapshot already resolved this (avoids blanking out the QR on reopen
  // if the session/auth fetch silently fails the second time around).
  useEffect(() => {
    if (!bookingRef || bookingRef === "BK-2026-000123") return;
    if (qrCodeUrlInitial) return;
    fetch(`${BASE}/etickets/generate/${bookingRef}`, {
      method: "POST",
      credentials: "include",
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return;
        if (data.ticket_id)   setResolvedTicketId(data.ticket_id);
        if (data.qr_code_url) setQrCodeUrl(data.qr_code_url);
        if (data.duration || data.cruise_duration) setResolvedDuration(data.duration || data.cruise_duration);
        onResolved?.({
          ticketId:  data.ticket_id   || undefined,
          qrCodeUrl: data.qr_code_url || undefined,
          pdfUrl:    data.pdf_url     || undefined,
          duration:  data.duration    || data.cruise_duration || undefined,
        });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingRef]);

  // Fetch real booking details from backend to fill passenger + route data when props are
  // empty, and — every time, regardless of what props already carry — to pick up the
  // cruise_name_ar/destination_ar/ports_ar/ship_name_ar fields, which only ever come from
  // this endpoint. A caller (e.g. PaymentFlow's post-booking snapshot) can already supply
  // age/passport/ports directly, but that's never true for the _ar siblings, so this fetch
  // must not be skipped just because the non-Arabic fields are already known.
  useEffect(() => {
    if (!bookingRef || bookingRef === "BK-2026-000123") return;
    fetch(`${BASE}/bookings/${bookingRef}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return;
        if (data.duration)          setResolvedDuration(data.duration);
        else if (data.cruise_duration) setResolvedDuration(data.cruise_duration);
        if (data.traveler_name)     setResolvedName(data.traveler_name);
        if (data.traveler_name_ar)  setResolvedNameAr(data.traveler_name_ar);
        if (data.traveler_age)      setResolvedAge(data.traveler_age);
        if (data.traveler_passport) setResolvedPassport(data.traveler_passport);
        if (Array.isArray(data.passengers) && data.passengers.length) setResolvedPassengers(data.passengers);
        if (Array.isArray(data.cabin_codes)) setResolvedCabinCodes(data.cabin_codes);
        if (data.destination)       setResolvedDestination(data.destination);
        if (Array.isArray(data.ports) && data.ports.length) setResolvedPorts(data.ports);
        if (data.departure_port)    setResolvedDeparturePort(data.departure_port);
        if (data.return_port)       setResolvedReturnPort(data.return_port);
        if (data.cruise_name_ar)    setResolvedCruiseNameAr(data.cruise_name_ar);
        if (data.destination_ar)    setResolvedDestinationAr(data.destination_ar);
        if (Array.isArray(data.ports_ar) && data.ports_ar.length) setResolvedPortsAr(data.ports_ar);
        if (data.ship_name_ar)      setResolvedShipNameAr(data.ship_name_ar);
        onResolved?.({
          duration:         data.duration          || data.cruise_duration || undefined,
          travelerName:     data.traveler_name     || undefined,
          travelerAge:      data.traveler_age      || undefined,
          travelerPassport: data.traveler_passport || undefined,
          destination:      data.destination       || undefined,
          ports:            data.ports             || undefined,
          departurePort:    data.departure_port     || undefined,
          returnPort:        data.return_port        || undefined,
        });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingRef]);

  // Departure/return lines shared by the on-screen ticket and the PDF renderer,
  // so the two can never drift apart.
  const departureLine = `${departureDisplay}${(resolvedDeparturePort || resolvedPorts[0]) ? ` – ${dPort(resolvedDeparturePort || resolvedPorts[0])}` : ""}`;
  const returnLine    = `${returnDate || "—"}${(resolvedReturnPort || resolvedPorts[resolvedPorts.length - 1]) ? ` – ${dPort(resolvedReturnPort || resolvedPorts[resolvedPorts.length - 1])}` : ""}`;

  const displayDuration = (() => {
    const raw = resolvedDuration || duration || cruiseDuration;
    if (raw) return formatDuration(raw, isAr);
    if (nights != null && nights !== "") {
      const n = Number(nights);
      if (!isNaN(n)) {
        return isAr ? t("et_nights_days", { nights: n, days: n + 1 }) : `${n} Nights / ${n + 1} Days`;
      }
    }
    return "—";
  })();

  // ── PDF data ─────────────────────────────────────────────────────────────
  // The downloaded/shared PDF is DRAWN from these final display strings by
  // eticketCanvas.js — it is not a DOM screenshot. Kept in a ref refreshed on
  // every render, so Download/Share always snapshot the current data.
  const pdfData = {
    isAr,
    title: t("et_title"),
    idLines: [
      { label: t("et_booking_id"), value: bookingRef },
      { label: t("et_ticket_id"),  value: tid },
    ],
    cruise: {
      heading: t("et_cruise_details"),
      rows: [
        { label: `${t("et_cruise")}:`,   value: dCruiseName },
        { label: `${t("et_ship")}:`,     value: dShip || "—" },
        { label: `${t("et_duration")}:`, value: displayDuration },
      ],
    },
    // Table shape — rendered both on screen (below) and in the PDF, so the two
    // always show the same columns and values. One row per passenger, in
    // booking order, each with its own seat.
    passenger: {
      heading: t("et_passenger_details"),
      // First column is the serial number — it needs no header label.
      columns: ["", t("et_name"), t("et_age"), t("et_passport"), t("et_seat")],
      rows: passengerList.map((p, i) => [String(i + 1), p.name || "—", p.age || "—", p.passport || "—", seatFor(i)]),
    },
    dates: {
      heading: t("et_travel_dates_ports"),
      rows: [
        { label: `${t("et_departure")}:`, value: departureLine },
        { label: `${t("et_return")}:`,    value: returnLine },
      ],
      portsLabel: `${t("et_ports_covered")}:`,
      ports: dPorts,
    },
    cabin: {
      heading: t("et_cabin_details"),
      rows: [
        { label: `${t("et_cabin_type")}:`, value: cabinTypeDisplay },
        { label: `${t("et_cabin_no")}:`,   value: cabinNumber },
        ...(resolvedDestination ? [{ label: `${t("et_destination")}:`, value: dDestination }] : []),
      ],
    },
    qr: {
      heading: t("et_qr_code"),
      imageUrl: qrCodeUrl ? `${BASE.replace(/\/api\/?$/, '')}${qrCodeUrl}` : null,
      caption: t("et_scan_at_boarding"),
      ref: bookingRef,
    },
  };
  const pdfDataRef = useRef(null);
  pdfDataRef.current = pdfData;

  const {
    downloading, sharing, shareReady,
    handleDownload, handleShare, handlePrint,
  } = useEticketPdf({ ticketContentRef, bookingRef, pdfDataRef });

  // Section headings ("🚢 Cruise Details" etc.): icon pinned by absolute
  // geometry inside a relative heading — deterministic in every renderer,
  // including the Print window. (The PDF no longer renders this DOM at all.)
  const HEADING_LINE = 16; // px — the line box the wording sits in
  const HEADING_ICON = 13; // px — icon size
  const sectionHeadingStyle = {
    color: "white", fontSize: "12px", fontWeight: "700",
    margin: "0 0 6px", lineHeight: `${HEADING_LINE}px`, whiteSpace: "nowrap",
    position: "relative",
    // Room for the absolutely-placed icon: icon width + 6px gap.
    [isAr ? "paddingRight" : "paddingLeft"]: `${HEADING_ICON + 6}px`,
  };
  const headingIconStyle = {
    color: "white",
    position: "absolute",
    // Centred in the line box by arithmetic, not by an alignment property.
    top: `${(HEADING_LINE - HEADING_ICON) / 2}px`,
    [isAr ? "right" : "left"]: 0,
  };

  // Passenger table — mirrors drawPassengerTable in eticketCanvas.js.
  const passengerHeadCell = {
    color: "rgba(255,255,255,0.8)", fontSize: "10px", fontWeight: 600,
    padding: "2px 6px 6px", borderBottom: "1px solid rgba(255,255,255,0.25)",
    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
  };
  const passengerBodyCell = {
    color: "white", fontSize: "11px", padding: "5px 6px",
    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
  };
  // Round the outer corners of each zebra stripe. The first cell sits on the
  // right in RTL, so the rounded side flips with the language.
  const passengerRowEdge = (i, last) => {
    const start = isAr ? "Right" : "Left";
    const end   = isAr ? "Left" : "Right";
    if (i === 0)    return { [`borderTop${start}Radius`]: "6px", [`borderBottom${start}Radius`]: "6px" };
    if (i === last) return { [`borderTop${end}Radius`]: "6px",   [`borderBottom${end}Radius`]: "6px" };
    return {};
  };
  return (
    <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/60">
      {/* overflow:hidden here is what actually clips children to the border-radius */}
      <div style={{ position:"relative", width:"100%", maxWidth:"580px", borderRadius:"20px", overflow:"hidden", background:"#1565C0", boxShadow:"0 25px 50px rgba(0,0,0,0.6)" }}>

        {/* Close button — OUTSIDE ticketContentRef so it never appears in PDF.
            Mobile: right for English / left for Arabic. Desktop (sm+): always
            right regardless of language. */}
        <button
          onClick={onClose}
          className={`absolute top-3.5 z-10 w-[26px] h-[26px] flex items-center justify-center rounded-full sm:!left-auto sm:!right-3.5 ${isAr ? "left-3.5" : "right-3.5"}`}
          style={{ background:"rgba(255,255,255,0.25)", border:"none", cursor:"pointer" }}
          onMouseEnter={e => e.currentTarget.style.background="rgba(255,255,255,0.4)"}
          onMouseLeave={e => e.currentTarget.style.background="rgba(255,255,255,0.25)"}
        >
          <X size={14} style={{ color:"white" }}/>
        </button>

        {/* Scrollable ticket area — buttons stay fixed below, so subtract their height */}
        <div style={{ maxHeight:"calc(90vh - 68px)", overflowY:"auto", overflowX:"hidden", background:"#1565C0" }}>

        {/* ── TICKET CONTENT — only this section is captured for PDF / Print ── */}
        <div
          ref={ticketContentRef}
          dir={isAr ? "rtl" : "ltr"}
          style={{
            background: "#1565C0",
            padding: "20px",
            boxSizing: "border-box",
            fontFamily: "Poppins, Inter, system-ui, sans-serif",
            direction: isAr ? "rtl" : "ltr",
          }}
        >
          {/* Header */}
          {/* Tile pinned by absolute geometry, same reasoning as sectionHeadingStyle. */}
          <div style={{ position:"relative", marginBottom:"4px", lineHeight:"32px", whiteSpace:"nowrap", [isAr ? "paddingRight" : "paddingLeft"]:"40px" }}>
            <div style={{ position:"absolute", top:0, [isAr ? "right" : "left"]:0, width:"32px", height:"32px", borderRadius:"8px", background:"rgba(255,255,255,0.2)" }}>
              <Ticket size={20} style={{ color:"white", position:"absolute", top:"6px", left:"6px" }}/>
            </div>
            {/* Negative letter-spacing is a Latin-typography convention — Arabic is a
                connected/cursive script, so tightening kerning breaks letter shaping
                and renders as an overlapping, garbled title once rasterized to canvas. */}
            <h2 style={{ color:"white", fontSize:"22px", fontWeight:"700", margin:0, display:"inline-block", verticalAlign:"middle", lineHeight:"32px", letterSpacing: isAr ? "normal" : "-0.025em" }}>{t("et_title")}</h2>
          </div>

          {/* IDs */}
          <p style={{ color:"rgba(255,255,255,0.9)", fontSize:"13px", marginTop:"8px", fontWeight:"500", textAlign:"center", margin:"8px 0 0" }}>
            {t("et_booking_id")}: <span style={{ fontWeight:"700", color:"white" }} dir="ltr">{bookingRef}</span>
          </p>
          <p style={{ color:"rgba(255,255,255,0.9)", fontSize:"13px", marginTop:"2px", fontWeight:"500", textAlign:"center", margin:"2px 0 0" }}>
            {t("et_ticket_id")}: <span style={{ fontWeight:"700", color:"white" }} dir="ltr">{tid}</span>
          </p>

          <div style={{ borderTop:"1px solid rgba(255,255,255,0.25)", margin:"12px 0" }}/>

          {/* Row 1: Cruise | Cabin — panels stretched to the taller one */}
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"12px", marginBottom:"12px" }}>
            {/* Cruise */}
            <div style={{ display:"flex", flexDirection:"column" }}>
              <h3 style={sectionHeadingStyle}>
                <Ship size={13} style={headingIconStyle}/>{t("et_cruise_details")}
              </h3>
              <div style={{ flex:1, borderRadius:"12px", padding:"12px", textAlign:"center", background:"rgba(255,255,255,0.12)" }}>
                <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:0 }}>{t("et_cruise")}: <span style={{ color:"white", fontWeight:"600" }}>{dCruiseName}</span></p>
                <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:"4px 0 0" }}>{t("et_ship")}: <span style={{ color:"white", fontWeight:"600" }}>{dShip || "—"}</span></p>
                <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:"4px 0 0" }}>{t("et_duration")}: <span style={{ color:"white", fontWeight:"600" }}>{displayDuration}</span></p>
              </div>
            </div>
            {/* Cabin */}
            <div style={{ display:"flex", flexDirection:"column" }}>
              <h3 style={sectionHeadingStyle}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" style={headingIconStyle}><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                {t("et_cabin_details")}
              </h3>
              <div style={{ flex:1, borderRadius:"12px", padding:"12px", textAlign:"center", background:"rgba(255,255,255,0.12)" }}>
                <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:0 }}>{t("et_cabin_type")}: <span style={{ color:"white", fontWeight:"600" }}>{cabinTypeDisplay}</span></p>
                <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:"4px 0 0" }}>{t("et_cabin_no")}: <span style={{ color:"white", fontWeight:"600" }} dir="ltr">{cabinNumber}</span></p>
                {resolvedDestination && <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:"4px 0 0" }}>{t("et_destination")}: <span style={{ color:"white", fontWeight:"600" }}>{dDestination}</span></p>}
              </div>
            </div>
          </div>

          {/* Passengers — full-width table, one row per passenger */}
          <div style={{ marginBottom:"12px" }}>
            <h3 style={sectionHeadingStyle}>
              <User size={13} style={headingIconStyle}/>{pdfData.passenger.heading}
            </h3>
            <div style={{ borderRadius:"12px", padding:"8px 12px 12px", background:"rgba(255,255,255,0.12)" }}>
              <table style={{ width:"100%", borderCollapse:"separate", borderSpacing:"0 4px", tableLayout:"fixed" }}>
                <colgroup>
                  {PASSENGER_TABLE_COLS.map((frac, i) => <col key={i} style={{ width:`${frac * 100}%` }}/>)}
                </colgroup>
                <thead>
                  <tr>
                    {pdfData.passenger.columns.map((label, i) => (
                      <th key={i} style={{ ...passengerHeadCell, textAlign: i === 1 ? (isAr ? "right" : "left") : "center" }}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pdfData.passenger.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, i) => (
                        <td
                          key={i}
                          dir={i === 3 || i === 4 ? "ltr" : undefined}
                          style={{
                            ...passengerBodyCell,
                            ...passengerRowEdge(i, row.length - 1),
                            background: r % 2 === 0 ? "rgba(255,255,255,0.08)" : "transparent",
                            fontWeight: i === 1 ? 600 : 500,
                            textAlign: i === 1 ? (isAr ? "right" : "left") : "center",
                          }}
                        >
                          {i === 4
                            ? <span style={{ display:"inline-block", padding:"1px 8px", borderRadius:"999px", background:"rgba(255,255,255,0.2)", fontSize:"10px", fontWeight:700 }}>{cell}</span>
                            : cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Row 2: Travel Dates & Ports | QR Code */}
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"12px", marginBottom:"8px" }}>
            <div style={{ display:"flex", flexDirection:"column" }}>
              {/* Travel Dates */}
              <div style={{ display:"flex", flexDirection:"column", flex:1 }}>
                <h3 style={sectionHeadingStyle}>
                  <Calendar size={13} style={headingIconStyle}/>{t("et_travel_dates_ports")}
                </h3>
                <div style={{ flex:1, borderRadius:"12px", padding:"12px", textAlign:"center", background:"rgba(255,255,255,0.12)" }}>
                  <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:0 }}>
                    {t("et_departure")}: <span style={{ color:"white", fontWeight:"600" }}>
                      {departureLine}
                    </span>
                  </p>
                  <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", margin:"4px 0 0" }}>
                    {t("et_return")}: <span style={{ color:"white", fontWeight:"600" }}>
                      {returnLine}
                    </span>
                  </p>
                  {resolvedPorts.length > 0 && (
                    <>
                      <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"11px", marginTop:"8px", fontWeight:"600" }}>{t("et_ports_covered")}:</p>
                      <div style={{ marginTop:"6px", display:"grid", gridTemplateColumns:"1fr 1fr", gap:"2px 12px", textAlign: isAr ? "right" : "left" }}>
                        {dPorts.map((p, i) => (
                          <span key={resolvedPorts[i] || p} style={{ display:"block", position:"relative", color:"rgba(255,255,255,0.9)", fontSize:"10px", lineHeight:"14px", [isAr ? "paddingRight" : "paddingLeft"]:"13px" }}>
                            <MapPin size={9} style={{ color:"rgba(255,255,255,0.7)", position:"absolute", top:"2.5px", [isAr ? "right" : "left"]:0 }}/>{p}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* QR Code */}
            <div style={{ display:"flex", flexDirection:"column" }}>
              <h3 style={sectionHeadingStyle}>
                <QrCode size={13} style={headingIconStyle}/>{t("et_qr_code")}
              </h3>
              <div style={{ borderRadius:"12px", padding:"12px", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", flex:1, background:"rgba(255,255,255,0.12)", minHeight:"120px" }}>
                <div style={{ borderRadius:"10px", padding:"12px", background:"white", display:"flex", alignItems:"center", justifyContent:"center", minHeight:"120px", minWidth:"120px" }}>
                  {qrCodeUrl
                    ? <img src={`${BASE.replace(/\/api\/?$/, '')}${qrCodeUrl}`} alt="QR Code" width="120" height="120" style={{ display:"block" }} crossOrigin="anonymous"/>
                    : <QRPlaceholder />
                  }
                </div>
                <p style={{ color:"rgba(255,255,255,0.7)", fontSize:"10px", marginTop:"8px", fontStyle:"italic" }}>{t("et_scan_at_boarding")}</p>
                <p style={{ color:"rgba(255,255,255,0.8)", fontSize:"10px", marginTop:"4px", fontFamily:"monospace", fontWeight:"700" }} dir="ltr">{bookingRef}</p>
              </div>
            </div>
          </div>
        </div>
        {/* ── END TICKET CONTENT ── */}

        </div>{/* end scrollable ticket area */}

        {/* Action buttons — always visible, outside scroll, explicit blue background */}
        <div dir={isAr ? "rtl" : "ltr"} style={{ display:"flex", flexDirection: isAr ? "row-reverse" : "row", gap:"12px", padding:"8px 20px 24px", background:"#1565C0" }}>
          <button
            onClick={handleDownload}
            disabled={downloading}
            style={{ flex:1, display:"flex", flexDirection: isAr ? "row-reverse" : "row", alignItems:"center", justifyContent:"center", gap:"6px", padding:"10px 0", borderRadius:"10px", color:"white", fontSize:"12px", fontWeight:"600", border:"1px solid rgba(255,255,255,0.3)", background:"rgba(255,255,255,0.18)", cursor:"pointer", opacity: downloading ? 0.6 : 1 }}
          >
            <Download size={13}/> {downloading ? t("et_downloading") : t("et_download_pdf")}
          </button>
          <button
            onClick={handlePrint}
            style={{ flex:1, display:"flex", flexDirection: isAr ? "row-reverse" : "row", alignItems:"center", justifyContent:"center", gap:"6px", padding:"10px 0", borderRadius:"10px", color:"white", fontSize:"12px", fontWeight:"600", border:"1px solid rgba(255,255,255,0.3)", background:"rgba(255,255,255,0.18)", cursor:"pointer" }}
          >
            <Printer size={13}/> {t("et_print")}
          </button>
          <button
            onClick={handleShare}
            disabled={sharing}
            style={{ flex:1, display:"flex", flexDirection: isAr ? "row-reverse" : "row", alignItems:"center", justifyContent:"center", gap:"6px", padding:"10px 0", borderRadius:"10px", color:"white", fontSize:"12px", fontWeight:"600", border:"none", background:"linear-gradient(to right,#7C3AED,#9F67F0)", cursor: sharing ? "not-allowed" : "pointer", opacity: sharing ? 0.6 : 1 }}
          >
            <Share2 size={13}/>
            {sharing ? t("et_sharing") : t("et_share")}
          </button>
        </div>

      </div>
    </div>
  );
}
