import { useState, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import DestinationModal from "./DestinationModal";
import SuccessPage from "./SuccessPage";
import MobileSettingsListCard from "@/components/mobile_screens/MobileSettingsListCard";

const BASE = import.meta.env.VITE_API_BASE_URL;

const api = {
  getAll: async () => {
    const res = await fetch(`${BASE}/destinations/`, { credentials: "include" });
    if (!res.ok) throw new Error("Failed to fetch destinations");
    return res.json();
  },
  create: async (payload) => {
    const res = await fetch(`${BASE}/destinations/`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || "Failed to create"); }
    return res.json();
  },
  update: async (id, payload) => {
    const res = await fetch(`${BASE}/destinations/${id}`, {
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
const CODE_MIN = 2;
const CODE_MAX = 10;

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

export function validateName(v) {
  if (!v?.trim()) return "Destination name is required";
  // Allow letters, numbers, spaces, &, commas, hyphens, apostrophes, periods (common in place names)
  if (!/^[A-Za-z0-9 ,'.\-&]+$/.test(v)) return "Only letters, numbers, spaces and basic punctuation are allowed";
  if (!/[A-Za-z]/.test(v)) return "Name must contain at least one letter";
  if (/^[0-9 ]+$/.test(v.trim())) return "Name cannot be numbers only";
  if (hasRepeatedChars(v)) return "Name cannot have 3 or more repeated characters";
  if (hasSequentialLetters(v)) return "Please enter a valid name (e.g. avoid abcdef)";
  if (v.trim().length < NAME_MIN) return `Name must be at least ${NAME_MIN} characters`;
  if (v.trim().length > NAME_MAX) return `Name must be at most ${NAME_MAX} characters`;
  return "";
}

export function validateCode(v) {
  if (!v?.trim()) return "Destination code is required";
  if (!/^[A-Za-z0-9\s-]+$/.test(v)) return "Only letters, numbers, spaces and hyphens are allowed";
  if (!/[A-Za-z]/.test(v)) return "Code must contain at least one letter";
  if (/^[0-9\s-]+$/.test(v.trim())) return "Code cannot be numbers only";
  if (hasRepeatedChars(v)) return "Code cannot have 3 or more repeated characters";
  if (hasSequentialLetters(v)) return "Please enter a valid code (e.g. avoid abcdef)";
  if (v.trim().length < CODE_MIN) return `Code must be at least ${CODE_MIN} characters`;
  if (v.trim().length > CODE_MAX) return `Code must be at most ${CODE_MAX} characters`;
  return "";
}

// Auto-generate a code from destination name (e.g. "Nile Cruise" → "NC", "Aswan, Egypt" → "AE")
function generateCode(name) {
  const words = name.trim().replace(/[,.\-']/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].substring(0, 4).toUpperCase();
  return words.map((w) => w[0]).join("").substring(0, 4).toUpperCase();
}

export default function DestinationList({ onClose, onNext, onBack, isFirst }) {
  const [destinations, setDestinations]   = useState([]);
  const [loading, setLoading]             = useState(true);
  const [openForm, setOpenForm]           = useState(false);
  const [openSuccess, setOpenSuccess]     = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [editData, setEditData]           = useState(null);
  const [form, setForm]                   = useState({ name: "", cruise_name: "", code: "", status: "Active" });
  const [nameError, setNameError]         = useState("");
  const [codeError, setCodeError]         = useState("");

  // Unique destinations from active cruise listings (for dropdown when adding)
  const [cruiseDestOptions, setCruiseDestOptions] = useState([]);

  const load = async () => {
    setLoading(true);
    try {
      const [destData, cruiseData] = await Promise.all([
        api.getAll(),
        fetch(`${BASE}/admin/cruises`, { credentials: "include" })
          .then((r) => r.ok ? r.json() : []).catch(() => []),
      ]);

      const mapped = destData.map((x) => ({
        id:          x.id,
        name:        x.name,
        cruise_name: x.cruise_name || null,
        code:        x.code || "",
        status:      x.is_active ? "Active" : "Inactive",
        // display label shown in the table: "maxico (american cruise)" or just "maxico"
        label: x.cruise_name ? `${x.name} (${x.cruise_name})` : x.name,
      }));
      setDestinations(mapped);

      // Build destination options from ACTIVE cruise listings whose (name, cruise_name)
      // pair does not yet exist in STP.
      const destToCruises = new Map(); // destName → Set of cruise names
      (Array.isArray(cruiseData) ? cruiseData : [])
        .filter((c) => String(c.Status).toLowerCase() === "active" && c.Destination?.trim())
        .forEach((c) => {
          const dest = c.Destination.trim();
          const cName = (c.cruiseName || c.cruise_name || c.name || "").trim();
          if (!destToCruises.has(dest)) destToCruises.set(dest, new Set());
          if (cName) destToCruises.get(dest).add(cName);
        });

      const uniqueCruiseDests = [];
      for (const [dest, cruiseNames] of destToCruises) {
        const names = [...cruiseNames];
        // Check if THIS specific (dest, cruiseName) combo is already in STP
        for (const cruiseName of names) {
          const alreadyAdded = mapped.some(
            (d) => d.name.toLowerCase() === dest.toLowerCase() &&
                   (d.cruise_name || "").toLowerCase() === cruiseName.toLowerCase()
          );
          if (alreadyAdded) continue;
          const label = names.length <= 1 ? dest : `${dest} (${cruiseName})`;
          // { name=destName, cruiseName=cruiseName, label=display, code }
          uniqueCruiseDests.push({ name: dest, cruiseName, label, code: generateCode(dest) });
        }
      }

      setCruiseDestOptions(uniqueCruiseDests);
    } catch (err) {
      alert("Failed to load destinations.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Show ALL destinations (active + inactive)
  const allItems = destinations;

  // Format rules, then: no other destination on the list (active or inactive,
  // any letter case) may already use the code. Deleted ones free their code.
  const checkCode = (value, selfId = editData?.id) => {
    const err = validateCode(value);
    if (err) return err;
    const wanted = value.trim().toLowerCase();
    const owner = destinations.find((d) => d.id !== selfId && (d.code || "").trim().toLowerCase() === wanted);
    return owner ? `Code "${value.trim()}" is already used by ${owner.label}` : "";
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? This action cannot be undone.`)) return;
    try {
      const res = await fetch(`${BASE}/destinations/${item.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || "Failed to delete."); }
      await load();
    } catch (err) { alert(err.message || "Failed to delete."); }
  };

  const handleAdd = () => {
    setEditData(null);
    setForm({ name: "", cruise_name: "", code: "", status: "Active" });
    setNameError(""); setCodeError("");
    setOpenForm(true);
  };

  const handleEdit = async (item) => {
    // Always fetch the latest status from server — React state may be stale
    // (e.g., destination was auto-deactivated by the cascade when cruise went inactive)
    let freshItem = item;
    try {
      const res = await fetch(`${BASE}/destinations/${item.id}`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        freshItem = {
          ...item,
          status: data.is_active ? "Active" : "Inactive",
          name:   data.name   || item.name,
          code:   data.code   || item.code,
        };
      }
    } catch (_) { /* use cached item on network error */ }

    setEditData(freshItem);
    setForm({ name: freshItem.name, cruise_name: freshItem.cruise_name || "", code: freshItem.code, status: freshItem.status });
    setNameError(""); setCodeError("");
    setOpenForm(true);
  };

  // Called with { name: destName, cruiseName: cruiseName } from dropdown selection
  const handleCruiseSelect = (destName, cruiseName) => {
    const code = generateCode(destName);
    setForm((f) => ({ ...f, name: destName, cruise_name: cruiseName || "", code }));
    setNameError(validateName(destName));
    setCodeError(checkCode(code));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ne = validateName(form.name);
    const ce = checkCode(form.code);
    if (ne) { setNameError(ne); return; }
    if (ce) { setCodeError(ce); return; }

    const payload = {
      name:        form.name.trim(),
      cruise_name: form.cruise_name?.trim() || null,
      code:        form.code.trim(),
      is_active:   form.status === "Active",
    };

    try {
      if (editData) {
        await api.update(editData.id, payload);
        setSuccessMessage("Destination updated successfully.");
      } else {
        await api.create(payload);
        setSuccessMessage("Destination added successfully.");
      }
      await load();
      setOpenForm(false);
      setOpenSuccess(true);
    } catch (err) {
      // Reload list so any server-side status changes are reflected in UI
      await load();
      // A code taken in the meantime shows under the Code field, like the live check
      if (/code/i.test(err.message || "")) setCodeError(err.message);
      else alert(err.message || "An error occurred.");
    }
  };

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
        <h3 className="font-semibold text-xl">Destinations</h3>
        <button onClick={handleAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm cursor-pointer">
          <Plus size={16} /> Add Destination
        </button>
      </div>

      <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
        {loading ? (
          <div className="py-12 text-center text-gray-400 text-sm">Loading...</div>
        ) : (
          <table className="w-full text-sm min-w-[550px]">
            <thead className="bg-gray-50">
              <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
                <th className="px-4 py-3">Destination Name</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {allItems.length === 0 ? (
                <tr><td colSpan={4} className="py-12 text-center text-gray-400">No destinations found.</td></tr>
              ) : allItems.map((item) => (
                <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-medium">{item.label || item.name}</td>
                  <td className="px-4 py-3 text-gray-600">{item.code}</td>
                  <td className="px-4 py-3">
                    <span className={`px-4 py-1.5 rounded-md text-xs font-semibold ${
                      item.status === "Active" ? "bg-blue-600 text-white" : "bg-gray-300 text-gray-600"
                    }`}>
                      {item.status === "Active" ? "Active" : "In active"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <button onClick={() => handleEdit(item)} className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 rounded p-1">
                        <FaRegEdit size={16} className="text-[#0F172A]" />
                      </button>
                      <button onClick={() => handleDelete(item)} className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-400 rounded p-1" title="Delete">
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
        ) : allItems.length === 0 ? (
          <div className="py-12 text-center text-gray-400 text-sm">No destinations found.</div>
        ) : (
          allItems.map((item) => (
            <MobileSettingsListCard
              key={item.id}
              title={item.label || item.name}
              secondaryLabel="Code"
              secondaryValue={item.code}
              status={item.status === "Active" ? "Active" : "Inactive"}
              onEdit={() => handleEdit(item)}
              onDelete={() => handleDelete(item)}
              deleteTitle="Delete"
            />
          ))
        )}
      </div>

      <div className="flex justify-end gap-4 mt-6">
        <button onClick={onBack} className="border border-[#2563EB] text-[#2563EB] px-4 py-2 rounded-lg text-sm cursor-pointer">Back</button>
        <button onClick={onNext} className="bg-[#2563EB] text-white px-4 py-2 rounded-lg text-sm cursor-pointer">Next</button>
      </div>

      <DestinationModal
        open={openForm}
        onClose={() => setOpenForm(false)}
        editData={editData}
        form={form}
        setForm={setForm}
        onSubmit={handleSubmit}
        nameError={nameError}
        codeError={codeError}
        cruiseOptions={cruiseDestOptions}
        onCruiseSelect={(destName, cruiseName) => handleCruiseSelect(destName, cruiseName)}
        onNameChange={(v) => { setForm((f) => ({ ...f, name: v })); setNameError(validateName(v)); }}
        onCodeChange={(v) => { setForm((f) => ({ ...f, code: v })); setCodeError(checkCode(v)); }}
      />
      <SuccessPage open={openSuccess} onClose={() => setOpenSuccess(false)} title="Congratulations!" message={successMessage} />
    </div>
  );
}
