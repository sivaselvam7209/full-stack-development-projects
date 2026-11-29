import { useState, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import CruiseModal from "./CruiseModal";
import SuccessPage from "./SuccessPage";
import MobileSettingsListCard from "@/components/mobile_screens/MobileSettingsListCard";

const BASE = import.meta.env.VITE_API_BASE_URL;

const api = {
  getAll: async () => {
    const res = await fetch(`${BASE}/cruise-master`, { credentials: "include" });
    if (!res.ok) throw new Error("Failed to fetch cruise masters");
    const data = await res.json();
    return data.map((x) => ({
      id: x.id,
      name: x.cruise_name,
      listing_cruise_name: x.listing_cruise_name || null,
      label: x.display_name || x.cruise_name,
      code: x.cruise_code,
      status: x.status,
    }));
  },
  create: async (form) => {
    const res = await fetch(`${BASE}/cruise-master`, {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cruise_name: form.name,
        listing_cruise_name: form.listing_cruise_name || null,
        cruise_code: form.code,
        status: form.status,
      }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || "Failed to create"); }
    return res.json();
  },
  update: async (id, form) => {
    const res = await fetch(`${BASE}/cruise-master/${id}`, {
      method: "PUT", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cruise_name: form.name,
        listing_cruise_name: form.listing_cruise_name || null,
        cruise_code: form.code,
        status: form.status,
      }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || "Failed to update"); }
    return res.json();
  },
  delete: async (id) => {
    const res = await fetch(`${BASE}/cruise-master/${id}`, {
      method: "DELETE", credentials: "include",
    });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || "Failed to delete"); }
    return res.json().catch(() => ({}));
  },
};

export default function CruiseList({ onClose, onNext, onBack, isFirst }) {
  const [cruises, setCruises]         = useState([]);
  const [listingCruises, setListingCruises] = useState([]); // active cruises from main listings
  const [loading, setLoading]         = useState(true);
  const [openForm, setOpenForm]       = useState(false);
  const [openSuccess, setOpenSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [editData, setEditData]       = useState(null);
  const [form, setForm]               = useState({ name: "", listing_cruise_name: "", code: "", status: "Active" });
  const [nameError, setNameError]     = useState("");
  const [codeError, setCodeError]     = useState("");

  const load = async () => {
    setLoading(true);
    try { setCruises(await api.getAll()); }
    catch (err) { alert("Failed to load cruises."); console.error(err); }
    finally { setLoading(false); }
  };

  // Fetch active cruise LINES from main listing to populate the "Add Cruise" dropdown.
  // Groups by cruise line; if multiple cruises share the same line → shows "Line (CruiseName)".
  const loadListingCruises = async () => {
    try {
      const res = await fetch(`${BASE}/cruises/public`, { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();

      const genCode = (s) =>
        s.split(/\s+/).map((w) => w[0]).join("").toUpperCase().substring(0, 6) || s.substring(0, 4).toUpperCase();

      // Group active cruises by cruise_line
      const lineMap = new Map(); // cruiseLine → [cruiseName, ...]
      (Array.isArray(data) ? data : [])
        .filter((x) => (x.Status || x.status || "active").toLowerCase() === "active")
        .forEach((x) => {
          const line = (x.cruise_line || "").trim();
          const name = (x.name || "").trim();
          if (!line) return;
          if (!lineMap.has(line)) lineMap.set(line, []);
          if (name) lineMap.get(line).push(name);
        });

      // Build option list: one entry per cruise.
      // Format: "CruiseLine (CruiseName)" when they differ, else just "CruiseLine".
      const options = [];
      for (const [line, names] of lineMap) {
        for (const cruiseName of names) {
          const label = line.toLowerCase() === cruiseName.toLowerCase()
            ? line
            : `${line} (${cruiseName})`;
          // cruiseName MUST be included so the pair-filter works correctly
          options.push({ name: line, cruiseName, label, code: genCode(line) });
        }
      }
      setListingCruises(options);
    } catch (_) {}
  };

  // Exclude (cruise_line, listing_cruise_name) pairs already added to cruise_master.
  // Key format: "linename||cruisename" — same logic as destination (name+cruise_name pair).
  const existingPairs = new Set(
    cruises.map((x) => `${x.name.toLowerCase()}||${(x.listing_cruise_name || "").toLowerCase()}`)
  );
  const availableListingCruises = listingCruises.filter((lc) => {
    const pairKey = `${lc.name.toLowerCase()}||${(lc.cruiseName || "").toLowerCase()}`;
    const isAdded = existingPairs.has(pairKey);
    const isBeingEdited = editData &&
      editData.name.toLowerCase() === lc.name.toLowerCase() &&
      (editData.listing_cruise_name || "").toLowerCase() === (lc.cruiseName || "").toLowerCase();
    return !isAdded || isBeingEdited;
  });

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? This action cannot be undone.`)) return;
    try {
      await api.delete(item.id);
      await load();
    } catch (err) { alert(err.message || "Failed to delete."); }
  };

  useEffect(() => { load(); loadListingCruises(); }, []);

  const NAME_MIN = 3, NAME_MAX = 100, CODE_MIN = 2, CODE_MAX = 10;

  const hasSequentialLetters = (v) => {
    const s = v.toLowerCase().replace(/[^a-z]/g, "");
    for (let i = 0; i <= s.length - 4; i++) {
      if (
        s.charCodeAt(i + 1) - s.charCodeAt(i) === 1 &&
        s.charCodeAt(i + 2) - s.charCodeAt(i + 1) === 1 &&
        s.charCodeAt(i + 3) - s.charCodeAt(i + 2) === 1
      ) return true;
    }
    return false;
  };

  const hasRepeatedChars = (v) => /(.)\1{2,}/i.test(v);

  const validateName = (v) => {
    if (!v?.trim()) return "Cruise name is required";
    if (!/^[A-Za-z0-9 ]+$/.test(v)) return "Only letters, numbers and spaces are allowed";
    if (!/[A-Za-z]/.test(v)) return "Name must contain at least one letter";
    if (/^[0-9 ]+$/.test(v.trim())) return "Name cannot be numbers only";
    if (hasRepeatedChars(v)) return "Name cannot have 3 or more repeated characters";
    if (hasSequentialLetters(v)) return "Please enter a valid name (e.g. avoid abcdef)";
    if (v.trim().length < NAME_MIN) return `Name must be at least ${NAME_MIN} characters`;
    if (v.trim().length > NAME_MAX) return `Name must be at most ${NAME_MAX} characters`;
    return "";
  };

  const validateCode = (v) => {
    if (!v?.trim()) return "Cruise code is required";
    if (!/^[A-Za-z0-9\s-]+$/.test(v)) return "Only letters, numbers, spaces and hyphens are allowed";
    if (!/[A-Za-z]/.test(v)) return "Code must contain at least one letter";
    if (/^[0-9\s-]+$/.test(v.trim())) return "Code cannot be numbers only";
    if (hasRepeatedChars(v)) return "Code cannot have 3 or more repeated characters";
    if (hasSequentialLetters(v)) return "Please enter a valid code (e.g. avoid abcdef)";
    if (v.trim().length < CODE_MIN) return `Code must be at least ${CODE_MIN} characters`;
    if (v.trim().length > CODE_MAX) return `Code must be at most ${CODE_MAX} characters`;
    return "";
  };

  const handleAdd = () => {
    setEditData(null);
    setForm({ name: "", listing_cruise_name: "", code: "", status: "Active" });
    setNameError(""); setCodeError("");
    setOpenForm(true);
  };
  const handleEdit = async (item) => {
    // Fetch latest status from server — state may be stale after cascade
    let freshItem = item;
    try {
      const res = await fetch(`${BASE}/cruise-master/${item.id}`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        freshItem = { ...item, status: data.status || item.status };
      }
    } catch (_) {}
    setEditData(freshItem);
    setForm({ name: freshItem.name, listing_cruise_name: freshItem.listing_cruise_name || "", code: freshItem.code, status: freshItem.status });
    setNameError(""); setCodeError("");
    setOpenForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ne = validateName(form.name);
    const ce = validateCode(form.code);
    if (ne) { setNameError(ne); return; }
    if (ce) { setCodeError(ce); return; }
    try {
      if (editData) { await api.update(editData.id, form); setSuccessMessage("Cruise updated successfully."); }
      else          { await api.create(form);              setSuccessMessage("Cruise added successfully."); }
      await load();
      setOpenForm(false);
      setOpenSuccess(true);
    } catch (err) { alert(err.message || "An error occurred."); }
  };

  return (
    <div className="p-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
          <h3 className="font-semibold text-xl">Cruise Lines</h3>
          <button onClick={handleAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm">
            <Plus size={16} /> Add Cruise
          </button>
        </div>

        <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
          {loading ? (
            <div className="py-12 text-center text-gray-400 text-sm">Loading...</div>
          ) : (
            <table className="w-full text-sm min-w-[650px]">
              <thead className="bg-gray-50">
                <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
                  <th className="px-4 py-3">Cruise Name</th>
                  <th className="px-4 py-3">Cruise Code</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {cruises.length === 0 ? (
                  <tr><td colSpan={4} className="py-12 text-center text-gray-400">No cruise lines found.</td></tr>
                ) : cruises.map((item) => (
                  <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium">{item.label || item.name}</td>
                    <td className="px-4 py-3 text-gray-600">{item.code}</td>
                    <td className="px-4 py-3">
                      <span className={`px-4 py-1.5 rounded-md text-xs font-semibold ${item.status === "Active" ? "bg-blue-600 text-white" : "bg-gray-300 text-gray-600"}`}>
                        {item.status === "Active" ? "Active" : "In active"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => handleEdit(item)} className="text-blue-600 hover:text-blue-800"><FaRegEdit size={16} /></button>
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
          ) : cruises.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">No cruise lines found.</div>
          ) : (
            cruises.map((item) => (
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
        <button onClick={onBack} className="border border-[#2563EB] text-[#2563EB] px-4 py-2 rounded-lg text-sm">Back</button>
        <button onClick={onNext} className="bg-[#2563EB] text-white px-4 py-2 rounded-lg text-sm">Next</button>
      </div>

      <CruiseModal open={openForm} onClose={() => setOpenForm(false)}
        editData={editData} form={form} setForm={setForm} onSubmit={handleSubmit}
        nameError={nameError} codeError={codeError}
        listingCruises={availableListingCruises}
        onNameChange={(v) => { setForm({ ...form, name: v }); setNameError(validateName(v)); }}
        onCodeChange={(v) => { setForm({ ...form, code: v }); setCodeError(validateCode(v)); }}
        onCruiseSelect={(cruise) => {
          setForm((f) => ({ ...f, name: cruise.name, listing_cruise_name: cruise.cruiseName || "", code: cruise.code }));
          setNameError(""); setCodeError("");
        }}
      />
      <SuccessPage open={openSuccess} onClose={() => setOpenSuccess(false)} title="Congratulations!" message={successMessage} />
    </div>
  );
}
