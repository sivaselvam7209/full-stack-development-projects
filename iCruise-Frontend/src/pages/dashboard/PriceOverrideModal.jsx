import { Dialog } from "@headlessui/react";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import SuccessModal from "@/components/SuccessModal";

const BASE = import.meta.env.VITE_API_BASE_URL;
const MAX_OVERRIDE_DAYS = 365;

// Local date string (not toISOString, which shifts by timezone offset near midnight)
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// FastAPI returns `detail` as a plain string for our own HTTPExceptions, but as
// an ARRAY of validation-error objects for automatic 422s — stringifying the
// array directly (e.g. via `alert(err.detail)`) prints "[object Object]".
const extractErrorMessage = (err, fallback) => {
  const detail = err?.detail;
  if (!detail) return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => d?.msg || JSON.stringify(d)).join("; ") || fallback;
  }
  return fallback;
};

export default function PriceOverrideModal({ open, setOpen, item, onSaved, overrideEndpoint }) {
  const [increasePrice, setIncreasePrice] = useState("");
  const [decreasePrice, setDecreasePrice] = useState("");
  const [startDate, setStartDate]         = useState("");
  const [endDate, setEndDate]             = useState("");
  const [dateError, setDateError]         = useState("");
  const [formError, setFormError]         = useState("");
  const [saved, setSaved]                 = useState(false);
  const [saving, setSaving]               = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  // The form's values as of when it was (re)opened — compared against the
  // current values so Cancel/Save only appear once the admin actually
  // changes something; otherwise there's nothing to cancel or save.
  const [initialForm, setInitialForm]     = useState({ increasePrice: "", decreasePrice: "", startDate: "", endDate: "" });

  // Real-time: today or later only, end can't be before start, 365-day cap —
  // mirrors _validate_override_data() on the backend so the error never
  // surprises the admin only after they hit Save.
  const validateDates = (start, end) => {
    if (!start || !end) return "";
    const today = todayStr();
    if (start < today) return "Start date cannot be in the past.";
    if (end < start) return "End date must be on or after the start date.";
    const days = Math.round((new Date(end) - new Date(start)) / 86400000) + 1;
    if (days > MAX_OVERRIDE_DAYS) return `Override period cannot exceed ${MAX_OVERRIDE_DAYS} days.`;
    return "";
  };

  useEffect(() => {
    if (item) {
      // Reopening on a cruise that already has an override — prefill instead
      // of always showing a blank form, so the admin can see and adjust it.
      let initIncrease = "", initDecrease = "";
      if (item.overrideType && item.overrideAmount != null) {
        initIncrease = item.overrideType === "increase" ? String(item.overrideAmount) : "";
        initDecrease = item.overrideType === "decrease" ? String(item.overrideAmount) : "";
      }
      setIncreasePrice(initIncrease);
      setDecreasePrice(initDecrease);
      const prefillStart = item.startDate || "";
      const prefillEnd = item.endDate || "";
      setStartDate(prefillStart);
      setEndDate(prefillEnd);
      setDateError(prefillStart && prefillEnd ? validateDates(prefillStart, prefillEnd) : "");
      setFormError("");
      setSaved(false);
      setShowSuccessModal(false);
      setInitialForm({ increasePrice: initIncrease, decreasePrice: initDecrease, startDate: prefillStart, endDate: prefillEnd });
    }
  }, [item]);

  const hasChanges =
    increasePrice !== initialForm.increasePrice ||
    decreasePrice !== initialForm.decreasePrice ||
    startDate     !== initialForm.startDate ||
    endDate       !== initialForm.endDate;

  const handleClose = () => { setSaved(false); setOpen(false); };

  const handleStartDateChange = (value) => {
    setStartDate(value);
    setDateError(validateDates(value, endDate));
  };

  const handleEndDateChange = (value) => {
    setEndDate(value);
    setDateError(validateDates(startDate, value));
  };

  const handleSave = async () => {
    if (!item?.id) { setSaved(true); return; }
    setFormError("");
    if (!increasePrice && !decreasePrice) { setFormError("Enter an increase or decrease amount."); return; }
    if (!startDate || !endDate) { setFormError("Please set both start and end dates."); return; }
    const dErr = validateDates(startDate, endDate);
    if (dErr) { setDateError(dErr); return; }

    const override_type   = increasePrice ? "increase" : "decrease";
    const override_amount = parseFloat(increasePrice || decreasePrice);

    setSaving(true);
    try {
      const endpoint = overrideEndpoint
        ? overrideEndpoint(item)
        : `${BASE}/admin/price-overrides/${item.id}`;
      const res = await fetch(endpoint, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ override_type, override_amount, start_date: startDate, end_date: endDate }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFormError(extractErrorMessage(err, "Failed to save override."));
        setSaving(false);
        return;
      }
    } catch {
      setFormError("Server error. Please try again.");
      setSaving(false);
      return;
    }
    setSaving(false);
    setSaved(true);
    if (onSaved) onSaved();
  };

  // ── Saved / status view ─────────────────────────────────────────
  if (saved) {
    const overridePrice = increasePrice
      ? `+$${increasePrice}`
      : decreasePrice ? `-$${decreasePrice}` : "—";
    const overrideValid = startDate && endDate ? `${startDate} – ${endDate}` : "—";

    // Base price arrives pre-formatted (e.g. "$1,999") from the table row —
    // strip it back to a number so the resulting total can be computed here.
    const baseNum = Number(String(item?.basePrice ?? "").replace(/[^0-9.]/g, "")) || 0;
    const overrideNum = Number(increasePrice || decreasePrice || 0);
    const totalAfterOverride = increasePrice || decreasePrice
      ? Math.max(0, baseNum + (increasePrice ? overrideNum : -overrideNum))
      : baseNum;
    const totalAfterOverrideDisplay = `$${totalAfterOverride.toLocaleString()}`;

    return (
      <>
        <Dialog open={open && !showSuccessModal} onClose={handleClose} className="relative z-50">
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <Dialog.Panel className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-8 shadow-xl relative">
              <h2 className="text-xl font-semibold mb-8">Price Override Status</h2>
              <div className="space-y-5">
                {[
                  { label: "Cruise:",         value: item?.cruiseName ?? "" },
                  { label: "Base Price:",      value: item?.basePrice  ?? "—" },
                  { label: "Override Price:",  value: overridePrice },
                  { label: "Total Price:", value: totalAfterOverrideDisplay },
                  { label: "Validity Period:", value: overrideValid },
                ].map(({ label, value }) => (
                  <div key={label} className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-6">
                    <label className="sm:w-60 sm:shrink-0 font-medium text-sm sm:text-base">{label}</label>
                    <input value={value} readOnly className="w-full min-w-0 border rounded-lg p-2 bg-gray-50 text-gray-600 outline-none text-sm sm:text-base" />
                  </div>
                ))}
              </div>
              <div className="flex justify-end mt-8">
                <button
                  onClick={() => setShowSuccessModal(true)}
                  className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white px-8 py-2.5 rounded-lg text-sm cursor-pointer"
                >
                  Save
                </button>
              </div>
            </Dialog.Panel>
          </div>
        </Dialog>

        <SuccessModal
          open={showSuccessModal}
          setOpen={(val) => { setShowSuccessModal(val); if (!val) handleClose(); }}
          title="Price Override Updated!"
          message="The price override has been updated successfully."
          note="Check the Cruise Pricing Management table to review it."
          buttonText="Done"
        />
      </>
    );
  }

  // ── Edit view ────────────────────────────────────────────────────
  return (
    <Dialog open={open} onClose={handleClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-8 shadow-xl relative">
          <button onClick={handleClose} className="absolute right-4 top-4 sm:right-6 sm:top-6 p-2 -m-2 cursor-pointer"><X /></button>
          <h2 className="text-xl font-semibold mb-6">Set Temporary Price Override</h2>

          {/* Cruise + Base Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="text-sm font-medium">Cruise Name:</label>
              <input value={item?.cruiseName ?? ""} readOnly className="w-full border rounded-lg p-2 mt-1 bg-gray-50 text-sm" />
            </div>
            <div>
              <label className="text-sm font-medium">Base Price: <span className="text-gray-400 font-normal">(Read Only)</span></label>
              <input value={item?.basePrice ?? "—"} readOnly className="w-full border rounded-lg p-2 mt-1 bg-gray-50 text-sm" />
            </div>
          </div>

          {/* Override Price */}
          <div className="mb-4">
            <label className="text-sm font-medium">Override Price:</label>
            <div className="flex items-center gap-4 mt-2">
              <span className="text-green-600 font-semibold text-sm w-24 shrink-0">Increase (+):</span>
              <input placeholder="e.g. 50" value={increasePrice}
                onChange={e => { setIncreasePrice(e.target.value); setDecreasePrice(""); }}
                className="flex-1 min-w-0 sm:w-36 sm:flex-none border rounded-lg p-2 text-sm" />
            </div>
            <div className="flex items-center gap-4 mt-2">
              <span className="text-red-500 font-semibold text-sm w-24 shrink-0">Decrease (-):</span>
              <input placeholder="e.g. 50" value={decreasePrice}
                onChange={e => { setDecreasePrice(e.target.value); setIncreasePrice(""); }}
                className="flex-1 min-w-0 sm:w-36 sm:flex-none border rounded-lg p-2 text-sm" />
            </div>
          </div>

          {/* Validity Period */}
          <div className="mb-6">
            <label className="text-sm font-semibold">Validity Period:</label>
            <div className="flex flex-col sm:flex-row gap-4 mt-2">
              <div className="flex items-center gap-2 flex-1">
                <label className="text-sm shrink-0">Start:</label>
                <input type="date" value={startDate} min={todayStr()}
                  onChange={e => handleStartDateChange(e.target.value)}
                  className={`flex-1 border rounded-lg p-2 text-sm ${dateError ? "border-red-400" : ""}`} />
              </div>
              <div className="flex items-center gap-2 flex-1">
                <label className="text-sm shrink-0">End:</label>
                <input type="date" value={endDate} min={startDate || todayStr()}
                  onChange={e => handleEndDateChange(e.target.value)}
                  className={`flex-1 border rounded-lg p-2 text-sm ${dateError ? "border-red-400" : ""}`} />
              </div>
            </div>
            {dateError && <p className="text-xs text-red-500 mt-1.5">{dateError}</p>}
            {!dateError && <p className="text-xs text-gray-400 mt-1.5">Today or a future date only, up to {MAX_OVERRIDE_DAYS} days.</p>}
          </div>

          {formError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-300 text-red-600 text-sm rounded-lg">
              {formError}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            {hasChanges ? (
              <>
                <button onClick={handleClose} className="w-full sm:w-auto border px-6 py-2 rounded-lg text-sm cursor-pointer">Cancel</button>
                <button onClick={handleSave} disabled={saving || !!dateError}
                  className={`w-full sm:w-auto px-6 py-2 rounded-lg text-sm text-white cursor-pointer ${saving || dateError ? "bg-blue-400 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-700"}`}>
                  {saving ? "Saving..." : "Save"}
                </button>
              </>
            ) : (
              <button onClick={handleClose} className="w-full sm:w-auto border px-6 py-2 rounded-lg text-sm cursor-pointer">Close</button>
            )}
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
