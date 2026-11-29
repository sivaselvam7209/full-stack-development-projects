import { useRef } from "react";
import { X } from "lucide-react";
import { CiImageOn } from "react-icons/ci";
import { FaStar } from "react-icons/fa6";

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

export default function TravelModal({
  open,
  onClose,
  form,
  setForm,
  onSubmit,
  editData,
  nameError,
  onNameChange,
  iconFile,
  setIconFile,
}) {
  const fileRef = useRef(null);
  if (!open) return null;

  const isValid = !nameError && form.name?.trim().length >= 3;

  const existingIconPath = form.existingIcon?.startsWith("/api/")
    ? form.existingIcon.slice(4)   // strip /api prefix for BASE_URL compatibility
    : form.existingIcon;
  const previewSrc = iconFile
    ? URL.createObjectURL(iconFile)
    : (existingIconPath?.startsWith("/uploads/") || form.existingIcon?.startsWith("/api/uploads/"))
    ? `${BASE_URL}${existingIconPath}`
    : null;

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
          {editData ? "Edit Travel Style" : "Add Travel Style"}
        </h2>

        <form onSubmit={onSubmit} className="space-y-5">
          {/* Row 1: Name + Icon upload */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Style Name */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Style Name <span className="text-red-500">*</span>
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
                placeholder="e.g. Adventure"
              />
              {nameError && <p className="text-red-500 text-xs mt-1">{nameError}</p>}
            </div>

            {/* Upload Icon (optional) */}
            <div>
              <label className="text-sm font-medium text-gray-700">
                Upload Icon <span className="text-gray-400 text-xs font-normal">(optional)</span>
              </label>
              <div
                onClick={() => fileRef.current?.click()}
                className="mt-1 w-full h-[42px] border border-gray-200 bg-gray-50 rounded-lg flex items-center gap-2 px-3 cursor-pointer hover:bg-gray-100 transition"
              >
                {previewSrc ? (
                  <img src={previewSrc} alt="icon preview" className="w-7 h-7 object-cover rounded" />
                ) : (
                  <FaStar className="text-gray-400" />
                )}
                <span className="text-xs text-gray-400 truncate">
                  {iconFile ? iconFile.name : previewSrc ? "Current icon" : "Click to upload"}
                </span>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files[0];
                  if (file) setIconFile(file);
                }}
              />
              {iconFile && (
                <button
                  type="button"
                  onClick={() => setIconFile(null)}
                  className="text-xs text-red-400 mt-1 hover:text-red-600"
                >
                  Remove selected file
                </button>
              )}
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
