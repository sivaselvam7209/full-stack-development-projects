import { useState, useEffect } from "react";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

export default function DiscountModal({ item, onClose, loadDiscounts }) {
  const today = new Date().toISOString().slice(0, 10);

  const originalFrom = (item?.start_date || "").slice(0, 10);
  const originalTo   = (item?.end_date   || "").slice(0, 10);

  // "percent" | "amount"
  const basePrice = Number(item?.base_price) || 0;
  const [discountType,  setDiscountType]  = useState(() =>
    Number(item?.discount_amount) > 0 ? "amount" : "percent"
  );
  const [price,     setPrice]     = useState(() =>
    Number(item?.discount_amount) > 0
      ? (Number(item.discount_amount) || "")
      : (Number(item?.discount) || "")
  );
  const [status,    setStatus]    = useState(item?.status || "inactive");
  const [fromDate,  setFromDate]  = useState(originalFrom);
  const [toDate,    setToDate]    = useState(originalTo);
  const [saving,    setSaving]    = useState(false);
  const [priceError,    setPriceError]    = useState("");
  const [fromDateError, setFromDateError] = useState("");
  const [toDateError,   setToDateError]   = useState("");
  const [formError,     setFormError]     = useState("");

  useEffect(() => {
    const hasAmount = Number(item?.discount_amount) > 0;
    setDiscountType(hasAmount ? "amount" : "percent");
    setPrice(hasAmount ? (Number(item.discount_amount) || "") : (Number(item?.discount) || ""));
    setStatus(item?.status || "inactive");
    setFromDate((item?.start_date || "").slice(0, 10));
    setToDate((item?.end_date     || "").slice(0, 10));
    setPriceError("");
    setFromDateError("");
    setToDateError("");
    setFormError("");
  }, [item]);

  const handleSave = async () => {
    if (!item?.id) return;
    const val = Number(price);

    if (!price || isNaN(val) || val < 1) {
      setPriceError("Please enter a value of at least 1.");
      return;
    }
    if (discountType === "percent" && val > 100) {
      setPriceError(`Discount percentage cannot exceed 100%. You entered ${val}%.`);
      return;
    }
    if (discountType === "amount" && basePrice > 0 && val > basePrice) {
      setPriceError(`Discount amount ($${val}) cannot exceed the base price ($${basePrice}).`);
      return;
    }
    if (!fromDate) { setFromDateError("Please select a From date."); return; }
    if (fromDate !== originalFrom && fromDate < today) {
      setFromDateError("From date must be today or a future date."); return;
    }
    if (!toDate) { setToDateError("Please select a To date."); return; }
    if (toDate !== originalTo && toDate < today) {
      setToDateError("To date must be today or a future date."); return;
    }
    if (toDate < fromDate) { setToDateError("To date must be on or after the From date."); return; }
    if (status === "active" && toDate < today) {
      setFormError("Cannot set Active: discount period has expired. Update To date first."); return;
    }

    setSaving(true);
    setPriceError("");
    setFromDateError("");
    setToDateError("");
    setFormError("");
    try {
      const payload = {
        discount:        discountType === "percent" ? val : 0,
        discount_amount: discountType === "amount"  ? val : 0,
        status,
        start_date: fromDate || null,
        end_date:   toDate   || null,
      };
      const res = await fetch(`${BASE}/discount/update_discount/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to update discount");
      }
      if (typeof loadDiscounts === "function") await loadDiscounts();
      onClose();
    } catch (e) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const inp = "bg-blue-50 border border-blue-300 rounded-xl px-4 py-3 text-sm text-gray-800 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-400";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl p-5 sm:p-8 max-h-[90vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-start justify-between mb-8">
          <h2 className="text-2xl font-bold text-gray-900">Edit Discount</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl font-light leading-none mt-0.5">✕</button>
        </div>

        <div className="space-y-6">

          {/* Cruise Name */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6">
            <label className="w-32 text-sm font-bold text-gray-800 shrink-0">Cruise Name:</label>
            <input value={item?.cruise_name || ""} readOnly className={`flex-1 ${inp} cursor-not-allowed`} />
          </div>

          {/* Discount type radio */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6">
            <label className="w-32 text-sm font-bold text-gray-800 shrink-0">Discount:</label>
            <div className="flex items-center gap-6">
              {[
                { val: "percent", label: "%" },
                { val: "amount",  label: "$" },
              ].map(({ val, label }) => (
                <label key={val} className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="discount-type"
                    value={val}
                    checked={discountType === val}
                    onChange={() => setDiscountType(val)}
                    className="w-5 h-5 accent-blue-600 cursor-pointer"
                  />
                  <span className="text-sm font-semibold text-gray-700">{label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Price input */}
          <div className="flex flex-col gap-1">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6">
              <label className="w-32 text-sm font-bold text-gray-800 shrink-0">Price:</label>
              <div className="relative w-full sm:w-52">
                {discountType === "amount" && (
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-medium pointer-events-none">$</span>
                )}
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={price}
                  onKeyDown={(e) => { if (["-", "+", "e", "E"].includes(e.key)) e.preventDefault(); }}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === "") { setPrice(""); setPriceError(""); return; }
                    setPrice(raw);
                    const val = Number(raw);
                    if (!isNaN(val)) {
                      if (discountType === "percent" && val > 100) {
                        setPriceError(`Discount percentage cannot exceed 100%. You entered ${val}%.`);
                      } else if (discountType === "amount" && basePrice > 0 && val > basePrice) {
                        setPriceError(`Discount amount ($${val}) cannot exceed the base price ($${basePrice}).`);
                      } else if (val < 1) {
                        setPriceError("Please enter a value of at least 1.");
                      } else {
                        setPriceError("");
                      }
                    }
                  }}
                  onBlur={(e) => {
                    const n = Number(e.target.value);
                    if (!isNaN(n) && n > 0) setPrice(Math.round(n));
                  }}
                  className={`w-full ${inp} ${discountType === "amount" ? "pl-8 pr-16" : "pr-10"} ${priceError ? "border-red-400 focus:border-red-400 focus:ring-red-300" : ""}`}
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-medium pointer-events-none">
                  {discountType === "percent" ? "%" : "USD"}
                </span>
              </div>
              <div className="flex flex-col">
                <p className="text-xs text-gray-400">
                  (1 – {discountType === "amount" ? basePrice : 100}{discountType === "percent" ? "%" : " USD"})
                </p>
                {discountType === "amount" && basePrice && (
                  <p className="text-xs text-blue-500 font-semibold mt-0.5">
                    Base Price: ${basePrice.toLocaleString()}
                  </p>
                )}
              </div>
            </div>
            {priceError && (
              <p className="text-red-500 text-xs sm:ml-[152px]">{priceError}</p>
            )}
          </div>

          {/* Status */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6">
            <label className="w-32 text-sm font-bold text-gray-800 shrink-0">Status:</label>
            <div className="flex items-center gap-8">
              {["inactive", "active"].map((s) => (
                <label key={s} className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="discount-status"
                    value={s}
                    checked={status === s}
                    onChange={() => setStatus(s)}
                    className="w-5 h-5 accent-blue-600 cursor-pointer"
                  />
                  <span className="text-sm text-gray-700 capitalize">{s === "inactive" ? "InActive" : "Active"}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Duration */}
          <div className="pt-1">
            <p className="text-base font-bold text-gray-900 mb-4">Duration:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <p className="text-sm text-gray-500 mb-2">From:</p>
                <div className="relative">
                  <svg className="absolute left-4 top-1/2 -translate-y-1/2 text-blue-500 pointer-events-none"
                    width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                  </svg>
                  <input type="date" value={fromDate} min={today}
                    onChange={(e) => { setFromDate(e.target.value); setFromDateError(""); if (toDate && e.target.value > toDate) setToDate(e.target.value); }}
                    className={`w-full ${inp} pl-11 ${fromDateError ? "border-red-400 focus:border-red-400 focus:ring-red-300" : ""}`} style={{ colorScheme: "light" }}/>
                </div>
                {fromDateError && <p className="text-red-500 text-xs mt-1">{fromDateError}</p>}
              </div>
              <div>
                <p className="text-sm text-gray-500 mb-2">To:</p>
                <div className="relative">
                  <svg className="absolute left-4 top-1/2 -translate-y-1/2 text-blue-500 pointer-events-none"
                    width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                  </svg>
                  <input type="date" value={toDate} min={fromDate || today}
                    onChange={(e) => { setToDate(e.target.value); setToDateError(""); }}
                    className={`w-full ${inp} pl-11 ${toDateError ? "border-red-400 focus:border-red-400 focus:ring-red-300" : ""}`} style={{ colorScheme: "light" }}/>
                </div>
                {toDateError && <p className="text-red-500 text-xs mt-1">{toDateError}</p>}
              </div>
            </div>
          </div>

          {formError && <p className="text-red-500 text-sm text-center">{formError}</p>}

          {/* Buttons */}
          <div className="flex justify-end gap-4 pt-2">
            <button onClick={onClose}
              className="px-8 py-3 text-sm font-semibold rounded-2xl border border-gray-300 text-blue-600 bg-white hover:bg-gray-50 transition">
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving}
              className="px-10 py-3 text-sm font-semibold rounded-2xl bg-blue-700 text-white hover:bg-blue-800 transition disabled:opacity-60">
              {saving ? "Saving…" : "Save"}
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
