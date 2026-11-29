import React from 'react';
import HighlightText from "@/components/HighlightText";

// highlight: the search text — marked in the cabin type, deck and amenities
export default function MobileCabinCard({ item, onEdit, onDelete, highlight }) {
  const isStatusActive = item.status?.toLowerCase() === "active";

  return (
    <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 space-y-3">
      {/* Top Header Row: Cabin Type & Status Badge */}
      <div className="flex items-center justify-between">
        <span className="font-bold text-gray-900 text-base"><HighlightText text={item.cabin_type} query={highlight} /></span>
        <span
          className={`px-3.5 py-1.5 rounded-full text-xs font-bold ${
            isStatusActive ? "bg-[#DFFFF4] text-[#10B981]" : "bg-[#E8E8E8] text-[#3C3C3C]"
          }`}
        >
          {item.status}
        </span>
      </div>

      {/* Stacked Key-Value Rows */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between text-sm">
          <span className="text-[#8B8B8B] font-medium">Deck</span>
          <span className="text-gray-900 font-semibold"><HighlightText text={item.deck} query={highlight} /></span>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-[#8B8B8B] font-medium">Capacity</span>
          <span className="text-gray-900 font-semibold">{item.capacity} Guests</span>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-[#8B8B8B] font-medium">Amenities</span>
          <span className="text-gray-900 font-semibold"><HighlightText text={item.amenities || "—"} query={highlight} /></span>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-[#8B8B8B] font-medium">Price (From)</span>
          <span className="text-gray-900 font-bold">${item.baseprice}</span>
        </div>
      </div>

      {/* Actions Row */}
      <div className="flex items-center justify-center gap-4 pt-3 border-t border-gray-100">
        <button
          type="button"
          onClick={() => onEdit(item)}
          className="text-[#2563EB] font-semibold text-sm hover:underline cursor-pointer"
        >
          Edit
        </button>
        <span className="text-gray-300">|</span>
        <button
          type="button"
          onClick={() => onDelete(item.id)}
          className="text-[#EF4444] font-semibold text-sm hover:underline cursor-pointer"
        >
          Delete
        </button>
      </div>
    </div>
  );
}
