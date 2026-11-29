import { useState, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import DurationModal from "./DurationModal";
import SuccessPage from "./SuccessPage";
import MobileSettingsListCard from "@/components/mobile_screens/MobileSettingsListCard";

const BASE = import.meta.env.VITE_API_BASE_URL;

const api = {
  getAll: async () => {
    const res = await fetch(`${BASE}/durations`, { credentials: "include" });
    if (!res.ok) throw new Error("Failed to fetch durations");
    return res.json();
  },
  create: async (payload) => {
    const res = await fetch(`${BASE}/durations`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || "Failed to create"); }
    return res.json();
  },
  update: async (id, payload) => {
    const res = await fetch(`${BASE}/durations/${id}`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || "Failed to update"); }
    return res.json();
  },
};

const NAME_MIN = 3;
const NAME_MAX = 100;

function hasSequentialLetters(v) {
  const s = v.toLowerCase().replace(/[^a-z]/g, "");
  for (let i = 0; i <= s.length - 4; i++) {
    if (
      s.charCodeAt(i + 1) - s.charCodeAt(i) === 1 &&
      s.charCodeAt(i + 2) - s.charCodeAt(i + 1) === 1 &&
      s.charCodeAt(i + 3) - s.charCodeAt(i + 2) === 1
    ) return true;
  }
  return false;
}

function hasRepeatedChars(v) {
  return /(.)\1{2,}/i.test(v);
}

function validateName(v) {
  if (!v?.trim()) return "Display name is required";
  if (!/^[A-Za-z0-9 ]+$/.test(v)) return "Only letters, numbers and spaces are allowed";
  if (!/[A-Za-z]/.test(v)) return "Name must contain at least one letter";
  if (/^[0-9 ]+$/.test(v.trim())) return "Name cannot be numbers only";
  if (hasRepeatedChars(v)) return "Name cannot have 3 or more repeated characters";
  if (hasSequentialLetters(v)) return "Please enter a valid name (e.g. avoid abcdef)";
  if (v.trim().length < NAME_MIN) return `Name must be at least ${NAME_MIN} characters`;
  if (v.trim().length > NAME_MAX) return `Name must be at most ${NAME_MAX} characters`;
  return "";
}

function validateMinNights(v) {
  const n = parseInt(v, 10);
  if (v === "" || v === null || v === undefined) return "Min nights is required";
  if (isNaN(n) || !Number.isInteger(n)) return "Min nights must be a whole number";
  if (n < 0) return "Min nights must be at least 1";
  return "";
}

function validateMaxNights(minV, maxV) {
  const min = parseInt(minV, 10);
  const max = parseInt(maxV, 10);
  if (maxV === "" || maxV === null || maxV === undefined) return "Max nights is required";
  if (isNaN(max) || !Number.isInteger(max)) return "Max nights must be a whole number";
  if (!isNaN(min) && max <= min) return `Max nights must be greater than ${min}`;
  return "";
}

export default function DurationList({ onClose, onNext, onBack, isFirst }) {
  const [durations, setDurations]       = useState([]);
  const [loading, setLoading]           = useState(true);
  const [openForm, setOpenForm]         = useState(false);
  const [openSuccess, setOpenSuccess]   = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [editData, setEditData]         = useState(null);
  const [form, setForm]                 = useState({ name: "", minNights: "", maxNights: "", status: "Active" });
  const [nameError, setNameError]       = useState("");
  const [minError, setMinError]         = useState("");
  const [maxError, setMaxError]         = useState("");

  // Default duration categories — protected (no delete, no name edit)
  const DEFAULT_DURATIONS = [
    { name: "Short",  min_nights: 2,  max_nights: 3   },
    { name: "Medium", min_nights: 4,  max_nights: 7   },
    { name: "Long",   min_nights: 8,  max_nights: 365 },
  ];
  const DEFAULT_NAMES = new Set(DEFAULT_DURATIONS.map((d) => d.name.toLowerCase()));
  const isDefault = (item) => DEFAULT_NAMES.has((item.name || "").toLowerCase());

  const ensureDefaults = async (existingList) => {
    // Check ALL names (active + inactive) — don't recreate defaults that already exist
    const allNames = new Set(existingList.map((d) => d.name.toLowerCase()));
    for (const def of DEFAULT_DURATIONS) {
      if (!allNames.has(def.name.toLowerCase())) {
        try {
          await api.create({ category_name: def.name, min_nights: def.min_nights, max_nights: def.max_nights, is_active: true });
        } catch (_) { /* overlap — skip silently */ }
      }
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.getAll();
      const mapped = data
        .map((x) => ({
          id:        x.id,
          name:      x.category_name,
          minNights: x.min_nights,
          maxNights: x.max_nights,
          status:    x.is_active ? "Active" : "Inactive",
        }))
        .sort((a, b) => a.minNights - b.minNights);

      // Auto-create Short / Medium / Long defaults if they don't exist
      await ensureDefaults(mapped);

      // Re-fetch after ensuring defaults
      const refreshed = await api.getAll();
      setDurations(
        refreshed
          .map((x) => ({
            id:        x.id,
            name:      x.category_name,
            minNights: x.min_nights,
            maxNights: x.max_nights,
            status:    x.is_active ? "Active" : "Inactive",
          }))
          .sort((a, b) => a.minNights - b.minNights)
      );
    } catch (err) {
      alert("Failed to load durations.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Show ALL durations (active + inactive) so inactive ones remain visible
  const activeItems = durations;

  const handleDelete = async (item) => {
    if (isDefault(item)) {
      // Default durations cannot be deleted — reset to original values instead
      const def = DEFAULT_DURATIONS.find((d) => d.name.toLowerCase() === item.name.toLowerCase());
      if (!window.confirm(`Reset "${item.name}" to its default values?`)) return;
      try {
        await api.update(item.id, {
          category_name: def ? def.name : item.name,
          min_nights:    def ? def.min_nights : item.minNights,
          max_nights:    def ? def.max_nights : item.maxNights,
          is_active:     true,
        });
        await load();
      } catch (err) { alert(err.message || "Failed to reset."); }
      return;
    }
    if (!window.confirm(`Delete "${item.name}"? This action cannot be undone.`)) return;
    try {
      const res = await fetch(`${BASE}/durations/${item.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || "Failed to delete."); }
      await load();
    } catch (err) { alert(err.message || "Failed to delete."); }
  };

  const handleAdd = () => {
    setEditData(null);
    setForm({ name: "", minNights: "", maxNights: "", status: "Active" });
    setNameError(""); setMinError(""); setMaxError("");
    setOpenForm(true);
  };

  const handleEdit = (item) => {
    setEditData(item);
    setForm({ name: item.name, minNights: String(item.minNights), maxNights: String(item.maxNights), status: item.status });
    setNameError(""); setMinError(""); setMaxError("");
    setOpenForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ne = validateName(form.name);
    const me = validateMinNights(form.minNights);
    const xe = validateMaxNights(form.minNights, form.maxNights);
    setNameError(ne); setMinError(me); setMaxError(xe);
    if (ne || me || xe) return;

    // Check for overlapping nights range among active durations
    const newMin = parseInt(form.minNights, 10);
    const newMax = parseInt(form.maxNights, 10);
    const overlap = durations.find((d) => {
      if (editData && d.id === editData.id) return false; // skip self on edit
      if (d.status !== "Active") return false;
      // Strict overlap: boundary sharing (e.g. 4-7 and 7-14) is allowed
      return newMin < d.maxNights && d.minNights < newMax;
    });
    if (overlap) {
      setMinError(`Nights range overlaps existing category "${overlap.name}" (${overlap.minNights}–${overlap.maxNights} nights)`);
      return;
    }

    const payload = {
      category_name: form.name.trim(),
      min_nights: parseInt(form.minNights, 10),
      max_nights: parseInt(form.maxNights, 10),
      is_active: form.status === "Active",
    };

    try {
      if (editData) {
        await api.update(editData.id, payload);
        setSuccessMessage("Duration updated successfully.");
      } else {
        await api.create(payload);
        setSuccessMessage("Duration added successfully.");
      }
      await load();
      setOpenForm(false);
      setOpenSuccess(true);
    } catch (err) {
      alert(err.message || "An error occurred.");
    }
  };

  return (
    <div className="p-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
          <h3 className="font-semibold text-xl">Durations</h3>
          <button
            onClick={handleAdd}
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm cursor-pointer"
          >
            <Plus size={16} /> Add Duration Category
          </button>
        </div>

        <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
          {loading ? (
            <div className="py-12 text-center text-gray-400 text-sm">Loading...</div>
          ) : (
            <table className="w-full text-sm min-w-[550px]">
              <thead className="bg-gray-50">
                <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Nights Range</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeItems.length === 0 ? (
                  <tr><td colSpan={4} className="py-12 text-center text-gray-400">No durations found.</td></tr>
                ) : activeItems.map((item) => (
                  <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium">{item.name}</td>
                    <td className="px-4 py-3 text-gray-600">{item.minNights} - {item.maxNights} nights</td>
                    <td className="px-4 py-3">
                      <span className={`px-4 py-1.5 rounded-md text-xs font-semibold ${item.status === "Active" ? "bg-blue-600 text-white" : "bg-gray-300 text-gray-600"}`}>
                        {item.status === "Active" ? "Active" : "In active"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => handleEdit(item)} className="text-blue-600 hover:text-blue-800">
                          <FaRegEdit size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(item)}
                          className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-400 rounded p-1"
                          title={isDefault(item) ? "Reset to default" : "Delete"}
                        >
                          <Trash2 size={16} className="text-red-500" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="block md:hidden">
          {loading ? (
            <div className="py-12 text-center text-gray-400 text-sm">Loading...</div>
          ) : activeItems.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">No durations found.</div>
          ) : (
            activeItems.map((item) => (
              <MobileSettingsListCard
                key={item.id}
                title={item.name}
                secondaryLabel="Nights Range"
                secondaryValue={`${item.minNights} - ${item.maxNights} nights`}
                status={item.status === "Active" ? "Active" : "Inactive"}
                onEdit={() => handleEdit(item)}
                onDelete={() => handleDelete(item)}
                deleteTitle={isDefault(item) ? "Reset to default" : "Delete"}
              />
            ))
          )}
        </div>

      <div className="flex justify-end gap-4 mt-6">
        <button onClick={onBack} className="border border-[#2563EB] text-[#2563EB] px-4 py-2 rounded-lg text-sm">
          Back
        </button>
        <button onClick={onNext} className="bg-[#2563EB] text-white px-4 py-2 rounded-lg text-sm">
          Next
        </button>
      </div>

      <DurationModal
        open={openForm}
        onClose={() => setOpenForm(false)}
        editData={editData}
        isDefaultItem={editData ? isDefault(editData) : false}
        form={form}
        setForm={setForm}
        onSubmit={handleSubmit}
        nameError={nameError}
        minError={minError}
        maxError={maxError}
        onNameChange={(v) => { setForm((f) => ({ ...f, name: v })); setNameError(validateName(v)); }}
        onMinChange={(v) => { setForm((f) => ({ ...f, minNights: v })); setMinError(validateMinNights(v)); }}
        onMaxChange={(v, min) => { setForm((f) => ({ ...f, maxNights: v })); setMaxError(validateMaxNights(min, v)); }}
      />

      <SuccessPage
        open={openSuccess}
        onClose={() => setOpenSuccess(false)}
        title="Congratulations!"
        message={successMessage}
      />
    </div>
  );
}
