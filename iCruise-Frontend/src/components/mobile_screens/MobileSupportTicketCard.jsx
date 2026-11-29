import icAction from "@/assets/ic_action.png";
import HighlightText from "@/components/HighlightText";

const statusColors = {
  open: { bg: "bg-[#DFFFF4]", text: "text-[#10B981]" },
  pending: { bg: "bg-[#FFEDD5]", text: "text-[#EA580C]" },
  resolved: { bg: "bg-[#E3F2FD]", text: "text-[#1565C0]" },
  escalated: { bg: "bg-[#FDE8E8]", text: "text-[#C62828]" },
};

// ticket: a row from /admin/support/tickets (ticket_id, user_name/customer_name/user, category/issue, status)
// displayName / statusLabel: precomputed by the parent (getDisplayName() / getStatusDisplay())
// highlight: the search text — marked in the ticket ID and name
export default function MobileSupportTicketCard({ ticket, displayName, statusLabel, onView, highlight }) {
  const status = ticket.status || "open";
  const sc = statusColors[status] || statusColors.open;

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-gray-800"><HighlightText text={ticket.ticket_id} query={highlight} /></span>
        <button
          onClick={() => onView && onView(ticket)}
          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[#dce8ff] transition-colors"
          title="View Ticket"
        >
          <img src={icAction} alt="View" className="w-[15px] h-[15px]" />
        </button>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">User</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={displayName} query={highlight} /></span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Issue</span>
        <span className="text-gray-700 text-right break-words min-w-0">{ticket.category || ticket.issue || "N/A"}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Status</span>
        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${sc.bg} ${sc.text}`}>
          {statusLabel}
        </span>
      </div>
    </div>
  );
}
