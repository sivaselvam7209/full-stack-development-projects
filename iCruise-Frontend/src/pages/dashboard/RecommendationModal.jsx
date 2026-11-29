import { Dialog } from "@headlessui/react";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

const BASE = import.meta.env.VITE_API_BASE_URL;

const TAG_KEYS = [
  { key: "tag_featured",      label: "Featured",      desc: "Boost visibility across all sections" },
  { key: "tag_high_priority", label: "High Priority", desc: "Higher ranking in recommendation engine" },
  { key: "tag_promotional",   label: "Promotional",   desc: "Highlight in marketing campaigns" },
];

const SECTION_KEYS = [
  { key: "show_recommended", label: 'Show in "Recommended for you"' },
  { key: "show_similar",     label: 'Show in "Similar to your interests"' },
  { key: "show_trending",    label: 'Show in "Trending in your budget"' },
];

function CheckBox({ checked, onChange, label, desc }) {
  return (
    <button
      type="button"
      onClick={onChange}
      className="flex items-center gap-3 w-full text-left cursor-pointer group"
    >
      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-colors
        ${checked
          ? "bg-[#2563EB] border-[#2563EB]"
          : "bg-white border-gray-300 group-hover:border-[#2563EB]"}`}>
        {checked && (
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        )}
      </div>
      <span className="text-sm text-[#141414] select-none">
        {label}
        {desc && <span className="text-gray-400 ml-1 text-xs font-normal">— {desc}</span>}
      </span>
    </button>
  );
}

export default function RecommendationModal({ open, setOpen, item, onSaved }) {
  const [settings, setSettings] = useState({
    tag_featured:      false,
    tag_promotional:   false,
    tag_high_priority: false,
    show_recommended:  true,
    show_similar:      true,
    show_trending:     true,
  });
  const [status,  setStatus]  = useState("active");
  const [saving,  setSaving]  = useState(false);

  useEffect(() => {
    if (item) {
      setSettings({
        tag_featured:      item.tag_featured      ?? false,
        tag_promotional:   item.tag_promotional   ?? false,
        tag_high_priority: item.tag_high_priority ?? false,
        show_recommended:  item.show_recommended  ?? true,
        show_similar:      item.show_similar      ?? true,
        show_trending:     item.show_trending     ?? true,
      });
      setStatus(item.status || "active");
    }
  }, [item]);

  const toggle = (key) => setSettings(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSave = async () => {
    if (!item?.id) return;
    setSaving(true);
    try {
      const res = await fetch(`${BASE}/recommendations/cruises/${item.id}/settings`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, status }),
      });
      if (!res.ok) throw new Error("settings");
      if (onSaved) onSaved(item.id, { ...settings, status });
      setOpen(false);
    } catch {
      alert("Failed to save recommendation settings.");
    } finally {
      setSaving(false);
    }
  };

  const currentTags = TAG_KEYS.filter(t => settings[t.key]).map(t => t.label);

  return (
    <Dialog open={open} onClose={() => setOpen(false)} className="relative z-50">
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="bg-white w-full max-w-[500px] max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-8 shadow-xl relative">
          <button onClick={() => setOpen(false)} className="absolute right-6 top-6 cursor-pointer">
            <X size={18} />
          </button>

          <h2 className="text-[17px] font-semibold text-[#141414] mb-1">Edit Recommendation Settings</h2>
          <p className="text-sm text-gray-500 mb-1">Cruise name: <strong>{item?.cruiseName}</strong></p>
          {currentTags.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-3">
              {currentTags.map(tag => (
                <span key={tag} className={`text-xs px-2 py-0.5 rounded border font-medium
                  ${tag === "Featured"     ? "bg-yellow-100 text-yellow-700 border-yellow-300" :
                    tag === "Promotional"  ? "bg-pink-100   text-pink-700   border-pink-300"   :
                                            "bg-blue-100   text-blue-700   border-blue-300"}`}>
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div className="border-t border-gray-100 my-4" />

          {/* Cruise Status */}
          <p className="text-sm font-semibold text-[#141414] mb-2">Cruise Status:</p>
          <div className="flex gap-3 mb-5">
            <button
              type="button"
              onClick={() => setStatus("active")}
              className={`px-5 py-2 rounded-lg text-sm font-semibold border transition cursor-pointer
                ${status === "active"
                  ? "bg-[#2563EB] text-white border-[#2563EB]"
                  : "bg-white text-gray-500 border-gray-300 hover:border-[#2563EB] hover:text-[#2563EB]"}`}>
              Active
            </button>
            <button
              type="button"
              onClick={() => setStatus("inactive")}
              className={`px-5 py-2 rounded-lg text-sm font-semibold border transition cursor-pointer
                ${status === "inactive"
                  ? "bg-gray-700 text-white border-gray-700"
                  : "bg-white text-gray-500 border-gray-300 hover:border-gray-600 hover:text-gray-700"}`}>
              Inactive
            </button>
          </div>

          <div className="border-t border-gray-100 my-4" />

          {/* Tags */}
          <p className="text-sm font-semibold text-[#141414] mb-2">
            Tags <span className="font-normal text-gray-400">(Select one or more)</span>
          </p>
          <div className="flex flex-col gap-2 mb-5">
            {TAG_KEYS.map(({ key, label, desc }) => (
              <CheckBox key={key} checked={settings[key]} onChange={() => toggle(key)} label={label} desc={desc} />
            ))}
          </div>

          {/* Display Control */}
          <p className="text-sm font-semibold text-[#141414] mb-2">Display Control:</p>
          <div className="flex flex-col gap-2 mb-6">
            {SECTION_KEYS.map(({ key, label }) => (
              <CheckBox key={key} checked={settings[key]} onChange={() => toggle(key)} label={label} />
            ))}
          </div>

          <div className="border-t border-gray-100 mb-4" />

          <div className="flex justify-end gap-3">
            <button onClick={() => setOpen(false)}
              className="border border-gray-300 text-[#333] px-6 py-2 rounded-lg text-sm hover:bg-gray-50 transition cursor-pointer">
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving}
              className={`px-6 py-2 rounded-lg text-sm font-semibold text-white transition cursor-pointer
                ${saving ? "bg-blue-400 cursor-not-allowed" : "bg-[#2563EB] hover:bg-[#1a6fd4]"}`}>
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
