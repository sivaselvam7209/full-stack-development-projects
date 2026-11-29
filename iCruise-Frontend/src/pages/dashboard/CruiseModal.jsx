import { X, ChevronDown } from "lucide-react";

export default function CruiseModals({
  open, onClose, form, setForm, onSubmit, editData,
  nameError, codeError, onNameChange, onCodeChange,
  listingCruises = [], onCruiseSelect,
}) {
  if (!open) return null;

  const isValid = !nameError && !codeError && form.name?.trim() && form.code?.trim() &&
                  (editData || form.name?.trim()); // block save if nothing selected from dropdown

  const handleCruiseSelect = (e) => {
    const selectedLabel = e.target.value;
    if (!selectedLabel) return;
    // Find the option by its display label; pass the stored cruise line name to parent
    const cruise = listingCruises.find((c) => (c.label || c.name) === selectedLabel);
    if (cruise && onCruiseSelect) {
      onCruiseSelect({ ...cruise, name: cruise.name }); // name = cruiseLine (stored value)
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-8 w-full max-w-xl shadow-xl relative">
        <button onClick={onClose} className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 cursor-pointer">
          <X size={18} />
        </button>

        <h2 className="text-xl font-semibold mb-6">{editData ? "Edit Cruise" : "Add Cruise"}</h2>

        <form onSubmit={onSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">

            {/* Cruise Name — dropdown from active listings */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Cruise Name <span className="text-red-500">*</span>
              </label>
              {editData ? (
                /* Editing — cruise line name is fixed, show as read-only */
                <input
                  type="text"
                  readOnly
                  value={form.name}
                  className="w-full p-2.5 border border-gray-200 rounded-lg mt-1 text-sm bg-gray-100 text-gray-500 cursor-not-allowed"
                />
              ) : (
                /* Adding — always dropdown from active cruise listings */
                <div className="relative mt-1">
                  <select
                    value={form.name ? (listingCruises.find(c => c.name === form.name)?.label || form.name) : ""}
                    onChange={handleCruiseSelect}
                    className={`w-full appearance-none p-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 pr-8 ${
                      nameError ? "border-red-400 bg-red-50" : "border-gray-200 bg-gray-50"
                    }`}
                  >
                    <option value="">Select a cruise line</option>
                    {listingCruises.map((c, i) => (
                      <option key={i} value={c.label || c.name}>{c.label || c.name}</option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2.5 text-gray-400">
                    <ChevronDown size={16} />
                  </div>
                </div>
              )}
              {nameError && <p className="text-red-500 text-xs mt-1">{nameError}</p>}
              {!editData && listingCruises.length === 0 && (
                <p className="text-xs text-amber-500 mt-1">All active cruise lines are already added.</p>
              )}
            </div>

            {/* Cruise Code — auto-filled, still editable */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Cruise Code <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                className={`w-full p-2.5 border rounded-lg mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  codeError ? "border-red-400 bg-red-50" : "border-gray-200 bg-gray-50"
                }`}
                value={form.code}
                onChange={(e) => onCodeChange ? onCodeChange(e.target.value) : setForm({ ...form, code: e.target.value })}
                placeholder="Auto-filled or enter manually"
              />
              {codeError && <p className="text-red-500 text-xs mt-1">{codeError}</p>}
            </div>
          </div>

          {/* Status */}
          <div className="flex items-center gap-6">
            <label className="text-sm font-medium text-gray-700 shrink-0">Status :</label>
            {[["Inactive", "Inactive"], ["Active", "Active"]].map(([val, label]) => (
              <label key={val} className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="radio" value={val} checked={form.status === val}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="accent-blue-600" />
                {label}
              </label>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-5 py-2 border rounded-lg text-sm cursor-pointer">Cancel</button>
            <button type="submit" disabled={!isValid}
              className={`px-5 py-2 rounded-lg text-sm text-white ${isValid ? "bg-blue-600 hover:bg-blue-700 cursor-pointer" : "bg-blue-300 cursor-not-allowed"}`}>
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
