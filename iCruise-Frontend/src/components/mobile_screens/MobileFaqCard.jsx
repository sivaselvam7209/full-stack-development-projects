import { FaRegEdit } from "react-icons/fa";
import { Trash2 } from "lucide-react";
import HighlightText from "@/components/HighlightText";

// faq: a row from /admin/support/faqs (faq_id, category, question, status)
// highlight: the question search — marked in the question
export default function MobileFaqCard({ faq, onView, onEdit, onDelete, highlight }) {
  const isActive = faq.status === "Active";

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-2.5 mb-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-gray-800">{faq.faq_id}</span>
        <span className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium ${isActive ? "bg-[#DFFFF4] text-[#10B981]" : "bg-gray-100 text-gray-500"}`}>
          {faq.status}
        </span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500 font-medium">Category</span>
        <span className="text-gray-700">{faq.category}</span>
      </div>

      <p className="text-sm text-gray-700 line-clamp-2"><HighlightText text={faq.question} query={highlight} /></p>

      <div className="flex items-center justify-end gap-2 pt-1 border-t border-gray-50">
        <button onClick={() => onEdit(faq)} title="Edit FAQ" className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[#dce8ff] transition-colors text-gray-500 hover:text-[#2563EB]">
          <FaRegEdit size={16} />
        </button>
        <button onClick={() => onDelete(faq)} title="Delete FAQ" className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-red-50 transition-colors text-red-500">
          <Trash2 size={16} />
        </button>
        <button onClick={() => onView(faq)} className="ml-auto px-3 py-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 transition-colors text-xs font-semibold">
          View
        </button>
      </div>
    </div>
  );
}
