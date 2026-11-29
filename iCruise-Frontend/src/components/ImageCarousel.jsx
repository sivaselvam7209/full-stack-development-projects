import { useState, useEffect } from "react";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const API  = BASE.replace(/\/+$/, "");

// Auto-sliding image carousel — cycles through every image a cruise was
// created with (falls back to a single placeholder when there's only one
// or none). Reused anywhere a cruise's photos are shown: explore cards and
// the booking-flow summary panel.
// showArrows=false leaves the slideshow fully automatic (no manual ‹ › controls) —
// used by the landing page's showcase cards; browsable listings keep them.
// interval: ms between images; dotsClassName: where the position dots sit.
export default function ImageCarousel({
  images, fallback, title, savings, height = "h-44", showArrows = true, interval = 5000,
  dotsClassName = "bottom-2 left-1/2 -translate-x-1/2",
}) {
  const [idx, setIdx] = useState(0);
  const [restartKey, setRestartKey] = useState(0);
  const all = (images && images.length > 0) ? images : [fallback];

  // Auto-advance (every 5s unless told otherwise) through all images added at cruise creation.
  // A single (or missing, fallback-only) image just stays put — nothing to cycle.
  // Manual arrow clicks bump restartKey so the next auto-advance is a full 5s away.
  useEffect(() => {
    if (all.length <= 1) return;
    const timer = setInterval(() => {
      setIdx((p) => (p + 1) % all.length);
    }, interval);
    return () => clearInterval(timer);
  }, [all.length, restartKey, interval]);

  const goPrev = (e) => { e.stopPropagation(); setIdx((p) => (p - 1 + all.length) % all.length); setRestartKey((k) => k + 1); };
  const goNext = (e) => { e.stopPropagation(); setIdx((p) => (p + 1) % all.length); setRestartKey((k) => k + 1); };

  const resolveUrl = (src) => {
    if (!src) return fallback;
    if (src.startsWith("http") || src.startsWith("blob:")) return encodeURI(src);
    // src is already an absolute path like /api/uploads/filename.jpg — use just the
    // API origin, not the full VITE_API_BASE_URL (which itself ends in /api), or we'd
    // build .../api/api/uploads/... (404 → silently falls back to the placeholder image).
    // Uploaded filenames can contain spaces/commas — encodeURI so the request the
    // browser actually sends matches the (already-encoded) path stored server-side.
    try {
      const origin = new URL(API).origin;
      return encodeURI(`${origin}${src.startsWith("/") ? src : `/${src}`}`);
    } catch {
      return src;
    }
  };

  return (
    <div className={`relative overflow-hidden ${height}`}>
      {/* Forced LTR: the slide math (translateX by index) assumes item 0 sits at the
          left edge. Under an RTL page, a flex row visually reverses its children while
          this transform keeps translating the same direction — the two fight and only
          one image ever lines up correctly. Pinning this strip to ltr keeps the layout
          and the transform in agreement regardless of the page's own direction. */}
      <div
        className="flex h-full transition-transform duration-300"
        style={{ transform: `translateX(-${idx * 100}%)`, direction: "ltr" }}
      >
        {all.map((src, i) => (
          <img
            key={i}
            src={resolveUrl(src)}
            alt={title}
            className={`w-full ${height} object-cover shrink-0`}
            onError={(e) => { e.target.src = fallback; }}
          />
        ))}
      </div>

      {savings > 0 && (
        <span className="absolute top-3 left-3 bg-[#FF383C] text-white text-xs font-bold px-2 py-1 rounded shadow">
          Save ${savings}
        </span>
      )}

      {all.length > 1 && (
        <>
          {showArrows && (
            <>
              <button
                onClick={goPrev}
                className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 text-white rounded-full w-6 h-6 flex items-center justify-center text-lg leading-none"
              >
                ‹
              </button>
              <button
                onClick={goNext}
                className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 text-white rounded-full w-6 h-6 flex items-center justify-center text-lg leading-none"
              >
                ›
              </button>
            </>
          )}
          <div className={`absolute flex gap-1 ${dotsClassName}`}>
            {all.map((_, i) => (
              <div key={i} className={`w-1.5 h-1.5 rounded-full ${i === idx ? "bg-white" : "bg-white/50"}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
