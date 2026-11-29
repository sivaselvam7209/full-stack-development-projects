import { useEffect, useState } from "react";
import { CheckCircle, Ship, Home, IdCard, Calendar, Mail, User, Phone, DollarSign } from "lucide-react";
import { useTranslation } from "react-i18next";
import { seshatPopupStyle } from "./seshatTheme";
import { arPassengerName } from "../../utils/arMaps";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// Cabin type names are a small, mostly-fixed vocabulary — translate the common
// ones; a partner's custom cabin name falls back to the raw value.
const AR_CABIN_TYPE = { Standard: "قياسي", Deluxe: "ديلوكس", Suite: "جناح" };

export default function BookingConfirmation({
  onClose,
  bookingId   = "BK-2026-000123",
  // Props below are used as initial/fallback values while backend data loads
  cruiseName  = "",
  cabinType   = "",
  travelDates = "",
  travelerName = "",
  travelerEmail = "",
  travelerContact = "",
  travelerAge = "",
  travelerPassport = "",
  totalPaid = null,
}) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!bookingId || bookingId === "BK-2026-000123") {
      setLoading(false);
      return;
    }
    fetch(`${BASE}/bookings/${bookingId}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => { setBooking(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, [bookingId]);

  // Auto-generate the e-ticket PDF on the server as soon as the booking is
  // confirmed. This runs in the background before the user opens the E-Ticket
  // modal, so the stored PDF is already available when Share is clicked.
  useEffect(() => {
    if (!bookingId || bookingId === "BK-2026-000123") return;
    fetch(`${BASE}/etickets/generate/${bookingId}`, {
      method: "POST",
      credentials: "include",
    }).catch(() => {});
  }, [bookingId]);

  // Use backend data when available, fall back to props
  const bRef       = bookingId;
  const bCruise    = (isAr && booking?.cruise_name_ar) || booking?.cruise_name || cruiseName || "—";
  const bCabin     = (() => {
    let raw = booking?.cabin_type || cabinType || "";
    if (!raw) return "—";
    if (isAr) {
      const key = raw.replace(/\s*(cabin|المقصورة)\s*$/i, "").trim().toLowerCase();
      const match = Object.keys(AR_CABIN_TYPE).find((k) => k.toLowerCase() === key);
      if (match) raw = AR_CABIN_TYPE[match];
    }
    const suffix = t("pf_cabin_suffix");
    if (raw.toLowerCase().endsWith("cabin") || raw.endsWith(suffix)) return raw;
    return `${raw} ${suffix}`;
  })();
  const hasArabicText = (value) => /[؀-ۿ]/.test(String(value || ""));
  const bDates     = booking
    ? `${booking.departure_date || ""} ${booking.departure_date && booking.return_date ? "- " : ""}${booking.return_date || ""}`.trim()
    : travelDates || "—";
  const bName      = isAr
    ? ((hasArabicText(booking?.traveler_name_ar) && booking.traveler_name_ar) || arPassengerName(booking?.traveler_name || travelerName))
    : (booking?.traveler_name || travelerName || "—");
  const bEmail     = booking?.traveler_email   || travelerEmail || "—";
  const bContact   = booking?.traveler_contact || travelerContact || "—";
  const bAge       = booking?.traveler_age     || travelerAge || "—";
  const bPassport  = booking?.traveler_passport || travelerPassport || "—";
  // Every passenger on the booking (GET /bookings/{ref} already returns the
  // full list, falling back to the single legacy traveler on older bookings).
  // Until that fetch lands, show the primary from props so the card is never empty.
  const passengers = booking?.passengers?.length
    ? booking.passengers
    : [{ name: bName, age: bAge, passport: bPassport, is_primary: true }];
  const passengerName = (p) => {
    if (!isAr) return p.name || "—";
    if (hasArabicText(p.name_ar)) return p.name_ar;
    if (p.is_primary && hasArabicText(booking?.traveler_name_ar)) return booking.traveler_name_ar;
    if (hasArabicText(p.name)) return p.name;
    return arPassengerName(p.name || booking?.traveler_name || travelerName) || "—";
  };
  const bTotal     = booking?.total_amount     != null
    ? `$${Number(booking.total_amount).toLocaleString()}`
    : totalPaid != null ? `$${Number(totalPaid).toLocaleString()}` : "—";
  const bStatus    = booking?.booking_status   || "confirmed";

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/60">
      <div className="w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-[24px] px-8 py-8 relative shadow-2xl"
        style={seshatPopupStyle}>

        {/* Success Icon */}
        <div className="flex justify-center mb-2">
          <div className="w-28 h-28 rounded-full bg-white/15 flex items-center justify-center">
            <div className="w-20 h-20 rounded-full bg-white/25 flex items-center justify-center">
              <CheckCircle className="w-12 h-12 text-white" strokeWidth={2.5} />
            </div>
          </div>
        </div>

        {/* Heading */}
        <div className="mt-4 text-center mb-6">
          <h2 className="text-white text-[28px] font-bold">{t("bc_confirmed_title")}</h2>
          <p className="text-white/90 text-[14px] mt-2">
            {t("bc_payment_success_msg")}
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <div className="w-8 h-8 rounded-full border-2 border-white/30 border-t-white animate-spin"/>
          </div>
        ) : (
          <>
            {/* Booking Details */}
            <div className="rounded-[16px] p-5 mb-4" style={{ background: "rgba(255,255,255,0.12)" }}>
              <h3 className="text-white text-[16px] font-bold mb-3">{t("dt_booking_details")}</h3>
              <p className="text-white text-[13px] font-semibold mb-4">
                {t("dt_booking_id")}: <span className="font-bold">{bRef}</span>
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-start gap-3">
                  <Ship className="w-4 h-4 text-white/80 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-white/70 text-[12px]">{t("bc_cruise_label")}</p>
                    <p className="text-white text-[13px] font-semibold mt-0.5">{bCruise}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Calendar className="w-4 h-4 text-white/80 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-white/70 text-[12px]">{t("bc_travel_dates_label")}</p>
                    <p className="text-white text-[13px] font-semibold mt-0.5">{bDates || "—"}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Home className="w-4 h-4 text-white/80 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-white/70 text-[12px]">{t("bc_cabin_label")}</p>
                    <p className="text-white text-[13px] font-semibold mt-0.5">{bCabin}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <DollarSign className="w-4 h-4 text-white/80 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-white/70 text-[12px]">{t("bc_total_paid")}</p>
                    <p className="text-white text-[13px] font-semibold mt-0.5">{bTotal}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Passenger Details — the primary's contact info once (only the
                primary receives the confirmation email), then every passenger */}
            <div className="rounded-[16px] p-5 mb-4" style={{ background: "rgba(255,255,255,0.12)" }}>
              <h3 className="text-white text-[16px] font-bold mb-3">
                {t("bc_passenger_details")} <span className="text-white/70 font-semibold">({passengers.length})</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                <div className="flex items-start gap-3">
                  <Mail className="w-4 h-4 text-white/80 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-white/70 text-[12px]">{t("cb_email")}</p>
                    <p className="text-white text-[13px] font-semibold mt-0.5 break-all" dir="ltr">{bEmail}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Phone className="w-4 h-4 text-white/80 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-white/70 text-[12px]">{t("bc_contact_label")}</p>
                    <p className="text-white text-[13px] font-semibold mt-0.5" dir="ltr">{bContact}</p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table dir={isAr ? "rtl" : "ltr"} className="w-full min-w-[420px] text-[13px] border-separate" style={{ borderSpacing: "0 4px" }}>
                  <thead>
                    <tr className="text-white/70 text-[12px]">
                      {/* Serial-number column — numbers only, no header label */}
                      <th className="font-semibold px-3 pb-1.5 text-center w-10 border-b border-white/25" />
                      <th className="font-semibold px-3 pb-1.5 text-start border-b border-white/25">
                        <span className="inline-flex items-center gap-1.5"><User className="w-3.5 h-3.5" />{t("bc_name_label")}</span>
                      </th>
                      <th className="font-semibold px-3 pb-1.5 text-center w-20 border-b border-white/25">
                        <span className="inline-flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" />{t("bc_age_label")}</span>
                      </th>
                      <th className="font-semibold px-3 pb-1.5 text-center border-b border-white/25">
                        <span className="inline-flex items-center gap-1.5"><IdCard className="w-3.5 h-3.5" />{t("bc_passport_id")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {passengers.map((p, i) => {
                      const stripe = i % 2 === 0 ? "bg-white/10" : "";
                      return (
                        <tr key={i} className="text-white">
                          <td className={`${stripe} rounded-s-lg px-3 py-2 text-center font-medium`}>{i + 1}</td>
                          <td className={`${stripe} px-3 py-2 text-start font-semibold`}>
                            <span className="break-words">{passengerName(p)}</span>
                            {p.is_primary && (
                              <span className="ms-2 inline-block rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold align-middle">
                                {t("bc_primary_badge")}
                              </span>
                            )}
                          </td>
                          <td className={`${stripe} px-3 py-2 text-center`}>{p.age || "—"}</td>
                          <td className={`${stripe} rounded-e-lg px-3 py-2 text-center`}><span dir="ltr">{p.passport || "—"}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Notification Sent */}
            <div className="rounded-[16px] p-5 mb-6" style={{ background: "rgba(255,255,255,0.12)" }}>
              <h3 className="text-white text-[16px] font-bold mb-3">{t("bc_notification_sent")}</h3>
              <div className="flex items-center gap-3">
                <CheckCircle className="w-4 h-4 text-green-300 shrink-0" />
                <Mail className="w-4 h-4 text-white/80 shrink-0" />
                <span className="text-white/90 text-[13px]">{t("bc_email_confirmation_sent")}</span>
              </div>
            </div>
          </>
        )}

        <div className="flex justify-center">
          <button onClick={onClose}
            className="px-10 py-3 rounded-xl text-[14px] font-semibold text-white hover:opacity-90 transition"
            style={{ background: "linear-gradient(to right,#2563EB,#60A5FA)" }}>
            {t("bc_go_to_home")}
          </button>
        </div>
      </div>
    </div>
  );
}
