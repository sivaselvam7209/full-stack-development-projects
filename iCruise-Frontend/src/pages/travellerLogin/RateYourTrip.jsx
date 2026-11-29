import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Star, X } from "lucide-react";
import { useTranslation } from "react-i18next";

const BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
const CATEGORIES = [
  ["cruise", "rating_popup_category_cruise"],
  ["cabin", "rating_popup_category_cabin"],
  ["crew", "rating_popup_category_crew"],
  ["cleanliness", "rating_popup_category_cleanliness"],
  ["food", "rating_popup_category_food"],
];

const API_ERROR_KEYS = {
  "Booking not found": "rating_popup_error_booking_not_found",
  "Not authorized to rate this booking": "rating_popup_error_not_authorized",
  "This trip has not been completed yet": "rating_popup_error_trip_incomplete",
  "Only completed, paid bookings can be rated": "rating_popup_error_unpaid",
  "Booking already rated": "rating_popup_error_already_rated",
  "Rating not found": "rating_popup_error_rating_not_found",
};

function localizedError(detail, fallbackKey, t) {
  return t(API_ERROR_KEYS[typeof detail === "string" ? detail : ""] || fallbackKey);
}

function formatTravelDate(value, t) {
  if (!value) return "—";
  const text = String(value).trim();
  if (/^my dates are flexible$/i.test(text)) return t("flexible_dates_opt");

  let day;
  let month;
  let year;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]|$)/.exec(text);
  if (match) {
    [, year, month, day] = match;
  } else {
    match = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
    if (match) [, day, month, year] = match;
  }

  if (!day || !month || !year) return text;
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  const yearNumber = Number(year);
  const maxDay = monthNumber >= 1 && monthNumber <= 12
    ? new Date(Date.UTC(yearNumber, monthNumber, 0)).getUTCDate()
    : 0;
  if (dayNumber < 1 || dayNumber > maxDay) return text;

  const monthName = t(`rating_month_${String(monthNumber).padStart(2, "0")}`);
  return `${String(dayNumber).padStart(2, "0")} ${monthName} ${year}`;
}

function StarRow({ value, onChange, t, size = 22 }) {
  return (
    <div dir="ltr" className="flex items-center gap-1" aria-label={t("rating_popup_stars_out_of", { value })}>
      {[1, 2, 3, 4, 5].map((number) => {
        const star = <Star size={size} className={number <= value ? "fill-white text-white" : "text-white"} />;
        return onChange ? (
          <button
            key={number}
            type="button"
            onClick={() => onChange(number)}
            className="hover:scale-110"
            aria-label={t("rating_popup_rate_stars", { value: number })}
          >
            {star}
          </button>
        ) : <span key={number}>{star}</span>;
      })}
    </div>
  );
}

function TripSummary({ booking, t }) {
  return (
    <section className="rounded-xl bg-[#6ca7f5] p-4 text-white shadow-sm">
      <h3 className="font-bold">{t("rating_popup_summary_title")}</h3>
      <p className="mt-2 text-xs">
        {t("rating_popup_booking_id")}: {" "}
        <b dir="ltr" className="inline-block [unicode-bidi:isolate]">{booking.id}</b>
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
        <p><span className="block text-white/75">{t("rating_popup_cruise")}</span><b dir="auto">{booking.title}</b></p>
        <p><span className="block text-white/75">{t("rating_popup_travel_date")}</span><b dir="ltr" className="inline-block [unicode-bidi:isolate]">{formatTravelDate(booking.date, t)}</b></p>
        <p><span className="block text-white/75">{t("rating_popup_cabin")}</span><b dir="auto">{booking.cabinType || "—"}</b></p>
      </div>
    </section>
  );
}

function SuccessState({ booking, rating, feedback, onClose, t }) {
  return (
    <section className="rounded-xl bg-[#6ca7f5] px-6 py-8 text-center text-white">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2 border-white"><Check /></div>
      <h2 className="mt-3 text-lg font-bold">{t("rating_popup_thank_you")}</h2>
      <p className="text-xs">{t("rating_popup_success")}</p>
      <div className="mx-auto mt-5 max-w-sm rounded-lg bg-white/10 p-4 text-xs">
        <p>{t("rating_popup_booking_id")}: <b dir="ltr" className="inline-block [unicode-bidi:isolate]">{booking.id}</b></p>
        <p className="mt-1">{t("rating_popup_cruise")}: <b dir="auto">{booking.title}</b></p>
        <div className="mt-2 flex justify-center"><StarRow value={rating} t={t} size={18} /></div>
        {feedback && <p dir="auto" className="mt-3 break-words italic">“{feedback}”</p>}
      </div>
      <p className="mt-4 text-xs">{t("rating_popup_success_footer")}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <button onClick={onClose} className="rounded-lg border border-white/60 px-4 py-2 text-xs">{t("rating_popup_go_dashboard")}</button>
        <button onClick={onClose} className="rounded-lg bg-[#3869eb] px-4 py-2 text-xs font-semibold">{t("rating_popup_view_bookings")}</button>
      </div>
    </section>
  );
}

function DetailsState({ booking, data, onClose, t, isAr }) {
  const rows = CATEGORIES.map(([key, labelKey]) => [
    labelKey,
    data[`${key === "cruise" ? "experience" : key}_rating`],
  ]);
  const BackArrow = isAr ? ArrowRight : ArrowLeft;
  return (
    <>
      <TripSummary booking={booking} t={t} />
      <section className="mt-3 rounded-xl bg-[#6ca7f5] p-4 text-white">
        <h3 className="font-bold">{t("rating_popup_overall")}</h3>
        <StarRow value={data.overall_rating} t={t} />
        <div dir="ltr" className="mt-1 flex gap-4 ps-1 text-xs">{[1, 2, 3, 4, 5].map((n) => <span key={n}>{n}</span>)}</div>
        <h3 className="mb-2 mt-5 font-bold">{t("rating_popup_category_ratings")}</h3>
        <div className="space-y-3 text-xs">
          {rows.map(([labelKey, value]) => (
            <div key={labelKey} className="flex flex-wrap items-center gap-3">
              <b className="w-32">{t(labelKey)}</b><StarRow value={value} t={t} size={18} />
            </div>
          ))}
        </div>
        <h3 className="mt-5 font-bold">{t("rating_popup_traveler_feedback")}</h3>
        <p dir="auto" className="mt-2 break-words text-xs italic">“{data.likes_feedback || t("rating_popup_no_feedback")}”</p>
        <p className="mt-4 text-xs">{t("rating_popup_review_date")}: <b dir="ltr" className="inline-block [unicode-bidi:isolate]">{formatTravelDate(data.created_at, t)}</b></p>
        <div className="mt-5 text-center">
          <button onClick={onClose} className="inline-flex items-center gap-1 rounded-lg border border-white/60 px-5 py-2 text-xs">
            <BackArrow className="h-3 w-3" />{t("rating_popup_back_bookings")}
          </button>
        </div>
      </section>
    </>
  );
}

export default function RateYourTrip({ booking, onClose, onSubmitted, detailsOnly = false }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language?.startsWith("ar");
  const BackArrow = isAr ? ArrowRight : ArrowLeft;
  const [overallRating, setOverallRating] = useState(0);
  const [categoryRatings, setCategoryRatings] = useState({ cruise: 0, cabin: 0, food: 0, crew: 0, cleanliness: 0 });
  const [feedback, setFeedback] = useState("");
  const [recommend, setRecommend] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [existingRating, setExistingRating] = useState(null);
  const [loading, setLoading] = useState(detailsOnly);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!detailsOnly) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch(`${BASE}/ratings/booking/${encodeURIComponent(booking.id)}`, { credentials: "include" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "");
        if (!cancelled) setExistingRating(data);
      })
      .catch((requestError) => {
        if (!cancelled) setError(localizedError(requestError.message, "rating_popup_load_error", t));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [booking.id, detailsOnly, t]);

  const complete = overallRating > 0 && Object.values(categoryRatings).every((value) => value > 0) && recommend !== null;

  const submit = async () => {
    if (!complete || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`${BASE}/ratings/`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          booking_reference: booking.id,
          overall_rating: overallRating,
          experience_rating: categoryRatings.cruise,
          cabin_rating: categoryRatings.cabin,
          food_rating: categoryRatings.food,
          crew_rating: categoryRatings.crew,
          cleanliness_rating: categoryRatings.cleanliness,
          likes_feedback: feedback.trim() ? feedback : null,
          recommend_cruise: recommend === "yes",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "");
      setSubmitted(true);
      onSubmitted?.(booking.id);
    } catch (requestError) {
      setError(localizedError(requestError.message, "rating_popup_submit_error", t));
    } finally {
      setSubmitting(false);
    }
  };

  const title = detailsOnly
    ? t("rating_popup_details_title")
    : submitted
      ? t("rating_popup_submitted_title")
      : t("rating_popup_title");
  const description = detailsOnly ? t("rating_popup_details_description") : t("rating_popup_description");

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/70 p-4" role="dialog" aria-modal="true">
      <div
        dir={isAr ? "rtl" : "ltr"}
        lang={isAr ? "ar" : "en"}
        className={`my-auto w-full max-w-xl rounded-2xl bg-gradient-to-b from-[#0588dc] to-[#0272cf] p-4 shadow-2xl sm:p-6 ${isAr ? "text-right" : "text-left"}`}
      >
        <div className="mb-4 flex items-start justify-between gap-4 text-white">
          <div><h2 className="text-2xl font-bold">{title}</h2><p className="text-xs">{description}</p></div>
          <button onClick={onClose} className="shrink-0 rounded-full bg-white/15 p-1.5" aria-label={t("rating_popup_close")}><X className="h-4 w-4" /></button>
        </div>

        {loading && <div className="rounded-xl bg-white/15 p-8 text-center text-sm text-white">{t("rating_popup_loading")}</div>}
        {error && <div role="alert" className="mb-3 rounded-lg bg-red-100 px-3 py-2 text-xs text-red-700">{error}</div>}
        {!loading && detailsOnly && existingRating && <DetailsState booking={booking} data={existingRating} onClose={onClose} t={t} isAr={isAr} />}
        {!detailsOnly && submitted && <SuccessState booking={booking} rating={overallRating} feedback={feedback} onClose={onClose} t={t} />}

        {!detailsOnly && !submitted && (
          <>
            <TripSummary booking={booking} t={t} />
            <section className="mt-3 rounded-xl bg-[#6ca7f5] p-4 text-white">
              <h3 className="font-bold">{t("rating_popup_overall_question")}</h3>
              <StarRow value={overallRating} onChange={setOverallRating} t={t} />
              <div dir="ltr" className="mt-1 flex gap-4 ps-1 text-xs">{[1, 2, 3, 4, 5].map((n) => <span key={n}>{n}</span>)}</div>
              <h3 className="mb-2 mt-5 font-bold">{t("rating_popup_experience_title")}</h3>
              <div className="space-y-3 text-xs">
                {CATEGORIES.map(([key, labelKey]) => (
                  <div key={key} className="flex flex-wrap items-center gap-3">
                    <b className="w-32">{t(labelKey)}</b>
                    <StarRow value={categoryRatings[key]} onChange={(value) => setCategoryRatings((current) => ({ ...current, [key]: value }))} t={t} size={18} />
                  </div>
                ))}
              </div>
              <label htmlFor="trip-review" className="mt-5 block text-xs font-bold">{t("rating_popup_review_question")}</label>
              <textarea
                id="trip-review"
                dir="auto"
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
                rows={3}
                placeholder={t("rating_popup_review_placeholder")}
                className="mt-2 w-full rounded-lg border border-white/60 bg-white/10 px-3 py-2 text-xs text-white outline-none placeholder:text-white/70 focus:bg-white/20"
              />
              <fieldset className="mt-4 text-xs">
                <legend className="font-bold">{t("rating_popup_recommendation")}</legend>
                <div className="mt-1 flex flex-wrap gap-5">
                  <label className="inline-flex items-center gap-1"><input type="radio" name="recommend" checked={recommend === "yes"} onChange={() => setRecommend("yes")} /> {t("rating_popup_yes")}</label>
                  <label className="inline-flex items-center gap-1"><input type="radio" name="recommend" checked={recommend === "no"} onChange={() => setRecommend("no")} /> {t("rating_popup_no")}</label>
                </div>
              </fieldset>
              {!complete && <p className="mt-3 text-[11px] text-white/80">{t("rating_popup_validation")}</p>}
              <div className="mt-5 flex flex-wrap justify-end gap-3">
                <button onClick={onClose} className="inline-flex items-center gap-1 rounded-lg border border-white/60 px-5 py-2 text-xs"><BackArrow className="h-3 w-3" />{t("rating_popup_back")}</button>
                <button onClick={submit} disabled={!complete || submitting} className="rounded-lg bg-[#3869eb] px-5 py-2 text-xs font-semibold disabled:opacity-50">{submitting ? t("rating_popup_submitting") : t("rating_popup_submit")}</button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
