import { X } from "lucide-react";

export default function DurationModal({
  open,
  onClose,
  form,
  setForm,
  onSubmit,
  editData,
  isDefaultItem = false,   // Short / Medium / Long — name locked, no delete
  nameError,
  minError,
  maxError,
  onNameChange,
  onMinChange,
  onMaxChange,
}) {
  if (!open) return null;

  const isValid =
    !nameError && !minError && !maxError &&
    form.name?.trim() && form.minNights !== "" && form.maxNights !== "";

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl p-5 sm:p-8 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 cursor-pointer"
        >
          <X size={18} />
        </button>

        <h2 className="text-xl font-semibold mb-6">
          {editData ? "Edit Duration Category" : "Add Duration Category"}
        </h2>

        <form onSubmit={onSubmit} className="space-y-5">
          {/* Row 1: Display Name + Min Nights */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="text-sm font-medium text-gray-700">
                Display Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                readOnly={isDefaultItem}
                className={`w-full p-2.5 border rounded-lg mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  isDefaultItem
                    ? "border-gray-200 bg-gray-100 text-gray-500 cursor-not-allowed"
                    : nameError ? "border-red-400 bg-red-50" : "border-gray-200 bg-gray-50"
                }`}
                value={form.name}
                onChange={(e) =>
                  isDefaultItem ? null : onNameChange ? onNameChange(e.target.value) : setForm({ ...form, name: e.target.value })
                }
                placeholder="e.g. Short Trip"
              />
              {nameError && <p className="text-red-500 text-xs mt-1">{nameError}</p>}
              {isDefaultItem && (
                <p className="text-xs text-amber-500 mt-1">Default category — name cannot be changed.</p>
              )}
            </div>

            <div>
              <label className="text-sm font-medium text-gray-700">
                Min Nights <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                className={`w-full p-2.5 border rounded-lg mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  minError ? "border-red-400 bg-red-50" : "border-gray-200 bg-gray-50"
                }`}
                value={form.minNights}
                onChange={(e) =>
                  onMinChange ? onMinChange(e.target.value) : setForm({ ...form, minNights: e.target.value })
                }
                placeholder="e.g. 2"
              />
              {minError && <p className="text-red-500 text-xs mt-1">{minError}</p>}
            </div>
          </div>

          {/* Row 2: Max Nights (left half only) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="text-sm font-medium text-gray-700">
                Max Nights <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                className={`w-full p-2.5 border rounded-lg mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  maxError ? "border-red-400 bg-red-50" : "border-gray-200 bg-gray-50"
                }`}
                value={form.maxNights}
                onChange={(e) =>
                  onMaxChange ? onMaxChange(e.target.value, form.minNights) : setForm({ ...form, maxNights: e.target.value })
                }
                placeholder="e.g. 6"
              />
              {maxError && <p className="text-red-500 text-xs mt-1">{maxError}</p>}
            </div>
            <div />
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

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 border rounded-lg text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid}
              className={`px-5 py-2 rounded-lg text-sm text-white ${
                isValid
                  ? "bg-blue-600 hover:bg-blue-700 cursor-pointer"
                  : "bg-blue-300 cursor-not-allowed"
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
