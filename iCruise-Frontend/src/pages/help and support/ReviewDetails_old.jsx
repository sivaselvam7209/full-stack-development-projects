import { Dialog } from "@headlessui/react";
import { BedDouble, Ship, Sparkles, Star, UserRound, UtensilsCrossed, X } from "lucide-react";

const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/api\/?$/, "");
const STARS = [1, 2, 3, 4, 5];

function StarScale({ value, size = "w-4 h-4" }) {
  return (
    <div className="flex gap-0.5" aria-label={`${value} out of 5 stars`}>
      {STARS.map((star) => (
        <Star key={star} className={`${size} ${star <= value ? "text-amber-500 fill-amber-500" : "text-gray-300"}`} />
      ))}
    </div>
  );
}

export default function ReviewDetailsModal({ open, setOpen, data, onStatusUpdate, allowModeration = true }) {
  if (!data) return null;

  const categories = [
    { label: "Cruise Experience", value: data.experience_rating, icon: <Ship className="h-3.5 w-3.5" /> },
    { label: "Cabin", value: data.cabin_rating, icon: <BedDouble className="h-3.5 w-3.5" /> },
    { label: "Food & Dining", value: data.food_rating, icon: <UtensilsCrossed className="h-3.5 w-3.5" /> },
    { label: "Crew & Service", value: data.crew_rating, icon: <UserRound className="h-3.5 w-3.5" /> },
    { label: "Cleanliness", value: data.cleanliness_rating, icon: <Sparkles className="h-3.5 w-3.5" /> },
  ];
  const categoryAverage = categories.reduce((sum, item) => sum + Number(item.value || 0), 0) / categories.length;
  const imageUrl = data.cruise_image
    ? (/^https?:\/\//i.test(data.cruise_image) ? data.cruise_image : `${API_ORIGIN}${data.cruise_image}`)
    : null;
  const status = String(data.status || "").toLowerCase();
  const moderate = async (nextStatus) => {
    if (await onStatusUpdate(data.id, nextStatus)) setOpen(false);
  };

  return (
    <Dialog open={open} onClose={() => setOpen(false)} className="relative z-50">
      <div className="fixed inset-0 bg-black/45" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center overflow-y-auto p-4">
        <Dialog.Panel className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-4 text-white">
            <div className="flex items-center gap-3">
              <span className="rounded-lg bg-amber-300 p-1.5 text-slate-900"><Star className="h-4 w-4 fill-current" /></span>
              <div>
                <Dialog.Title className="text-sm font-semibold">Review Details</Dialog.Title>
                <p className="text-xs text-white/75">REV-{String(data.id).padStart(3, "0")}</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-full bg-white/15 p-1.5 hover:bg-white/25" aria-label="Close review details"><X className="h-4 w-4" /></button>
          </div>

          <div className="space-y-5 p-5 text-sm">
            <div className="flex gap-4 border-b border-slate-100 pb-5">
              {imageUrl ? (
                <img src={imageUrl} alt={data.cruise_name || "Cruise"} className="h-20 w-20 rounded-xl object-cover" />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Ship className="h-8 w-8" /></div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-slate-900">{data.cruise_name || "Cruise"}</p>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-600">
                  <p><span className="block text-[10px] text-slate-400">Booking ID</span>{data.booking_reference || "—"}</p>
                  <p><span className="block text-[10px] text-slate-400">Traveler</span>{data.traveler_name || "—"}</p>
                  <p><span className="block text-[10px] text-slate-400">Travel Date</span>{data.departure_date || "—"}</p>
                  <p><span className="block text-[10px] text-slate-400">Review Date</span>{new Date(data.created_at).toLocaleDateString()}</p>
                </div>
              </div>
            </div>

            <section>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Overall rating</p>
              <div className="flex items-center gap-4">
                <div className="rounded-xl border-2 border-amber-400 px-4 py-2 text-center">
                  <p className="text-2xl font-bold text-slate-900">{data.overall_rating}</p>
                  <p className="text-[9px] text-slate-400">out of 5</p>
                </div>
                <div>
                  <StarScale value={data.overall_rating} size="h-5 w-5" />
                  <p className="mt-1 text-xs font-semibold text-slate-700">{data.overall_rating === 5 ? "Excellent" : data.overall_rating === 4 ? "Very Good" : data.overall_rating === 3 ? "Good" : "Needs improvement"}</p>
                  <p className="text-[10px] text-slate-400">Average category score: {categoryAverage.toFixed(1)}</p>
                </div>
              </div>
            </section>

            <section className="border-t border-slate-100 pt-4">
              <p className="mb-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Category ratings</p>
              <div className="space-y-2.5">
                {categories.map(({ label, value, icon }) => (
                  <div key={label} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-xs text-slate-600">{icon}{label}</span>
                    <span className="flex items-center gap-2"><StarScale value={value} size="h-3.5 w-3.5" /><b className="w-3 text-xs">{value}</b></span>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Traveler feedback</p>
              <blockquote className="rounded-xl bg-slate-50 p-4 text-xs italic text-slate-600">"{data.likes_feedback || "No written feedback provided."}"</blockquote>
              <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-[10px] font-semibold ${data.recommend_cruise ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-600"}`}>
                {data.recommend_cruise ? "👍 Recommends this cruise" : "Does not recommend this cruise"}
              </p>
            </section>

            {allowModeration && status === "pending" && (
              <div className="flex gap-2 border-t border-slate-100 pt-4">
                <button onClick={() => moderate("published")} className="flex-1 rounded-lg bg-green-100 py-2 text-xs font-semibold text-green-700 hover:bg-green-200">Approve & Publish</button>
                <button onClick={() => moderate("rejected")} className="flex-1 rounded-lg bg-red-100 py-2 text-xs font-semibold text-red-700 hover:bg-red-200">Reject Review</button>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] text-slate-400">
              <span>Review submitted on {new Date(data.created_at).toLocaleDateString()}</span>
              <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">Back to Reviews</button>
            </div>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
