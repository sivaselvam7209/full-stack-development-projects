import { MapPin, Clock, DollarSign, Trash2, Share2 } from "lucide-react";
import SailingDatesCell from "@/components/SailingDatesCell";
import { FaRegEdit } from "react-icons/fa";
import HighlightText from "@/components/HighlightText";
import PendingEditChip from "@/components/PendingEditChip";
import { formatDuration } from "@/components/generateItenarary/ETicket";

// item: raw cruise row (cruiseName, starting_point, Destination, Duration, base_price, Status, id)
// onEdit/onDelete: same handlers the desktop row's icons call — pass the item's id through
// onShare (admin only): opens the External Distribution popup for this row
// highlight: the listing search text — marked in the name and route
export default function MobileCruiseCard({ item, onEdit, onDelete, onShare, readOnly, highlight }) {
  const isActive = String(item.Status).toLowerCase() === "active";

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm mb-4 border border-gray-100 flex flex-col gap-4">
      <div className="flex justify-between items-start">
        <div className="min-w-0">
          <h3 className="font-semibold text-[#212832] text-base"><HighlightText text={item.cruiseName} query={highlight} /></h3>
          {item.pending_edit && <div className="mt-1"><PendingEditChip pending={item.pending_edit} /></div>}
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-medium ${
            isActive ? "bg-[#2563EB] text-white" : "bg-[#E8E8E8] text-[#3C3C3C]"
          }`}
        >
          {isActive ? "Active" : "Inactive"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#6B7280]">
        <div className="flex items-center gap-1.5">
          <MapPin size={14} className="text-gray-400" />
          <span>
            {item.starting_point && <><HighlightText text={item.starting_point} query={highlight} />{" → "}</>}
            <HighlightText text={item.Destination} query={highlight} />
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock size={14} className="text-gray-400" />
          <span>{formatDuration(item.Duration)}</span>
        </div>
        <div className="flex items-start gap-2 basis-full">
          <span className="text-gray-400 text-xs font-semibold mt-0.5">Sailing</span>
          <SailingDatesCell item={item} />
        </div>
        <div className="flex items-center gap-1.5">
          <DollarSign size={14} className="text-gray-400" />
          <span>{item.base_price ? `$${Number(item.base_price).toLocaleString()}` : "—"}</span>
        </div>
      </div>

      <div className="flex justify-end gap-4 mt-1 border-t border-gray-50 pt-3">
        {onShare && (
          <button
            onClick={() => onShare(item)}
            title="External distribution"
            aria-label={`Share ${item.cruiseName} with distribution agencies`}
            className="text-[#0F172A] p-2 rounded-full transition-colors cursor-pointer hover:bg-gray-50"
          >
            <Share2 size={18} />
          </button>
        )}
        <button
          onClick={() => !readOnly && onEdit(item.id)}
          disabled={readOnly}
          title={readOnly ? "Read-only: contact admin to enable access" : "Edit"}
          className={`text-[#0F172A] p-2 rounded-full transition-colors ${
            readOnly ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-gray-50"
          }`}
        >
          <FaRegEdit size={18} />
        </button>
        {onDelete && (
          <button
            onClick={() => !readOnly && onDelete(item.id)}
            disabled={readOnly}
            title={readOnly ? "Read-only: contact admin to enable access" : "Delete"}
            className={`text-red-500 p-2 rounded-full transition-colors ${
              readOnly ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-red-50"
            }`}
          >
            <Trash2 size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
