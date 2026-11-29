import { useState } from "react";
import { X } from "lucide-react";

const COMMISSION_TYPES = ["Percentage", "Fixed Amount"];

// No /revenue-commission backend endpoint exists yet — this form is fully
// local/static. onSuccess receives the updated commission object so the
// parent page (Revenue.jsx) can patch its own static table state.
const EditCommission = ({ commission, onClose, onSuccess }) => {
  const [form, setForm] = useState({
    cruise_name:     commission?.cruise_name     ?? "",
    agent_name:      commission?.agent_name      ?? "",
    commission_type: commission?.commission_type ?? "Percentage",
    rate:            commission?.rate            ?? "",
    notes:           commission?.notes           ?? "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  if (!commission) return null;

  const set = (key) => (e) => setForm((p) => ({ ...p, [key]: e.target.value }));

  const handleSubmit = () => {
    if (!form.rate) { setError("Rate is required."); return; }
    setLoading(true);
    setError("");
    setTimeout(() => {
      onSuccess?.({
        cruise_name:     form.cruise_name,
        agent_name:      form.agent_name,
        commission_type: form.commission_type,
        rate:            parseFloat(form.rate),
        notes:           form.notes,
      });
      setLoading(false);
    }, 300);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div
        className="relative w-full max-w-lg rounded-2xl p-7 shadow-2xl text-white"
        style={{ background: "linear-gradient(135deg, #1a3a7c 0%, #1565c0 100%)" }}
      >
        <button onClick={onClose} className="absolute top-4 right-4 text-white/70 hover:text-white transition-colors">
          <X size={22} />
        </button>

        <h2 className="text-2xl font-bold mb-6">Edit Commission</h2>

        <div className="space-y-4">
          {[
            { label: "Cruise Name", key: "cruise_name", placeholder: "e.g. Luxury Nile Discovery" },
            { label: "Agent Name",  key: "agent_name",  placeholder: "Agent or travel partner name" },
            { label: "Rate (%/$)",  key: "rate",        placeholder: "0.00", type: "number" },
            { label: "Notes",       key: "notes",       placeholder: "Optional notes" },
          ].map(({ label, key, placeholder, type = "text" }) => (
            <div key={key}>
              <label className="text-xs text-blue-200 mb-1 block">{label}</label>
              <input
                type={type}
                value={form[key]}
                onChange={set(key)}
                placeholder={placeholder}
                className="w-full bg-white/10 border border-white/30 text-white placeholder-white/50 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/40"
              />
            </div>
          ))}
          <div>
            <label className="text-xs text-blue-200 mb-1 block">Commission Type</label>
            <select
              value={form.commission_type}
              onChange={set("commission_type")}
              className="w-full bg-white/10 border border-white/30 text-white rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/40"
            >
              {COMMISSION_TYPES.map((t) => (
                <option key={t} value={t} className="text-gray-800">{t}</option>
              ))}
            </select>
          </div>
          {error && <p className="text-red-300 text-xs">{error}</p>}
        </div>

        <div className="flex gap-3 mt-6">
          <button
            onClick={onClose}
            className="flex-1 border border-white/40 text-white text-sm font-medium py-2.5 rounded-xl hover:bg-white/10 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="flex-1 bg-blue-400 hover:bg-blue-300 disabled:opacity-60 text-white font-semibold text-sm py-2.5 rounded-xl transition-colors"
          >
            {loading ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditCommission;
