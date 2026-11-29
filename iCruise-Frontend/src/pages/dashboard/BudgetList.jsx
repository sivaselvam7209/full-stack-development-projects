import { useState, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import BudgetModal from "./BudgetModal";
import SuccessPage from "./SuccessPage";
import MobileSettingsListCard from "@/components/mobile_screens/MobileSettingsListCard";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

// ── Validation helpers ────────────────────────────────────────────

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
  if (!v?.trim()) return "Budget name is required";
  if (!/^[A-Za-z0-9 ]+$/.test(v)) return "Only letters, numbers and spaces are allowed";
  if (!/[A-Za-z]/.test(v)) return "Name must contain at least one letter";
  if (/^[0-9 ]+$/.test(v.trim())) return "Name cannot be numbers only";
  if (hasRepeatedChars(v)) return "Name cannot have 3 or more repeated characters";
  if (hasSequentialLetters(v)) return "Please enter a valid name (e.g. avoid abcdef)";
  if (v.trim().length < NAME_MIN) return `Name must be at least ${NAME_MIN} characters`;
  if (v.trim().length > NAME_MAX) return `Name must be at most ${NAME_MAX} characters`;
  return "";
}

// Currency symbols: $, €, £, ¥, ₹, ₩, ₪, ₺, ₫, ₴, ₦, ₨
const CURRENCY_PAT = String.raw`[\$€£¥₹₩₪₺₫₴₦₨]`;
const AMOUNT_PAT   = String.raw`\d[\d,]*`;
// Groups: (1) first currency, (2) first amount, (3) optional second currency, (4) second amount
const PRICE_RANGE_RE = new RegExp(
  `^(${CURRENCY_PAT})(${AMOUNT_PAT})\\s*-\\s*(${CURRENCY_PAT})?(${AMOUNT_PAT})$`
);
const MAX_PRICE = 99999;

function parseAmount(str) {
  return parseInt(str.replace(/,/g, ""), 10);
}

function validatePriceRange(v) {
  if (!v?.trim()) return "Price range is required";
  const match = v.trim().match(PRICE_RANGE_RE);
  if (!match)
    return "Use format like $300 - $400 or $300 - 400 with a currency symbol";
  const [, curr1, amt1, curr2, amt2] = match;
  if (curr2 && curr2 !== curr1)
    return `Both sides must use the same currency (you mixed ${curr1} and ${curr2})`;
  const from = parseAmount(amt1);
  const to   = parseAmount(amt2);
  if (from > MAX_PRICE || to > MAX_PRICE)
    return `Price values cannot exceed ${curr1}${MAX_PRICE.toLocaleString()} (cruise market limit)`;
  if (to <= from)
    return "The second value must be greater than the first";
  return "";
}

// ── Component ─────────────────────────────────────────────────────

export default function BudgetList({ onClose, onNext, onBack, isFirst }) {
  const [openForm, setOpenForm]         = useState(false);
  const [openSuccess, setOpenSuccess]   = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [budget, setBudget]             = useState([]);
  const [editData, setEditData]         = useState(null);
  const [loading, setLoading]           = useState(false);
  const [form, setForm]                 = useState({ name: "", code: "", status: "Active" });
  const [nameError, setNameError]       = useState("");
  const [codeError, setCodeError]       = useState("");

  useEffect(() => { fetchBudgetCategories(); }, []);

  const fetchBudgetCategories = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/budget_categories`, { credentials: "include" });
      if (!res.ok) { console.error("Failed to fetch budget categories"); return; }
      const data = await res.json();
      const parseMinPrice = (rangeStr) => {
        if (!rangeStr) return Infinity;
        const nums = rangeStr.replace(/,/g, "").match(/\d+(\.\d+)?/g);
        return nums ? parseFloat(nums[0]) : Infinity;
      };
      setBudget(
        data
          .map((item) => ({
            id:     item.id,
            name:   item.category_name,
            code:   item.range_price || "",
            status: item.status === "ACTIVE" ? "Active" : "Inactive",
          }))
          .sort((a, b) => parseMinPrice(a.code) - parseMinPrice(b.code))
      );
    } catch (err) {
      console.error("Fetch Budget error:", err);
    } finally {
      setLoading(false);
    }
  };

  // Show ALL budget categories (active + inactive) so inactive ones remain visible
  const activeItems = budget;

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? This action cannot be undone.`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/budget_categories/${item.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.detail || "Failed to delete."); }
      await fetchBudgetCategories();
    } catch (err) { alert(err.message || "Failed to delete."); }
  };

  const handleAdd = () => {
    setEditData(null);
    setForm({ name: "", code: "", status: "Active" });
    setNameError(""); setCodeError("");
    setOpenForm(true);
  };

  const handleEdit = (item) => {
    setEditData(item);
    setForm({ name: item.name, code: item.code, status: item.status });
    setNameError(""); setCodeError("");
    setOpenForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ne = validateName(form.name);
    const ce = validatePriceRange(form.code);
    setNameError(ne); setCodeError(ce);
    if (ne || ce) return;

    const url    = editData ? `${API_BASE_URL}/budget_categories/${editData.id}` : `${API_BASE_URL}/budget_categories`;
    const method = editData ? "PUT" : "POST";
    const payload = {
      category_name: form.name.trim(),
      range_price:   form.code.trim(),
      status:        form.status === "Active" ? "ACTIVE" : "INACTIVE",
    };

    try {
      const res = await fetch(url, {
        method, credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = d.detail || "An error occurred.";
        if (res.status === 409) {
          setNameError(msg);   // Show duplicate error under the name field
        } else {
          alert(msg);
        }
        return;
      }
      setSuccessMessage(editData ? "Budget updated successfully." : "Budget segment added successfully.");
      setOpenForm(false);
      setOpenSuccess(true);
      fetchBudgetCategories();
    } catch (err) {
      alert("Network error. Please try again.");
      console.error("Error:", err);
    }
  };

  return (
    <div className="p-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
          <h3 className="font-semibold text-xl">Budget Segments</h3>
          <button onClick={handleAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm cursor-pointer">
            <Plus size={16} /> Add Budget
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
                  <th className="px-4 py-3">Pricing Range</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeItems.length === 0 ? (
                  <tr><td colSpan={4} className="py-12 text-center text-gray-400">No budget categories found.</td></tr>
                ) : activeItems.map((item) => (
                  <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium">{item.name}</td>
                    <td className="px-4 py-3 text-gray-600">{item.code}</td>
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
          ) : activeItems.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">No budget categories found.</div>
          ) : (
            activeItems.map((item) => (
              <MobileSettingsListCard
                key={item.id}
                title={item.name}
                secondaryLabel="Pricing Range"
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

      <BudgetModal
        open={openForm}
        onClose={() => setOpenForm(false)}
        editData={editData}
        form={form}
        setForm={setForm}
        onSubmit={handleSubmit}
        nameError={nameError}
        codeError={codeError}
        onNameChange={(v) => {
          setForm((f) => ({ ...f, name: v }));
          let err = validateName(v);
          if (!err && v.trim()) {
            const duplicate = budget.find(
              (b) => b.name.toLowerCase() === v.trim().toLowerCase() &&
                     (!editData || b.id !== editData.id)
            );
            if (duplicate)
              err = `"${v.trim()}" already exists as a${duplicate.status === "Active" ? "n active" : "n inactive"} budget category.`;
          }
          setNameError(err);
        }}
        onCodeChange={(v) => { setForm((f) => ({ ...f, code: v })); setCodeError(validatePriceRange(v)); }}
      />

      <SuccessPage open={openSuccess} onClose={() => setOpenSuccess(false)} title="Congratulations!" message={successMessage} />
    </div>
  );
}
