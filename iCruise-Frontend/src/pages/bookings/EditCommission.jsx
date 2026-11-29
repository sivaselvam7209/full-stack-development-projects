import React, { useEffect, useLayoutEffect, useState, useRef } from "react";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// FIX: FastAPI returns `detail` as a plain string for our own HTTPExceptions
// (e.g. the duplicate-rule check), but as an ARRAY of validation-error
// objects (e.g. { msg, loc, type }) for automatic 422 request-validation
// failures. `new Error(err.detail)` on an array silently stringifies it to
// "[object Object]" instead of showing the real message. This normalizes
// either shape into one readable string.
const extractErrorMessage = (err, fallback) => {
  const detail = err?.detail;
  if (!detail) return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => d?.msg || JSON.stringify(d)).join("; ") || fallback;
  }
  return fallback;
};

const EditCommission = ({ isOpen, onClose, onSuccess, rule }) => {
  const modalRef = useRef(null);
  const [commissionType, setCommissionType] = useState("percentage"); // "percentage" | "flat"
  const [percentage, setPercentage]       = useState("");
  const [flatAmount, setFlatAmount]       = useState("");
  const [pctError, setPctError]           = useState("");
  const [flatError, setFlatError]         = useState("");
  const [isActive, setIsActive]           = useState(true);
  const [error, setError]                 = useState("");
  const [saving, setSaving]               = useState(false);

  useEffect(() => {
    if (!isOpen || !rule) return;
    setCommissionType(rule.commission_type || "percentage");
    setPercentage(rule.commission_percentage ?? "");
    setFlatAmount(rule.flat_amount ?? "");
    setIsActive(!!rule.is_active);
    setError(""); setPctError(""); setFlatError("");
  }, [isOpen, rule]);

  // FIX: modal had no focus trap, so Tab escaped into the page behind the
  // overlay instead of staying inside the dialog. Focus the modal
  // container itself (not a form control) on open, so nothing is
  // pre-selected — the user's first Tab press is what lands on the first
  // enabled control (Partner Name / Cruise Name are disabled read-only
  // fields and excluded).
  useLayoutEffect(() => {
    if (!isOpen || !rule) return;
    modalRef.current?.focus();
  }, [isOpen, rule]);

  useEffect(() => {
    if (!isOpen || !rule || !modalRef.current) return;

    const node = modalRef.current;
    const handleKeyDown = (e) => {
      if (e.key !== "Tab") return;
      const focusables = Array.from(node.querySelectorAll(FOCUSABLE_SELECTOR));
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!node.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, rule]);

  if (!isOpen || !rule) return null;

  const validatePct = (v) => {
    const n = Number(v);
    if (!v && v !== 0) return "Required";
    if (isNaN(n) || n < 1 || n > 100) return "Must be 1–100";
    return "";
  };

  const validateFlat = (v) => {
    const n = Number(v);
    if (!v && v !== 0) return "Required";
    if (isNaN(n) || n <= 0) return "Must be > 0";
    return "";
  };

  const handleSave = async () => {
    setError("");
    if (commissionType === "percentage") {
      const e = validatePct(percentage);
      if (e) { setPctError(e); return; }
    } else {
      const e = validateFlat(flatAmount);
      if (e) { setFlatError(e); return; }
    }

    setSaving(true);
    try {
      const body = {
        rule_type: "Per Booking",   // the only rule: every booking of the cruise
        commission_type: commissionType,
        is_active: isActive,
        ...(commissionType === "percentage"
          ? { commission_percentage: Number(percentage) }
          : { commission_percentage: 0, flat_amount: Number(flatAmount) }),
      };
      const res = await fetch(`${BASE}/commissions/rules/${rule.id}`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(extractErrorMessage(err, "Failed to update commission rule"));
      }
      onSuccess();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 p-4">
      <div className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-2xl shadow-lg p-5 sm:p-6" ref={modalRef} tabIndex={-1}>

        <h2 className="text-xl font-semibold mb-6">Edit Commission Rule</h2>

        {/* Read-only partner + cruise */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-sm text-gray-600">Partner Name</label>
            <input type="text" value={rule.partner_name} disabled
              className="w-full mt-1 px-3 py-2 bg-gray-100 border rounded-lg text-sm" />
          </div>
          <div>
            <label className="text-sm text-gray-600">Cruise Name</label>
            <input type="text" value={rule.cruise_name || "All Cruises"} disabled
              className="w-full mt-1 px-3 py-2 bg-gray-100 border rounded-lg text-sm" />
          </div>
        </div>

        {/* The rule: Per Booking — the commission is charged on every booking
            of the cruise (the only rule type) */}
        <div className="mb-4">
          <label className="text-sm text-gray-600 block mb-2">Rule:</label>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="radiogroup" aria-label="Rule">
            <label className="flex items-center gap-2 text-sm font-medium text-[#141414]">
              <input type="radio" name="rule-per-booking" checked readOnly tabIndex={0} />
              Per Booking
            </label>
            <span className="text-xs text-gray-500">Charged on every booking of this cruise.</span>
          </div>
        </div>

        {/* Commission type toggle */}
        <div className="mb-4">
          <label className="text-sm text-gray-600 block mb-2">Commission Type:</label>
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="ctype-percentage" checked={commissionType === "percentage"}
                onChange={() => { setCommissionType("percentage"); setFlatError(""); }} tabIndex={0} />
              Percentage (%)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="ctype-flat" checked={commissionType === "flat"}
                onChange={() => { setCommissionType("flat"); setPctError(""); }} tabIndex={0} />
              Flat Amount ($)
            </label>
          </div>
        </div>

        {/* Value input */}
        {commissionType === "percentage" ? (
          <div className="mb-4">
            <label className="text-sm font-semibold text-gray-700 block mb-1">Commission Percentage</label>
            <div className="flex items-center gap-2">
              <input type="number" value={percentage} min={1} max={100}
                onChange={(e) => { setPercentage(e.target.value); setPctError(e.target.value === "" ? "" : validatePct(e.target.value)); }}
                className={`w-28 px-3 py-2 border rounded-lg text-sm ${pctError ? "border-red-400 bg-red-50" : "border-gray-300"}`} />
              <span className="text-sm text-gray-600">%</span>
            </div>
            {pctError && <p className="text-xs text-red-500 mt-1">{pctError}</p>}
          </div>
        ) : (
          <div className="mb-4">
            <label className="text-sm font-semibold text-gray-700 block mb-1">Flat Commission Amount</label>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">$</span>
              <input type="number" value={flatAmount} min={1}
                onChange={(e) => { setFlatAmount(e.target.value); setFlatError(e.target.value === "" ? "" : validateFlat(e.target.value)); }}
                className={`w-28 px-3 py-2 border rounded-lg text-sm ${flatError ? "border-red-400 bg-red-50" : "border-gray-300"}`} />
              <span className="text-xs text-gray-400">fixed per booking</span>
            </div>
            {flatError && <p className="text-xs text-red-500 mt-1">{flatError}</p>}
          </div>
        )}

        {/* Status */}
        <div className="mb-6">
          <label className="text-sm text-gray-600 block mb-2">Status:</label>
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isActive} onChange={() => setIsActive(true)} /> Active
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!isActive} onChange={() => setIsActive(false)} /> Inactive
            </label>
          </div>
        </div>

        {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

        <div className="flex justify-end gap-4">
          <button onClick={onClose}
            className="px-6 py-2 border border-blue-500 text-blue-500 rounded-lg hover:bg-blue-50">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60">
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditCommission;
