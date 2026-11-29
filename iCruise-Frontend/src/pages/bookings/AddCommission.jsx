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

// When onCommissionData is provided, we are in "callback mode" (used from the
// admin approval flow) — instead of POSTing directly, we hand the filled-in
// commission details back to the caller (partner/cruise are locked/read-only).
const AddCommission = ({ isOpen, onClose, onSuccess, lockedPartnerId, lockedPartnerName, lockedCruiseName, onCommissionData, existingRules = [] }) => {
  const isCallbackMode = typeof onCommissionData === "function";
  const modalRef = useRef(null);
  const [partners, setPartners] = useState([]);
  const [cruises, setCruises] = useState([]);
  const [commissionType, setCommissionType] = useState("percentage");
  const [partnerId, setPartnerId] = useState("");
  const [cruiseId, setCruiseId] = useState("");
  const [percentage, setPercentage] = useState("");
  const [flatAmount, setFlatAmount] = useState("");
  const [pctError, setPctError] = useState("");
  const [flatError, setFlatError] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCommissionType("percentage");
    setPartnerId(lockedPartnerId || "");
    setCruiseId("");
    setPercentage("");
    setFlatAmount("");
    setPctError("");
    setFlatError("");
    setIsActive(true);
    setError("");

    // In callback mode we don't need to fetch partners/cruises — they are locked
    if (!isCallbackMode) {
      fetch(`${BASE}/admin/partners`, { credentials: "include" })
        .then((r) => r.json())
        .then((data) => setPartners(Array.isArray(data) ? data : []))
        .catch(() => setPartners([]));

      fetch(`${BASE}/admin/cruises`, { credentials: "include" })
        .then((r) => r.json())
        .then((data) => setCruises(Array.isArray(data) ? data : []))
        .catch(() => setCruises([]));
    }
  }, [isOpen]);

  // A partner only owns certain cruises — when the partner changes, clear any
  // previously chosen cruise so a mismatched pairing can't be submitted.
  useEffect(() => {
    if (isCallbackMode) return;
    setCruiseId("");
  }, [partnerId, isCallbackMode]);

  // FIX: modal had no focus trap, so Tab escaped into the page behind the
  // overlay instead of staying inside the dialog. Focus the modal container
  // itself (not a form control) on open.
  useLayoutEffect(() => {
    if (!isOpen) return;
    modalRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !modalRef.current) return;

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
        // Focus somehow left the modal — pull it back in.
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen]);

  if (!isOpen) return null;

  // Only the selected partner's own cruises are selectable (Cruise.partner_id ==
  // the partner's User id, exposed as PartnerResponse.user_id).
  const selectedPartner = partners.find((p) => String(p.id) === String(partnerId));
  const partnerCruises = selectedPartner
    ? cruises.filter((c) => c.partner_id === selectedPartner.user_id)
    : [];

  // Real-time duplicate guard: one rule per partner and cruise
  const isDuplicate = !isCallbackMode && Boolean(partnerId && cruiseId) && existingRules.some(
    (r) => r.partner_id === Number(partnerId) && r.cruise_id === Number(cruiseId)
  );
  const duplicateMsg = "A commission rule already exists for this partner and cruise.";

  const validatePct  = (v) => { const n = Number(v); return (!v || isNaN(n) || n < 1 || n > 100) ? "Must be 1–100" : ""; };
  const validateFlat = (v) => { const n = Number(v); return (!v || isNaN(n) || n <= 0) ? "Must be > 0" : ""; };

  const handleSave = async () => {
    setError("");
    // In callback mode, partner and cruise are locked — skip their validation
    if (!isCallbackMode) {
      if (!partnerId) return setError("Please select a partner.");
      if (!cruiseId) return setError("Please select a cruise.");
      if (isDuplicate) return setError(duplicateMsg);
    }
    if (commissionType === "percentage") {
      const e = validatePct(percentage); if (e) { setPctError(e); return; }
    } else {
      const e = validateFlat(flatAmount); if (e) { setFlatError(e); return; }
    }

    const commissionDetails = {
      rule_type: "Per Booking",   // the only rule: every booking of the cruise
      commission_type: commissionType,
      is_active: isActive,
      ...(commissionType === "percentage"
        ? { commission_percentage: Number(percentage) }
        : { commission_percentage: 0, flat_amount: Number(flatAmount) }),
    };

    // Callback mode: pass commission details to parent (approval flow)
    if (isCallbackMode) {
      onCommissionData(commissionDetails);
      return;
    }

    // Normal mode: call the API directly (Revenue page commission management)
    setSaving(true);
    try {
      const body = {
        partner_id: Number(partnerId),
        cruise_id: Number(cruiseId),
        ...commissionDetails,
      };
      const res = await fetch(`${BASE}/commissions/rules`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(extractErrorMessage(err, "Failed to create commission rule"));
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

        <h2 className="text-xl font-semibold mb-6">Add Commission Rule</h2>

        {/* The rule: Per Booking — the commission is charged on every booking
            of the cruise (the only rule type) */}
        <div className="mb-5">
          <label className="text-sm text-gray-600 block mb-2">Rule:</label>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="radiogroup" aria-label="Rule">
            <label className="flex items-center gap-2 text-sm font-medium text-[#141414]">
              <input type="radio" name="rule-per-booking" checked readOnly tabIndex={0} />
              Per Booking
            </label>
            <span className="text-xs text-gray-500">Charged on every booking of this cruise.</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-sm text-gray-600">Partner Name</label>
            {isCallbackMode ? (
              <div className="w-full mt-1 px-3 py-2 bg-gray-200 border rounded-lg text-sm text-gray-600 cursor-not-allowed">
                {lockedPartnerName || "Partner"}
              </div>
            ) : (
              <select
                value={partnerId}
                onChange={(e) => setPartnerId(e.target.value)}
                className="w-full mt-1 px-3 py-2 bg-gray-100 border rounded-lg text-sm"
              >
                <option value="">Select partner…</option>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.partner_name} ({p.company_name})</option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="text-sm text-gray-600">Cruise Name</label>
            {isCallbackMode ? (
              <div className="w-full mt-1 px-3 py-2 bg-gray-200 border rounded-lg text-sm text-gray-600 cursor-not-allowed">
                {lockedCruiseName || "Cruise"}
              </div>
            ) : (
              <select
                value={cruiseId}
                onChange={(e) => setCruiseId(e.target.value)}
                disabled={!partnerId}
                className="w-full mt-1 px-3 py-2 bg-gray-100 border rounded-lg text-sm disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="">
                  {!partnerId
                    ? "Select a partner first…"
                    : partnerCruises.length === 0
                      ? "No cruises for this partner"
                      : "Select cruise…"}
                </option>
                {partnerCruises.map((c) => (
                  <option key={c.id} value={c.id}>{c.cruiseName}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Commission type */}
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

        {commissionType === "percentage" ? (
          <div className="mb-4">
            <label className="text-sm font-semibold text-gray-700 block mb-1">Commission Percentage</label>
            <div className="flex items-center gap-2">
              <input type="number" value={percentage} min={1} max={100}
                onChange={(e) => { setPercentage(e.target.value); setPctError(""); }}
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
                onChange={(e) => { setFlatAmount(e.target.value); setFlatError(""); }}
                className={`w-28 px-3 py-2 border rounded-lg text-sm ${flatError ? "border-red-400 bg-red-50" : "border-gray-300"}`} />
              <span className="text-xs text-gray-400">fixed per booking</span>
            </div>
            {flatError && <p className="text-xs text-red-500 mt-1">{flatError}</p>}
          </div>
        )}

        <div className="mb-6">
          <label className="text-sm text-gray-600 block mb-2">Status:</label>
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isActive} onChange={() => setIsActive(true)} />
              Active
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!isActive} onChange={() => setIsActive(false)} />
              In Active
            </label>
          </div>
        </div>

        {/* Real-time duplicate-rule warning */}
        {isDuplicate && (
          <div className="mb-3 flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            <svg className="w-4 h-4 text-red-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-xs text-red-600 font-medium">{duplicateMsg}</p>
          </div>
        )}

        {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

        <div className="flex justify-end gap-4">
          <button onClick={onClose} className="px-6 py-2 border border-blue-500 text-blue-500 rounded-lg hover:bg-blue-50">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !!pctError || isDuplicate}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddCommission;
