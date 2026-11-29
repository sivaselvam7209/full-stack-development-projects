import { useEffect, useState } from "react";
import { ArrowLeft, Check, Star, X } from "lucide-react";

const BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
const CATEGORIES = [
  ["cruise", "Cruise Experience"],
  ["cabin", "Cabin"],
  ["crew", "Crew & Service"],
  ["cleanliness", "Cleanliness"],
  ["food", "Food & Dining"],
];

function StarRow({ value, onChange, size = 22 }) {
  return (
    <div className="flex items-center gap-1" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((number) => {
        const star = <Star size={size} className={number <= value ? "fill-white text-white" : "text-white"} />;
        return onChange ? (
          <button key={number} type="button" onClick={() => onChange(number)} className="hover:scale-110" aria-label={`Rate ${number} stars`}>{star}</button>
        ) : <span key={number}>{star}</span>;
      })}
    </div>
  );
}

function TripSummary({ booking }) {
  return (
    <section className="rounded-xl bg-[#6ca7f5] p-4 text-white shadow-sm">
      <h3 className="font-bold">Rate Your Trip</h3>
      <p className="mt-2 text-xs">Booking ID: <b>{booking.id}</b></p>
      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
        <p><span className="block text-white/75">Cruise</span><b>{booking.title}</b></p>
        <p><span className="block text-white/75">Travel Date</span><b>{booking.date || "—"}</b></p>
        <p><span className="block text-white/75">Cabin</span><b>{booking.cabinType || "—"}</b></p>
        <p><span className="block text-white/75">Partner</span><b>{booking.partnerName || booking.operator || "—"}</b></p>
      </div>
    </section>
  );
}

function SuccessState({ booking, rating, feedback, onClose }) {
  return (
    <section className="rounded-xl bg-[#6ca7f5] px-6 py-8 text-center text-white">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2 border-white"><Check /></div>
      <h2 className="mt-3 text-lg font-bold">Thank You!</h2>
      <p className="text-xs">Your rating has been submitted successfully.</p>
      <div className="mx-auto mt-5 max-w-sm rounded-lg bg-white/10 p-4 text-xs">
        <p>Booking ID: <b>{booking.id}</b></p>
        <p className="mt-1">Cruise: <b>{booking.title}</b></p>
        <div className="mt-2 flex justify-center"><StarRow value={rating} size={18} /></div>
        {feedback && <p className="mt-3 italic">"{feedback}"</p>}
      </div>
      <p className="mt-4 text-xs">Your feedback helps us improve the cruise experience for future travelers.</p>
      <div className="mt-5 flex justify-center gap-3">
        <button onClick={onClose} className="rounded-lg border border-white/60 px-4 py-2 text-xs">Go to Dashboard</button>
        <button onClick={onClose} className="rounded-lg bg-[#3869eb] px-4 py-2 text-xs font-semibold">View My Bookings</button>
      </div>
    </section>
  );
}

function DetailsState({ booking, data, onClose }) {
  const rows = [
    ["Cruise Experience", data.experience_rating],
    ["Cabin", data.cabin_rating],
    ["Crew & Service", data.crew_rating],
    ["Cleanliness", data.cleanliness_rating],
    ["Food & Dining", data.food_rating],
  ];
  return (
    <>
      <TripSummary booking={booking} />
      <section className="mt-3 rounded-xl bg-[#6ca7f5] p-4 text-white">
        <h3 className="font-bold">Overall Rating</h3>
        <StarRow value={data.overall_rating} />
        <div className="mt-1 flex gap-4 pl-1 text-xs">{[1, 2, 3, 4, 5].map((n) => <span key={n}>{n}</span>)}</div>
        <h3 className="mb-2 mt-5 font-bold">Category Ratings</h3>
        <div className="space-y-3 text-xs">
          {rows.map(([label, value]) => <div key={label} className="flex flex-wrap items-center gap-3"><b className="w-32">{label}</b><StarRow value={value} size={18} /></div>)}
        </div>
        <h3 className="mt-5 font-bold">Traveler Feedback</h3>
        <p className="mt-2 text-xs italic">"{data.likes_feedback || "No written feedback provided."}"</p>
        <p className="mt-4 text-xs">Review Date: <b>{new Date(data.created_at).toLocaleDateString()}</b></p>
        <div className="mt-5 text-center"><button onClick={onClose} className="rounded-lg border border-white/60 px-5 py-2 text-xs"><ArrowLeft className="mr-1 inline h-3 w-3" />Back to Bookings</button></div>
      </section>
    </>
  );
}

export default function RateYourTrip({ booking, onClose, onSubmitted, detailsOnly = false }) {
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
    fetch(`${BASE}/ratings/booking/${encodeURIComponent(booking.id)}`, { credentials: "include" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || "Unable to load this review");
        setExistingRating(data);
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, [booking.id, detailsOnly]);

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
          likes_feedback: feedback.trim() || null,
          recommend_cruise: recommend === "yes",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Failed to submit rating");
      setSubmitted(true);
      onSubmitted?.(booking.id);
    } catch (requestError) {
      setError(requestError.message || "Unable to submit your rating");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className="my-auto w-full max-w-xl rounded-2xl bg-gradient-to-b from-[#0588dc] to-[#0272cf] p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between text-white">
          <div><h2 className="text-2xl font-bold">{detailsOnly ? "Review Details" : submitted ? "Rating Submitted" : "Rate Your Trip"}</h2><p className="text-xs">{detailsOnly ? "You can review your details here." : "Your feedback helps make every journey better."}</p></div>
          <button onClick={onClose} className="rounded-full bg-white/15 p-1.5" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        {loading && <div className="rounded-xl bg-white/15 p-8 text-center text-sm text-white">Loading review…</div>}
        {error && <div role="alert" className="mb-3 rounded-lg bg-red-100 px-3 py-2 text-xs text-red-700">{error}</div>}
        {!loading && detailsOnly && existingRating && <DetailsState booking={booking} data={existingRating} onClose={onClose} />}
        {!detailsOnly && submitted && <SuccessState booking={booking} rating={overallRating} feedback={feedback} onClose={onClose} />}

        {!detailsOnly && !submitted && (
          <>
            <TripSummary booking={booking} />
            <section className="mt-3 rounded-xl bg-[#6ca7f5] p-4 text-white">
              <h3 className="font-bold">How was your overall trip?</h3>
              <StarRow value={overallRating} onChange={setOverallRating} />
              <div className="mt-1 flex gap-4 pl-1 text-xs">{[1, 2, 3, 4, 5].map((n) => <span key={n}>{n}</span>)}</div>
              <h3 className="mb-2 mt-5 font-bold">Rate Your Experience</h3>
              <div className="space-y-3 text-xs">
                {CATEGORIES.map(([key, label]) => (
                  <div key={key} className="flex flex-wrap items-center gap-3"><b className="w-32">{label}</b><StarRow value={categoryRatings[key]} onChange={(value) => setCategoryRatings((current) => ({ ...current, [key]: value }))} size={18} /></div>
                ))}
              </div>
              <label className="mt-5 block text-xs font-bold">What did you like about the trip?</label>
              <textarea value={feedback} onChange={(event) => setFeedback(event.target.value)} rows={3} placeholder="Type your review" className="mt-2 w-full rounded-lg border border-white/60 bg-white/10 px-3 py-2 text-xs text-white outline-none placeholder:text-white/70 focus:bg-white/20" />
              <fieldset className="mt-4 text-xs"><legend className="font-bold">Would you recommend this cruise?</legend><label className="mr-5"><input type="radio" name="recommend" checked={recommend === "yes"} onChange={() => setRecommend("yes")} /> Yes</label><label><input type="radio" name="recommend" checked={recommend === "no"} onChange={() => setRecommend("no")} /> No</label></fieldset>
              {!complete && <p className="mt-3 text-[11px] text-white/80">Select every rating and a recommendation to continue.</p>}
              <div className="mt-5 flex justify-end gap-3"><button onClick={onClose} className="rounded-lg border border-white/60 px-5 py-2 text-xs"><ArrowLeft className="mr-1 inline h-3 w-3" />Back</button><button onClick={submit} disabled={!complete || submitting} className="rounded-lg bg-[#3869eb] px-5 py-2 text-xs font-semibold disabled:opacity-50">{submitting ? "Submitting…" : "Submit Rating"}</button></div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
