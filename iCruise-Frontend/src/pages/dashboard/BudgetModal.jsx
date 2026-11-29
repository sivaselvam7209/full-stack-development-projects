import { X } from "lucide-react";

export default function BudgetModal({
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
}) {
  if (!open) return null;

  const isValid = !nameError && !codeError && form.name?.trim() && form.code?.trim();

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-8 w-full max-w-xl shadow-xl relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 cursor-pointer"
        >
          <X size={18} />
        </button>

        <h2 className="text-xl font-semibold mb-6">
          {editData ? "Edit Budget" : "Add Budget"}
        </h2>

        <form onSubmit={onSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Name */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                className={`w-full p-2.5 border rounded-lg mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  nameError ? "border-red-400 bg-red-50" : "border-gray-200 bg-gray-50"
                }`}
                value={form.name}
                onChange={(e) =>
                  onNameChange ? onNameChange(e.target.value) : setForm({ ...form, name: e.target.value })
                }
                placeholder="e.g. Budget"
              />
              {nameError && <p className="text-red-500 text-xs mt-1">{nameError}</p>}
            </div>

            {/* Price Range */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Price Range <span className="text-red-500">*</span>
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
                placeholder="e.g. $300 - $700"
              />
              {codeError && <p className="text-red-500 text-xs mt-1">{codeError}</p>}
            </div>
          </div>

          {/* Status inline */}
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
