import React, { useState, useEffect, useCallback, useRef } from "react";
import { X, ChevronDown, Search } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import deleteThumbsUpImg from "../assets/delete-thumbsup.png";
import blueThumbsUpImg from "../assets/thumbsup.png";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const ACCOUNT_TYPES = [
  { value: "SAVINGS", label: "Savings Account" },
  { value: "CURRENT", label: "Current Account" },
];
const PAYOUT_METHODS = ["Bank Transfer", "Wire Transfer", "Direct Deposit"];

const labelFor = (list, value) => list.find((o) => o.value === value)?.label || value || "—";
const maskAccount = (num) => (num ? `${"*".repeat(Math.max(0, num.length - 4))}${num.slice(-4)}` : "—");
const maskCode = (code) => (code && code.length > 12 ? maskAccount(code) : code || "—");

// Worldwide bank rules (GET /partner_account/bank-rules — app/services/bank_codes.py):
// per country its usual currency, IBAN or local account number, and which bank
// code Stripe needs. Loaded once per page.
let rulesPromise = null;
const loadBankRules = () => {
  if (!rulesPromise) {
    rulesPromise = fetch(`${BASE}/partner_account/bank-rules`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((data) => { if (!data) rulesPromise = null; return data; });
  }
  return rulesPromise;
};
const FALLBACK_CURRENCIES = ["AED", "EGP", "EUR", "GBP", "INR", "SAR", "THB", "USD"];
const FALLBACK_RULES = {
  account: "local", account_label: "Account number", routing: "code", routing_required: false,
  routing_label: "Bank / branch code", routing_pattern: "^[A-Z0-9]{1,34}$",
  routing_hint: "Bank / branch code can only use letters and digits.",
};
const rulesFor = (bankRules, country) => bankRules?.countries?.[country] || { ...FALLBACK_RULES, country };

const countryFromSwift = (swift) => (/^[A-Z]{4}[A-Z]{2}/.test(swift || "") ? swift.slice(4, 6) : "");
const countryName = (code) => {
  if (!code) return "";
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) || code; } catch { return code; }
};
const currencyName = (code) => {
  try { return new Intl.DisplayNames(["en"], { type: "currency" }).of(code) || code; } catch { return code; }
};
const currencyLabel = (code) => (code ? `${code} - ${currencyName(code)}` : "—");

/** Every currency, searchable by code or name (e.g. "VND", "dong", "baht"). */
function CurrencySelect({ value, options, onChange, label }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const q = query.trim().toLowerCase();
  const list = options.filter((code) => !q || code.toLowerCase().includes(q) || currencyName(code).toLowerCase().includes(q));
  const choose = (code) => { onChange(code); setOpen(false); setQuery(""); };
  return (
    <div ref={boxRef}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={label}
        className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm text-left bg-white cursor-pointer flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500">
        <span className="truncate">{currencyLabel(value)}</span>
        <ChevronDown size={16} className={`shrink-0 text-gray-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-1 border border-gray-200 rounded-xl bg-white shadow-sm overflow-hidden">
          <div className="relative border-b border-gray-100">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
                if (e.key === "Enter") { e.preventDefault(); if (list[0]) choose(list[0]); }
              }}
              placeholder="Search currency — code or name (e.g. VND, baht)"
              className="w-full pl-9 pr-3 py-2.5 text-sm focus:outline-none" />
          </div>
          <ul role="listbox" aria-label={label} className="max-h-56 overflow-y-auto py-1">
            {list.length ? list.map((code) => (
              <li key={code} role="option" aria-selected={code === value}>
                <button type="button" onClick={() => choose(code)}
                  className={`w-full text-left px-3.5 py-2 text-sm flex items-center gap-3 cursor-pointer hover:bg-blue-50 ${code === value ? "bg-blue-50 text-[#2563EB] font-semibold" : "text-gray-700"}`}>
                  <span className="w-10 shrink-0 font-semibold">{code}</span>
                  <span className="truncate">{currencyName(code)}</span>
                </button>
              </li>
            )) : <li className="px-3.5 py-3 text-sm text-gray-400">No currency matches “{query}”.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
const ibanChecksumOk = (iban) => {
  let rem = 0;
  for (const ch of iban.slice(4) + iban.slice(0, 4)) {
    for (const d of String(parseInt(ch, 36))) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
};
const accountError = (rules, raw) => {
  const value = (raw || "").replace(/\s/g, "").toUpperCase();
  if (!value) return `${rules.account === "iban" ? "IBAN" : "Account number"} is required`;
  if (rules.account === "iban") {
    const iban = value.replace(/-/g, "");
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return `Enter a valid IBAN${rules.account_example ? `, e.g. ${rules.account_example}` : ""}`;
    if (rules.country && iban.slice(0, 2) !== rules.country) return `This IBAN is for ${iban.slice(0, 2)}, but the SWIFT/BIC bank is in ${rules.country}`;
    if (!ibanChecksumOk(iban)) return "This IBAN's check digits are wrong — please check it again";
    return "";
  }
  return /^[A-Z0-9-]{4,34}$/.test(value) ? "" : "Account number must be 4–34 letters or digits";
};
const bankCodeError = (rules, raw) => {
  if (rules.routing !== "code") return "";
  const code = (raw || "").replace(/[\s-]/g, "").toUpperCase();
  if (!code) return rules.routing_required ? `${rules.routing_label} is required for a bank in this country` : "";
  return new RegExp(rules.routing_pattern).test(code) ? "" : rules.routing_hint;
};

const EMPTY_FORM = {
  account_holder_name: "",
  account_type: "SAVINGS",
  bank_name: "",
  account_number: "",
  swift_bic: "",
  bank_code: "",
  currency: "USD",
  payout_method: "Bank Transfer",
  payout_currency: "USD",
  min_payout_threshold: "100",
  is_primary: false,
};

// Mirrors the backend schema (partner_account_schema.py) so errors show live,
// before the request is ever sent.
const NAME_RE = /^\p{L}[\p{L}\p{M}\p{N} .&'(),/-]*$/u;   // any language
const SWIFT_RE = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
const VALIDATORS = {
  account_holder_name: (v) => {
    const s = v.trim();
    if (!s) return "Account holder name is required";
    if (s.length < 2) return "Must be at least 2 characters";
    if (!NAME_RE.test(s)) return "Use letters (any language), digits, spaces and . & ' ( ) , / -";
    return "";
  },
  bank_name: (v) => {
    const s = v.trim();
    if (!s) return "Bank name is required";
    if (s.length < 2) return "Must be at least 2 characters";
    if (!NAME_RE.test(s)) return "Use letters (any language), digits, spaces and . & ' ( ) , / -";
    return "";
  },
  swift_bic: (v) => {
    if (!v) return "SWIFT / BIC is required";
    if (v.length !== 8 && v.length !== 11) return `SWIFT / BIC must be 8 or 11 characters (entered ${v.length})`;
    if (!SWIFT_RE.test(v)) return "Invalid format — e.g. EBILAEAD or EBILAEADXXX";
    return "";
  },
  min_payout_threshold: (v) => {
    if (v === "") return "Minimum payout threshold is required";
    const n = Number(v);
    if (Number.isNaN(n)) return "Enter a valid amount";
    if (n < 0) return "Amount cannot be negative";
    if (n > 1000000) return "Amount cannot exceed 1,000,000";
    return "";
  },
};

const validateForm = (form, bankRules) => {
  const rules = rulesFor(bankRules, countryFromSwift(form.swift_bic));
  return {
    ...Object.fromEntries(Object.entries(VALIDATORS).map(([k, fn]) => [k, fn(form[k] ?? "")])),
    account_number: accountError(rules, form.account_number),
    bank_code: bankCodeError(rules, form.bank_code),
  };
};

function FieldError({ msg }) {
  return msg ? <p className="text-xs text-red-500 mt-1">{msg}</p> : null;
}

function DetailRow({ label, value, ltr }) {
  return (
    <div className="grid grid-cols-[180px_1fr] items-center">
      <span className="text-gray-500 font-medium">{label}</span>
      <span className="font-semibold text-gray-900" dir={ltr ? "ltr" : undefined}>: {value}</span>
    </div>
  );
}

export default function PartnerAccountModal({ isOpen, onClose, partnerName = "" }) {
  // 'LIST' | 'FORM' | 'DETAILS' | 'DELETE_CONFIRM' | 'CONGRATS'
  const [step, setStep] = useState("LIST");
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [formMode, setFormMode] = useState("add");
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);
  const [congratsTheme, setCongratsTheme] = useState("blue");
  const [congratsText, setCongratsText] = useState("");
  const [bankRules, setBankRules] = useState(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`${BASE}/partner_account/accounts`, { credentials: "include" });
      if (!res.ok) throw new Error();
      setAccounts(await res.json());
    } catch {
      setLoadError("Could not load your account details. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setStep("LIST");
    loadAccounts();
    loadBankRules().then((data) => { if (data) setBankRules(data); });
  }, [isOpen, loadAccounts]);

  if (!isOpen) return null;

  const selected = accounts.find((a) => a.id === selectedId) || null;

  const openForm = (mode, account = null) => {
    setFormMode(mode);
    setSelectedId(account?.id ?? null);
    setFormData(account
      ? {
          account_holder_name: account.account_holder_name,
          account_type: account.account_type === "CURRENT" ? "CURRENT" : "SAVINGS",
          bank_name: account.bank_name,
          account_number: account.account_number,
          swift_bic: account.swift_bic,
          bank_code: account.bank_code || "",
          currency: account.currency,
          payout_method: account.payout_method,
          payout_currency: account.payout_currency,
          min_payout_threshold: String(account.min_payout_threshold ?? ""),
          is_primary: account.is_primary,
        }
      : { ...EMPTY_FORM, is_primary: accounts.length === 0 });
    setFieldErrors({});
    setTouched({});
    setSubmitError("");
    setStep("FORM");
  };

  const handleChange = (key, raw) => {
    let value = raw;
    if (key === "account_number") value = raw.toUpperCase().replace(/[^A-Z0-9 -]/g, "").slice(0, 40);
    if (key === "swift_bic") value = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11);
    if (key === "min_payout_threshold") value = raw.replace(/[^\d.]/g, "");
    if (key === "bank_code") value = raw.toUpperCase().replace(/[^A-Z0-9 -]/g, "").slice(0, 40);
    const next = { ...formData, [key]: value };
    // A bank in a new country: suggest that country's currency
    const country = countryFromSwift(next.swift_bic);
    if (key === "swift_bic" && country && country !== countryFromSwift(formData.swift_bic)) {
      const currency = rulesFor(bankRules, country).currency;
      if (currency) Object.assign(next, { currency, payout_currency: currency });
    }
    setFormData(next);
    if (VALIDATORS[key]) {
      setTouched((t) => ({ ...t, [key]: true }));
      setFieldErrors((e) => ({ ...e, [key]: VALIDATORS[key](value) }));
    }
    // The account number / IBAN and bank code follow the SWIFT/BIC country
    if (["account_number", "bank_code", "swift_bic"].includes(key)) {
      if (key !== "swift_bic") setTouched((t) => ({ ...t, [key]: true }));
      const rules = rulesFor(bankRules, country);
      setFieldErrors((e) => ({ ...e, account_number: accountError(rules, next.account_number), bank_code: bankCodeError(rules, next.bank_code) }));
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const errs = validateForm(formData, bankRules);
    setFieldErrors(errs);
    setTouched(Object.fromEntries(Object.keys(errs).map((k) => [k, true])));
    if (Object.values(errs).some(Boolean)) return;

    setSaving(true);
    setSubmitError("");
    try {
      const payload = {
        ...formData,
        account_holder_name: formData.account_holder_name.trim(),
        bank_name: formData.bank_name.trim(),
        account_number: formData.account_number.replace(/\s/g, ""),
        bank_code: rulesFor(bankRules, countryFromSwift(formData.swift_bic)).routing === "code"
          ? formData.bank_code.replace(/[\s-]/g, "") || null : null,
        min_payout_threshold: Number(formData.min_payout_threshold),
      };
      const res = await fetch(
        formMode === "add" ? `${BASE}/partner_account/accounts` : `${BASE}/partner_account/accounts/${selectedId}`,
        {
          method: formMode === "add" ? "POST" : "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const detail = Array.isArray(d.detail) ? d.detail.map((x) => x.msg).join(", ") : d.detail;
        throw new Error(detail || "Failed to save account details");
      }
      await loadAccounts();
      setCongratsTheme("blue");
      setCongratsText(formMode === "add"
        ? "Your account details have been added successfully."
        : "Your account details have been updated successfully.");
      setStep("CONGRATS");
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setSaving(true);
    setSubmitError("");
    try {
      const res = await fetch(`${BASE}/partner_account/accounts/${selectedId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok && res.status !== 204) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || "Failed to delete account");
      }
      await loadAccounts();
      setCongratsTheme("red");
      setCongratsText("Your account details have been deleted successfully.");
      setStep("CONGRATS");
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (key) =>
    `w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:ring-2 bg-white ${
      touched[key] && fieldErrors[key]
        ? "border-red-400 focus:ring-red-200 bg-red-50/40"
        : "border-gray-300 focus:ring-blue-500"
    }`;
  const selectCls = "w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white cursor-pointer";
  const errorFor = (name) => (touched[name] ? fieldErrors[name] : "");

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="relative bg-white rounded-[24px] shadow-2xl z-10 w-full max-w-[560px] my-auto overflow-hidden border border-gray-100 flex flex-col max-h-[90vh]"
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 p-1.5 rounded-full hover:bg-gray-100 transition-colors z-20 cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>

          {/* SCREEN 1: SAVED ACCOUNTS */}
          {step === "LIST" && (
            <div className="p-6 sm:p-8 overflow-y-auto">
              <h2 className="text-xl font-bold text-gray-900 mb-1">Partner Account Details</h2>
              <p className="text-xs sm:text-sm text-gray-500 mb-6">
                Partner Name: <span className="font-bold text-gray-900">{partnerName || "—"}</span>
              </p>

              <div className="space-y-4 mb-6">
                {loading ? (
                  <div className="text-center py-8 text-gray-400 text-sm">Loading account details…</div>
                ) : loadError ? (
                  <div className="text-center py-8 text-red-500 text-sm">{loadError}</div>
                ) : accounts.length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-sm">No account details added yet.</div>
                ) : (
                  accounts.map((acc) => (
                    <div key={acc.id} className="border border-gray-200 hover:border-blue-300 rounded-2xl p-4 sm:p-5 transition-all bg-white shadow-xs">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <h3 className="font-bold text-gray-900 text-base break-words">{acc.account_holder_name}</h3>
                          {acc.is_primary && (
                            <span className="bg-emerald-100 text-emerald-700 text-[11px] font-semibold px-2.5 py-0.5 rounded-full">Primary</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button type="button" onClick={() => { setSelectedId(acc.id); setStep("DETAILS"); }}
                            className="px-3.5 py-1 rounded-lg border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-50 transition-colors cursor-pointer">View</button>
                          <button type="button" onClick={() => openForm("edit", acc)}
                            className="px-3.5 py-1 rounded-lg border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-50 transition-colors cursor-pointer">Edit</button>
                        </div>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">{acc.bank_name} - <span dir="ltr">{maskAccount(acc.account_number)}</span></p>
                      <p className="text-xs text-gray-500 mt-0.5">{labelFor(ACCOUNT_TYPES, acc.account_type)} - {currencyLabel(acc.currency)}</p>
                      {acc.is_primary && acc.verification_state && acc.verification_state !== "verified" && (
                        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2">
                          {acc.verification_state === "new" ? "New payout account" : "Bank details changed"} — iCruise will
                          confirm it with you before your next payout.
                        </p>
                      )}
                      <div className="mt-3">
                        <button type="button" onClick={() => { setSelectedId(acc.id); setSubmitError(""); setStep("DELETE_CONFIRM"); }}
                          className="px-3.5 py-1 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 text-xs font-semibold transition-colors cursor-pointer">Remove</button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <button type="button" onClick={() => openForm("add")} disabled={loading}
                className="w-full bg-[#2563EB] hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl transition-all shadow-md text-sm cursor-pointer disabled:opacity-60">
                + Add New Account
              </button>
            </div>
          )}

          {/* SCREEN 2: ADD / UPDATE FORM */}
          {step === "FORM" && (
            <div className="p-6 sm:p-8 overflow-y-auto">
              <h2 className="text-xl font-bold text-gray-900 mb-6">
                {formMode === "add" ? "Add Account Details" : "Update Account Details"}
              </h2>

              <form onSubmit={handleSave} noValidate className="space-y-4 text-xs sm:text-sm">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Account Holder Name</label>
                  <input type="text" maxLength={100} value={formData.account_holder_name}
                    onChange={(e) => handleChange("account_holder_name", e.target.value)}
                    placeholder="e.g. Nile Cruises Pvt Ltd" className={inputCls("account_holder_name")} />
                  <FieldError msg={errorFor("account_holder_name")} />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Account Type</label>
                  <select value={formData.account_type} onChange={(e) => handleChange("account_type", e.target.value)} className={selectCls}>
                    {ACCOUNT_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Bank Name</label>
                  <input type="text" maxLength={100} value={formData.bank_name}
                    onChange={(e) => handleChange("bank_name", e.target.value)}
                    placeholder="e.g. Emirates NBD" className={inputCls("bank_name")} />
                  <FieldError msg={errorFor("bank_name")} />
                </div>

                {(() => {
                  const country = countryFromSwift(formData.swift_bic);
                  const rules = rulesFor(bankRules, country);
                  const showTest = bankRules?.stripe_test_mode && country && rules.stripe_listed;
                  return (
                    <>
                      <div>
                        <label className="block font-semibold text-gray-700 mb-1">Swift / BIC</label>
                        <input type="text" value={formData.swift_bic}
                          onChange={(e) => handleChange("swift_bic", e.target.value)}
                          placeholder="e.g. EBILAEAD" className={`${inputCls("swift_bic")} uppercase`} />
                        <FieldError msg={errorFor("swift_bic")} />
                      </div>
                      <div>
                        <label className="block font-semibold text-gray-700 mb-1">Bank Country</label>
                        <input type="text" readOnly tabIndex={-1}
                          value={country ? `${countryName(country)} (${country})` : ""}
                          placeholder="Filled in from the SWIFT / BIC"
                          className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm bg-gray-50 text-gray-700 cursor-default focus:outline-none" />
                      </div>
                      {showTest && (
                        <p className="text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-2">
                          Testing with Stripe ({countryName(country)}): {rules.account_label.toLowerCase()} <b>{rules.account_example}</b>
                          {rules.routing === "code" && <>, {rules.routing_label.toLowerCase()} <b>{rules.routing_example}</b></>}
                          {rules.currency && <>, currency <b>{rules.currency}</b></>}.
                        </p>
                      )}
                      <div>
                        <label className="block font-semibold text-gray-700 mb-1">{rules.account === "iban" ? "IBAN" : "Account Number"}</label>
                        <input type="text" value={formData.account_number}
                          onChange={(e) => handleChange("account_number", e.target.value)}
                          placeholder={rules.account_example ? `e.g. ${rules.account_example}` : "Account number"}
                          className={`${inputCls("account_number")} uppercase`} />
                        <FieldError msg={errorFor("account_number")} />
                      </div>
                      {rules.routing === "code" && (
                        <div>
                          <label className="block font-semibold text-gray-700 mb-1">
                            {rules.routing_label}{!rules.routing_required && <span className="font-normal text-gray-400"> (optional)</span>}
                          </label>
                          <input type="text" value={formData.bank_code}
                            onChange={(e) => handleChange("bank_code", e.target.value)}
                            placeholder={rules.routing_example ? `e.g. ${rules.routing_example}` : "Optional"}
                            className={`${inputCls("bank_code")} uppercase`} />
                          <FieldError msg={errorFor("bank_code")} />
                        </div>
                      )}
                      {rules.routing === "swift" && country && (
                        <p className="text-[11px] text-gray-500 -mt-2">Banks in {countryName(country)} are identified by the SWIFT / BIC above — no other bank code needed.</p>
                      )}
                      {bankRules && country && !rules.stripe_listed && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          Stripe can&apos;t send payouts to banks in {countryName(country)}. iCruise will pay you by international
                          bank transfer (SWIFT) to these details instead.
                        </p>
                      )}
                    </>
                  );
                })()}

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Currency</label>
                  <CurrencySelect label="Currency" value={formData.currency} onChange={(code) => handleChange("currency", code)}
                    options={[...new Set([...(bankRules?.currencies || FALLBACK_CURRENCIES), formData.currency].filter(Boolean))].sort()} />
                </div>

                <div className="pt-2">
                  <h4 className="text-xs font-bold text-gray-400 tracking-wider uppercase mb-3">PAYOUT PREFERENCES</h4>
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1">Payout Method</label>
                      <select value={formData.payout_method} onChange={(e) => handleChange("payout_method", e.target.value)} className={selectCls}>
                        {PAYOUT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1">Payout Currency</label>
                      <CurrencySelect label="Payout currency" value={formData.payout_currency} onChange={(code) => handleChange("payout_currency", code)}
                        options={[...new Set([...(bankRules?.currencies || FALLBACK_CURRENCIES), formData.payout_currency].filter(Boolean))].sort()} />
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1">Minimum Payout Threshold</label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 text-sm">{formData.payout_currency}</span>
                        <input type="text" inputMode="decimal" value={formData.min_payout_threshold}
                          onChange={(e) => handleChange("min_payout_threshold", e.target.value)}
                          placeholder="100" className={`${inputCls("min_payout_threshold")} pl-14`} />
                      </div>
                      <FieldError msg={errorFor("min_payout_threshold")} />
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input type="checkbox" checked={formData.is_primary}
                      disabled={formMode === "edit" && selected?.is_primary}
                      onChange={(e) => handleChange("is_primary", e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-gray-300 cursor-pointer" />
                    <span className="text-xs font-semibold text-gray-700">Set as primary account</span>
                  </label>
                  {formMode === "edit" && selected?.is_primary && (
                    <p className="text-[11px] text-gray-400 mt-1">This is your primary account — choose another account as primary to change it.</p>
                  )}
                </div>

                {submitError && <p className="text-xs text-red-500">{submitError}</p>}

                <div className="flex items-center justify-between gap-3 pt-6 border-t border-gray-100">
                  <button type="button" onClick={() => setStep("LIST")}
                    className="w-1/2 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer text-center">Cancel</button>
                  <button type="submit" disabled={saving}
                    className="w-1/2 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-sm shadow-md transition-colors cursor-pointer text-center disabled:opacity-60">
                    {saving ? "Saving…" : formMode === "add" ? "Add Account" : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SCREEN 3: ACCOUNT DETAILS */}
          {step === "DETAILS" && selected && (
            <div className="p-6 sm:p-8 overflow-y-auto">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Account Details</h2>
              <div className="space-y-4 text-xs sm:text-sm text-gray-700 mb-6">
                <DetailRow label="Account Holder Name" value={selected.account_holder_name} />
                <DetailRow label="Account Type" value={labelFor(ACCOUNT_TYPES, selected.account_type)} />
                <DetailRow label="Bank Name" value={selected.bank_name} />
                <DetailRow label={rulesFor(bankRules, selected.country).account === "iban" ? "IBAN" : "Account Number"} value={maskAccount(selected.account_number)} ltr />
                <DetailRow label="Swift / BIC" value={selected.swift_bic} ltr />
                <DetailRow label="Bank Country" value={selected.country ? `${countryName(selected.country)} (${selected.country})` : "—"} />
                {selected.bank_code && <DetailRow label={selected.bank_code_label || "Bank Code"} value={maskCode(selected.bank_code)} ltr />}
                <DetailRow label="Currency" value={currencyLabel(selected.currency)} />
                <div className="pt-4 border-t border-gray-100 my-4">
                  <h4 className="text-xs font-bold text-gray-400 tracking-wider uppercase mb-3">PAYOUT PREFERENCES</h4>
                  <div className="space-y-3">
                    <DetailRow label="Payout Method" value={selected.payout_method} />
                    <DetailRow label="Payout Currency" value={currencyLabel(selected.payout_currency)} />
                    <DetailRow label="Minimum Payout Threshold" value={`${selected.payout_currency} ${Number(selected.min_payout_threshold).toLocaleString()}`} />
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 pt-6 border-t border-gray-100">
                <button type="button" onClick={() => setStep("LIST")}
                  className="w-1/2 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer text-center">Back</button>
                <button type="button" onClick={() => openForm("edit", selected)}
                  className="w-1/2 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-sm shadow-md transition-colors cursor-pointer text-center">Edit Account</button>
              </div>
            </div>
          )}

          {/* SCREEN 4: DELETE CONFIRMATION */}
          {step === "DELETE_CONFIRM" && (
            <div className="p-6 sm:p-8 text-center overflow-y-auto">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4 text-red-600">
                <div className="w-8 h-8 rounded-full bg-red-600 text-white font-bold flex items-center justify-center text-lg">!</div>
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-2">Delete Account</h2>
              <p className="text-xs sm:text-sm text-gray-500 max-w-sm mx-auto mb-6 leading-relaxed">
                Are you sure you want to delete this account? This action cannot be undone.
                {selected?.is_primary && accounts.length > 1 && " Another saved account will become your primary account."}
              </p>
              {submitError && <p className="text-xs text-red-500 mb-4">{submitError}</p>}
              <div className="grid grid-cols-2 gap-3.5">
                <button type="button" onClick={() => setStep("LIST")}
                  className="w-full py-2.5 px-4 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer text-center">Cancel</button>
                <button type="button" onClick={handleConfirmDelete} disabled={saving}
                  className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm shadow-md shadow-red-100 transition-colors cursor-pointer text-center disabled:opacity-60">
                  {saving ? "Deleting…" : "Delete Account"}
                </button>
              </div>
            </div>
          )}

          {/* SCREEN 5: CONGRATULATIONS */}
          {step === "CONGRATS" && (
            <div className="p-6 sm:p-8 text-center overflow-y-auto">
              <div className="flex justify-center mb-5">
                <img src={congratsTheme === "red" ? deleteThumbsUpImg : blueThumbsUpImg}
                  alt={congratsTheme === "red" ? "Account Deleted" : "Congratulations"}
                  className="w-32 h-32 object-contain mx-auto" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">
                {congratsTheme === "red" ? "Account Deleted" : "Congratulations!"}
              </h2>
              <p className="text-xs sm:text-sm text-gray-500 max-w-sm mx-auto mb-6">{congratsText}</p>
              <button type="button" onClick={() => setStep("LIST")}
                className={`w-full font-semibold py-3 rounded-xl shadow-md transition-colors cursor-pointer text-sm text-white ${
                  congratsTheme === "blue" ? "bg-[#2563EB] hover:bg-blue-700" : "bg-[#E52629] hover:bg-red-700"
                }`}>
                Done
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
