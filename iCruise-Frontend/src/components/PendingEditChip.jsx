import { Hourglass } from "lucide-react";

// A partner's cruise with an edit request waiting for the admin — the listing
// keeps showing the current details until it's approved
export default function PendingEditChip({ pending }) {
  if (!pending) return null;
  const sent = pending.created_at
    ? new Date(pending.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })
    : "";
  return (
    <span
      title="Your changes show here once the admin approves them"
      className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200 whitespace-nowrap"
    >
      <Hourglass size={11} aria-hidden="true" />
      Edit pending approval{sent && ` · ${sent}`}
    </span>
  );
}
