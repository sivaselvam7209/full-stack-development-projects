// Email providers accepted for new accounts — traveler signup and partners the
// admin adds. One list, so both places accept exactly the same addresses.
export const ALLOWED_EMAIL_DOMAINS = [
  // Common global
  "gmail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "yahoo.com", "yahoo.co.in", "yahoo.co.uk",
  "icloud.com", "me.com", "mac.com",
  "aol.com", "protonmail.com", "proton.me",
  "zoho.com", "gmx.com", "yandex.com", "mail.com",
  // India
  "rediffmail.com", "indiatimes.com", "in.com",
  // Custom
  "thestackly.com",
];

export const isAllowedEmailDomain = (email) =>
  ALLOWED_EMAIL_DOMAINS.includes(String(email || "").trim().split("@")[1]?.toLowerCase());

export const EMAIL_DOMAIN_ERROR = "Domain not allowed. Use a personal email like gmail.com or outlook.com.";

// The signup form's email rules, shared by every traveler email field (signup,
// booking, Seshat AI booking): "" when valid, else what's wrong with it.
export const emailProblem = (value) => {
  const v = String(value || "").trim();
  if (!v) return "required";
  if (!v.includes("@")) return "at";
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(v)) return "invalid";
  if (!isAllowedEmailDomain(v)) return "domain";
  return "";
};

// Signup's i18n keys for each problem (locales/*/translation.json)
export const EMAIL_ERROR_KEYS = {
  required: "err_email_required",
  at: "err_email_at",
  invalid: "err_email_invalid",
  domain: "err_email_domain",
};

// The same messages, for forms that pick English / Arabic themselves
const EMAIL_MESSAGES = {
  en: {
    required: "Email address is required.",
    at: "Email must contain \"@\".",
    invalid: "Please enter a valid email address.",
    domain: EMAIL_DOMAIN_ERROR,
  },
  ar: {
    required: "البريد الإلكتروني مطلوب.",
    at: "يجب أن يحتوي البريد الإلكتروني على \"@\".",
    invalid: "يرجى إدخال بريد إلكتروني صالح.",
    domain: "النطاق غير مسموح به. استخدم بريداً شخصياً مثل gmail.com أو outlook.com.",
  },
};
export const emailMessage = (problem, isAr = false) => (problem ? EMAIL_MESSAGES[isAr ? "ar" : "en"][problem] : "");

// Signup's typing filter: only characters an email can have, and a single "@"
export const sanitizeEmail = (value) => {
  let hasAt = false;
  return String(value || "").split("").filter((ch) => {
    if (ch === "@") { if (hasAt) return false; hasAt = true; return true; }
    return /[a-zA-Z0-9._%+-]/.test(ch);
  }).join("");
};
