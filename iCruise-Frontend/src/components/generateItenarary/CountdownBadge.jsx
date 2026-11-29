import { Clock } from "lucide-react";

/**
 * Top-right "time remaining" indicator shown on every booking popup
 * from Phase 2 onward, aligned with the popup's close button.
 *
 * @param {Object} props
 * @param {number|null} props.remainingMs - milliseconds left, or null to hide
 * @param {string} [props.position] - positioning classes, defaults to aligning
 *   with a close button placed at top-3 right-3
 */
export default function CountdownBadge({ remainingMs, position = "top-3 right-12" }) {
  if (remainingMs == null) return null;

  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const ss = String(totalSec % 60).padStart(2, "0");
  const urgent = totalSec <= 60;

  return (
    <div className={`absolute ${position} z-30 flex items-center gap-1.5 text-[12px] font-bold ${
      urgent ? "text-red-300 animate-pulse" : "text-white"
    }`}>
      <Clock size={13} />
      <span>{mm}:{ss}</span>
    </div>
  );
}
