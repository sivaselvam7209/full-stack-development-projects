import HighlightText from "@/components/HighlightText";

// item: a /payments/reconciliation row (booking_reference, traveler_name, payment_method, transaction_reference, amount, booking_status, matched, match_note)
// statusText / statusClass: precomputed by the parent (statusLabel() + getStatusStyle())
// highlight: the search text — marked in the reference, user and transaction ID
export default function MobilePaymentCard({ item, statusText, statusClass, highlight }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-gray-800"><HighlightText text={item.booking_reference} query={highlight} /></span>
        <span className="text-sm font-bold text-gray-800">${item.amount.toFixed(2)}</span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">User Name</span>
        <span className="text-gray-700 text-right break-words min-w-0"><HighlightText text={item.traveler_name || "—"} query={highlight} /></span>
      </div>

      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="text-gray-500 font-medium shrink-0">Transaction ID</span>
        <span className="text-gray-700 font-mono text-xs text-right break-all min-w-0"><HighlightText text={item.transaction_reference || "—"} query={highlight} /></span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Status</span>
        <span className={`px-3 py-1 rounded-md text-xs font-medium ${statusClass}`}>
          {statusText}
        </span>
      </div>

      <div className="flex items-center justify-between text-sm" title={item.match_note}>
        <span className="text-gray-500 font-medium">Matched</span>
        <span className="font-medium text-gray-800">
          {statusText === "Success" ? (item.matched ? "Matched" : "Not yet") :
           statusText === "Pending" ? "Pending" :
           "Not yet"}
        </span>
      </div>
    </div>
  );
}
