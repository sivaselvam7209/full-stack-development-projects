import { X, ChevronDown } from "lucide-react";

export default function DestinationModal({
  open,
  onClose,
  form,
  setForm,
  onSubmit,
  editData,
  nameError,
  codeError,
  onNameChange,
  onCodeChange,
  cruiseOptions = [],   // unique active cruise destinations not yet added
  onCruiseSelect,       // called when a cruise destination is picked from dropdown
}) {
  if (!open) return null;

  const hasOptions = cruiseOptions.length > 0;
  // When adding: must select from dropdown (name required). When editing: name is pre-filled.
  const isValid = !nameError && !codeError && form.name?.trim() && form.code?.trim() &&
                  (editData || form.name?.trim()); // block save if nothing selected from dropdown

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-8 w-full max-w-xl shadow-xl relative">
        <button onClick={onClose} className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 cursor-pointer">
          <X size={18} />
        </button>

        <h2 className="text-xl font-semibold mb-6">
          {editData ? "Edit Destination" : "Add Destination"}
        </h2>

        <form onSubmit={onSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">

            {/* Destination Name — dropdown (from cruise listings) when adding, text when editing */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Destination Name <span className="text-red-500">*</span>
              </label>

              {editData ? (
                /* Editing — destination name is fixed, show as read-only */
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
                    value={form.name}
                    onChange={(e) => {
                      const val = e.target.value; // this is the dest.name (actual destination)
                      if (!val) return;
                      // Find the selected option to get both name and cruiseName
                      const opt = cruiseOptions.find((d) => (d.name || d) === val);
                      if (onCruiseSelect) onCruiseSelect(val, opt?.cruiseName || null);
                    }}
                    className={`w-full appearance-none border rounded-lg p-2.5 pr-9 text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                      nameError ? "border-red-400 bg-red-50" : "border-gray-200"
                    }`}
                  >
                    <option value="">Select from cruise listings…</option>
                    {cruiseOptions.map((dest, i) => (
                      <option key={i} value={dest.name || dest}>
                        {dest.label || dest}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-gray-400">
                    <ChevronDown size={16} />
                  </div>
                </div>
              )}
              {nameError && <p className="text-red-500 text-xs mt-1">{nameError}</p>}
              {!editData && !hasOptions && (
                <p className="text-xs text-amber-500 mt-1">All active cruise destinations are already added.</p>
              )}
              {!editData && hasOptions && (
                <p className="text-xs text-gray-400 mt-1">Options from your active cruise listings</p>
              )}
            </div>

            {/* Destination Code */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Destination Code <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                className={`w-full p-2.5 border rounded-lg mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  codeError ? "border-red-400 bg-red-50" : "border-gray-200 bg-gray-50"
                }`}
                value={form.code}
                onChange={(e) =>
                  onCodeChange ? onCodeChange(e.target.value) : setForm({ ...form, code: e.target.value })
                }
                placeholder="e.g. NILE"
              />
              {codeError && <p className="text-red-500 text-xs mt-1">{codeError}</p>}
              {hasOptions && form.code && !codeError && <p className="text-xs text-gray-400 mt-1">Auto-generated — you can edit this</p>}
            </div>
          </div>

          {/* Status */}
          <div className="flex items-center gap-6">
            <label className="text-sm font-medium text-gray-700 shrink-0">Status :</label>
            {[["Inactive", "Inactive"], ["Active", "Active"]].map(([val, label]) => (
              <label key={val} className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  value={val}
                  checked={form.status === val}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="accent-blue-600"
                />
                {label}
              </label>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-5 py-2 border rounded-lg text-sm cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid}
              className={`px-5 py-2 rounded-lg text-sm text-white ${
                isValid ? "bg-blue-600 hover:bg-blue-700 cursor-pointer" : "bg-blue-300 cursor-not-allowed"
              }`}
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
