import { useEffect, useState } from "react";
import { X, Eye, Download, Star, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import cabinIcon from "../../assets/cabin.png";
import travelDatesIcon from "../../assets/travelDates.png";
import cruiseBookingIcon from "../../assets/cruiseBooking.png";

// "dd-mm-yyyy" or any date string → Date, or null when it isn't a date (e.g. flexible dates)
const parseDay = (str) => {
  if (!str) return null;
  const ddmmyyyy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(str);
  const date = ddmmyyyy
    ? new Date(Number(ddmmyyyy[3]), Number(ddmmyyyy[2]) - 1, Number(ddmmyyyy[1]))
    : new Date(str);
  return isNaN(date.getTime()) ? null : date;
};

// One sailing date in full, e.g. "Fri, October 2, 2026" ("—" when unknown / flexible)
const formatSailingDay = (str, lang) => {
  const date = parseDay(str);
  return date ? date.toLocaleDateString(lang, { weekday: "short", month: "long", day: "numeric", year: "numeric" }) : "—";
};

const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

const STATUS_LABEL_KEYS = {
  Confirmed: "dt_filter_confirmed",
  Completed: "dt_filter_completed",
  Pending:   "dt_filter_pending",
  Cancelled: "dt_filter_cancelled",
};

// Same static cabin-name map ETicket.jsx uses — cabin_type has no _ar sibling
// column on the backend, so the fixed set of standard names is translated here.
const AR_CABIN_TYPE = { Standard: "قياسي", Deluxe: "ديلوكس", Suite: "جناح" };
// Reverse of the above — a booking can end up with the Arabic name stored
// directly in cabin_type (free-text column), so English mode must translate
// it back rather than passing a raw Arabic value through unchanged.
const EN_CABIN_TYPE = { "قياسي": "Standard", "ديلوكس": "Deluxe", "جناح": "Suite" };

function Stars({ value, size = 15 }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} className={n <= value ? "fill-white text-white" : "text-white/50"} />
      ))}
    </span>
  );
}

// The traveler's own rating of a completed trip, shown inside View Details
function RatingDetails({ bookingRef }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language?.toLowerCase().startsWith("ar") ? "ar" : "en";
  const requestKey = `${bookingRef}:${language}`;
  const [state, setState] = useState({ key: null, data: null, error: "" });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const key = `${bookingRef}:${language}`;

    fetch(`${BASE}/ratings/booking/${encodeURIComponent(bookingRef)}`, {
      credentials: "include",
      headers: { "Accept-Language": language },
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "");
        return data;
      })
      .then((data) => { if (!cancelled) setState({ key, data, error: "" }); })
      .catch((error) => {
        if (!cancelled && error.name !== "AbortError") {
          setState({ key, data: null, error: i18n.t("vb_rating_error", { lng: language }) });
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [bookingRef, language, i18n]);

  const current = state.key === requestKey ? state : { data: null, error: "" };
  const data = current.data;

  return (
    <div className="bg-white/20 rounded-2xl p-5 mb-6">
      <p className="font-semibold text-base mb-3 flex items-center gap-2">
        <Star size={16} className="fill-current" /> {t("vb_your_rating")}
      </p>
      {!data ? (
        <p className="text-sm text-white/80">{current.error || t("vb_rating_loading")}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 mb-3">
            <span className="text-sm font-semibold">{t("vb_rating_overall")}</span>
            <Stars value={data.overall_rating} size={18} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs mb-3">
            {[
              ["vb_rating_cruise", data.experience_rating],
              ["vb_rating_cabin", data.cabin_rating],
              ["vb_rating_crew", data.crew_rating],
              ["vb_rating_cleanliness", data.cleanliness_rating],
              ["vb_rating_food", data.food_rating],
            ].map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-2">
                <span className="text-white/85">{t(key)}</span>
                <Stars value={value} size={12} />
              </div>
            ))}
          </div>
          <p className="text-xs text-white/80">{t("vb_rating_feedback")}</p>
          <p
            dir={language === "ar" ? "rtl" : "ltr"}
            className={`text-sm italic mb-2 break-words ${language === "ar" ? "text-right" : "text-left"}`}
          >
            {data.likes_feedback ? `"${data.likes_feedback}"` : t("vb_rating_no_feedback")}
          </p>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-white/85">
            <span>{t("vb_rating_recommend")} <b>{data.recommend_cruise ? t("vb_rating_yes") : t("vb_rating_no")}</b></span>
            {data.created_at && (
              <span>{t("vb_rating_date")} <b>{new Date(data.created_at).toLocaleDateString(i18n.language)}</b></span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const BookingDetailsModal = ({
  booking,
  onClose,
  onCancelClick,
  onDownloadClick,
  onRatingClick,
  onContinueClick,
  canContinue = false,   // pending booking → resume at the payment step
  canCancel = false,
  canDownload = false,
  canRate = false,
  showRating = false,
}) => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const { status, title: titleEn, title_ar, id, date, endDate, payment, cabinType } = booking;
  // The cruise's ports in order, e.g. "Cairo → Luxor → Edfu → Aswan" (the
  // destination when it lists none)
  const portsEn = (booking.ports || []).filter(Boolean);
  const portsAr = booking.ports_ar?.length === portsEn.length ? booking.ports_ar : [];
  const routeList = (isAr && portsAr.length ? portsAr : portsEn).length
    ? (isAr && portsAr.length ? portsAr : portsEn)
    : [isAr ? booking.destination_ar || booking.destination : booking.destination].filter(Boolean);
  const route = routeList.join(isAr ? " ← " : " → ");
  const title = (isAr && title_ar) || titleEn;
  const cabinTypeKey = (cabinType || "").replace(/\s*cabin\s*$/i, "").trim();
  const cabinTypeKeyNorm = cabinTypeKey.toLowerCase();
  const arCabinMatch = Object.keys(AR_CABIN_TYPE).find((k) => k.toLowerCase() === cabinTypeKeyNorm);
  const cabinTypeDisplay = isAr
    ? (arCabinMatch ? AR_CABIN_TYPE[arCabinMatch] : cabinType)
    : (EN_CABIN_TYPE[cabinTypeKey] || cabinType);
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-8 relative text-white shadow-2xl"
        style={{ background: "linear-gradient(to bottom right, #0163b8, #0194fa)" }}
      >
        <button onClick={onClose} className="absolute top-6 right-6 text-white hover:opacity-70 transition-opacity">
          <X size={26} />
        </button>

        <h2 className="text-3xl font-semibold mb-1">{t("dt_booking_details")}</h2>
        <p className="text-sm text-white/80 mb-5">{t("vb_view_desc")}</p>
        <hr className="border-white/30 mb-6" />

        <div className="bg-white/20 rounded-2xl p-5 mb-4">
          <p className="font-semibold text-base mb-4">{t("dt_booking_details")}</p>
          <p className="text-sm mb-4">
            {t("dt_booking_id")}: <span className="font-semibold">{id}</span>
          </p>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2 text-white/80 text-xs mb-1">
                <img src={cruiseBookingIcon} alt="cruise" className="h-3.5 w-3.5 object-contain brightness-0 invert" />
                {t("vb_cruise")}
              </div>
              <p className="font-semibold text-sm">{title}</p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-white/80 text-xs mb-1">
                <img src={cabinIcon} alt="cabin" className="h-3.5 w-3.5 object-contain brightness-0 invert" />
                {t("vb_cabin")}
              </div>
              <p className="font-semibold text-sm">{cabinTypeDisplay || "—"}</p>
            </div>
          </div>
          {/* Start and return sailing, each in full */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            {[["vb_start_sailing", date], ["vb_return_sailing", endDate]].map(([label, value]) => (
              <div key={label}>
                <div className="flex items-center gap-2 text-white/80 text-xs mb-1">
                  <img src={travelDatesIcon} alt="" className="h-3.5 w-3.5 object-contain brightness-0 invert" />
                  {t(label)}
                </div>
                <p className="font-semibold text-sm">{formatSailingDay(value, i18n.language)}</p>
              </div>
            ))}
          </div>
          {route && (
            <div>
              <div className="flex items-center gap-2 text-white/80 text-xs mb-1">
                <MapPin size={14} aria-hidden="true" />
                {t("vb_route_covered")}
              </div>
              <p className="font-semibold text-sm break-words">{route}</p>
            </div>
          )}
        </div>

        <div className={`bg-white/20 rounded-2xl p-5 ${showRating ? "mb-4" : "mb-8"}`}>
          <p className="text-sm mb-2">
            {t("vb_payment_status")} <span className="font-semibold">{payment === "PAID" ? t("payment_paid") : payment === "UNPAID" ? t("payment_unpaid") : payment}</span>
          </p>
          <p className="text-sm">
            {t("vb_booking_status")} <span className="font-semibold">{STATUS_LABEL_KEYS[status] ? t(STATUS_LABEL_KEYS[status]) : status}</span>
          </p>
        </div>

        {showRating && (
          <RatingDetails
            key={`${id}:${i18n.language?.toLowerCase().startsWith("ar") ? "ar" : "en"}`}
            bookingRef={id}
          />
        )}

        {(canContinue || canCancel || canDownload || canRate) && (
          <div className="flex flex-wrap gap-4 justify-center">
            {canContinue && (
              <button
                onClick={onContinueClick}
                className="flex items-center gap-2 border border-white text-white text-sm font-semibold px-6 py-3 rounded-2xl hover:bg-white/10 transition-colors"
              >
                <Eye size={16} /> {t("dt_continue_booking")}
              </button>
            )}
            {canCancel && (
              <button
                onClick={onCancelClick}
                className="flex items-center gap-2 border border-white text-white text-sm font-semibold px-6 py-3 rounded-2xl hover:bg-white/10 transition-colors"
              >
                <Eye size={16} /> {t("dt_cancel_booking")}
              </button>
            )}
            {canDownload && (
              <button
                onClick={onDownloadClick}
                className="flex items-center gap-2 text-white text-sm font-semibold px-6 py-3 rounded-2xl transition-opacity hover:opacity-90"
                style={{ background: "linear-gradient(to right, #0245D8, #60A5FA)" }}
              >
                <Download size={16} /> {t("vb_download_ticket")}
              </button>
            )}
            {canRate && (
              <button
                onClick={onRatingClick}
                className="flex items-center gap-2 text-white text-sm font-semibold px-6 py-3 rounded-2xl transition-opacity hover:opacity-90"
                style={{ background: "linear-gradient(to right, #1748df, #5798f5)" }}
              >
                <Star size={16} className="fill-current" /> {t("dt_rate_trip")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default BookingDetailsModal;
