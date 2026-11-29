import { useEffect, useState } from "react";
import { COUNTRY_PHONE_CODE, localDigitsFor, splitPhone } from "@/utils/phoneCountries";
import { emailMessage, emailProblem, sanitizeEmail } from "@/utils/emailDomains";
import { nameError, repeatedRun, suggestEmailDomain } from "@/utils/textRules";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const NAME_MAX = 50;
const COUNTRIES = Object.entries(COUNTRY_PHONE_CODE);   // [["Egypt", "+20"], …]

function phoneError(country, local) {
  if (!country) return "Select the country first.";
  if (!local) return "Contact number is required.";
  const dial = COUNTRY_PHONE_CODE[country];
  const expected = localDigitsFor(dial);
  if (expected && local.length !== expected) {
    return `${country} (${dial}) numbers have ${expected} digits — ${local.length} entered.`;
  }
  if (!expected && (local.length < 6 || local.length > 12)) return "Enter 6 to 12 digits for this country.";
  if (repeatedRun(local, 6)) return "Enter a real contact number.";
  return "";
}

const field = (bad) =>
  `w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:ring-2 bg-gray-50/50 ${
    bad ? "border-red-400 focus:ring-red-300" : "border-gray-300 focus:ring-blue-500"
  }`;

/**
 * Add / Edit Distribution Agency form with live validation:
 * name — letters only, 3–50 (typing past 50 shows the error), no "kkkk" / "abcd";
 * contact — country first, then the number, checked for that country's length;
 * email — the signup form's rules and messages ("@", format, allowed email
 * providers; utils/emailDomains), not used by another agency (checked on the
 * server), with "did you mean …" for common provider typos.
 */
export default function AgencyForm({ mode, agency, saving, formError, onCancel, onSubmit }) {
  const initialPhone = splitPhone(agency?.contact_phone);
  const [name, setName] = useState(agency?.name || "");
  const [country, setCountry] = useState(
    () => COUNTRIES.find(([, code]) => code === initialPhone.dialCode)?.[0] || ""
  );
  const [local, setLocal] = useState(initialPhone.local);
  const [email, setEmail] = useState(agency?.contact_email || "");
  const [touched, setTouched] = useState({});
  // Server answer for the email currently typed: { email, status, ok, message }
  const [emailCheck, setEmailCheck] = useState(null);

  const trimmedEmail = email.trim().toLowerCase();
  const unchangedEmail = mode === "edit" && trimmedEmail === (agency?.contact_email || "").toLowerCase();
  // As on signup — an agency's saved email isn't re-checked when only other fields change
  const emailFormat = unchangedEmail ? "" : emailMessage(emailProblem(email));

  useEffect(() => {
    if (emailFormat || unchangedEmail) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ email: trimmedEmail });
      if (agency?.id) params.set("exclude_id", agency.id);
      fetch(`${BASE}/admin/agencies/check-email?${params}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : { status: "unknown", ok: true }))
        .catch(() => ({ status: "unknown", ok: true }))
        .then((result) => { if (live) setEmailCheck({ ...result, email: trimmedEmail }); });
    }, 500);
    return () => { live = false; clearTimeout(timer); };
  }, [trimmedEmail, emailFormat, unchangedEmail, agency?.id]);

  const nameErr = nameError(name, "Agency name", { min: 3, max: NAME_MAX });
  const phoneErr = phoneError(country, local);
  const checkReady = emailCheck?.email === trimmedEmail;
  const checking = !emailFormat && !unchangedEmail && !checkReady;
  const emailErr = emailFormat || (!unchangedEmail && checkReady && !emailCheck.ok ? emailCheck.message : "");
  const suggestion = !emailFormat ? suggestEmailDomain(email) : "";

  const show = (key, error) => (touched[key] || touched.submit) && error;
  const valid = !nameErr && !phoneErr && !emailErr && !checking;

  const submit = (e) => {
    e.preventDefault();
    setTouched({ submit: true });
    if (!valid) return;
    onSubmit({
      name: name.trim().replace(/\s+/g, " "),
      contact_phone: `${COUNTRY_PHONE_CODE[country]} ${local}`,
      contact_email: trimmedEmail,
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="agency-name" className="block text-xs font-semibold text-gray-700 mb-1">
            Agency Name <span className="text-red-500">*</span>
          </label>
          <span className={`text-[11px] ${name.trim().length > NAME_MAX ? "text-red-500 font-semibold" : "text-gray-400"}`}>
            {name.trim().length}/{NAME_MAX}
          </span>
        </div>
        <input id="agency-name" type="text" maxLength={120} value={name}
          onChange={(e) => { setName(e.target.value); setTouched((t) => ({ ...t, name: true })); }}
          onBlur={() => setTouched((t) => ({ ...t, name: true }))}
          placeholder="e.g. Red Sea Cruises" aria-invalid={Boolean(show("name", nameErr))}
          className={field(show("name", nameErr))} />
        {show("name", nameErr) && <p className="mt-1 text-xs text-red-500">{nameErr}</p>}
      </div>

      <div>
        <label htmlFor="agency-country" className="block text-xs font-semibold text-gray-700 mb-1">
          Agency Contact <span className="text-red-500">*</span>
        </label>
        <div className="flex gap-2">
          <select id="agency-country" value={country} aria-label="Country"
            onChange={(e) => { setCountry(e.target.value); setTouched((t) => ({ ...t, country: true })); }}
            className={`${field(show("country", !country && phoneErr))} !w-40 sm:!w-48 shrink-0 cursor-pointer`}>
            <option value="">Country</option>
            {COUNTRIES.map(([label, code]) => <option key={label} value={label}>{label} ({code})</option>)}
          </select>
          <div className="relative flex-1 min-w-0">
            {country && (
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-500 pointer-events-none">
                {COUNTRY_PHONE_CODE[country]}
              </span>
            )}
            <input type="tel" inputMode="numeric" value={local} disabled={!country} maxLength={14}
              onChange={(e) => { setLocal(e.target.value.replace(/\D/g, "")); setTouched((t) => ({ ...t, phone: true })); }}
              onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
              placeholder={country ? "Number" : "Select a country first"} aria-label="Contact number"
              style={country ? { paddingLeft: `${1.4 + COUNTRY_PHONE_CODE[country].length * 0.55}rem` } : undefined}
              className={`${field(show("phone", phoneErr))} disabled:cursor-not-allowed disabled:bg-gray-100`} />
          </div>
        </div>
        {(show("phone", phoneErr) || (show("country", phoneErr) && !country)) && (
          <p className="mt-1 text-xs text-red-500">{phoneErr}</p>
        )}
      </div>

      <div>
        <label htmlFor="agency-email" className="block text-xs font-semibold text-gray-700 mb-1">
          Contact Email <span className="text-red-500">*</span>
        </label>
        <input id="agency-email" type="email" value={email} maxLength={150}
          onChange={(e) => { setEmail(sanitizeEmail(e.target.value)); setTouched((t) => ({ ...t, email: true })); }}
          onBlur={() => setTouched((t) => ({ ...t, email: true }))}
          placeholder="agency@example.com" aria-invalid={Boolean(show("email", emailErr))}
          className={field(show("email", emailErr))} />
        {show("email", emailErr) && <p className="mt-1 text-xs text-red-500">{emailErr}</p>}
        {suggestion && (
          <button type="button" className="mt-1 text-xs text-[#2563EB] hover:underline cursor-pointer"
            onClick={() => setEmail(`${email.split("@")[0]}@${suggestion}`)}>
            Did you mean {email.split("@")[0]}@{suggestion}?
          </button>
        )}
      </div>

      {formError && <p className="text-xs text-red-500">{formError}</p>}

      <div className="flex items-center justify-end gap-3 pt-6 border-t border-gray-100">
        <button type="button" onClick={onCancel}
          className="px-5 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer">
          Cancel
        </button>
        <button type="submit" disabled={saving || (touched.submit && !valid) || checking}
          className="px-6 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-sm shadow-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed">
          {saving ? "Saving…" : mode === "add" ? "+ Create Agency" : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
