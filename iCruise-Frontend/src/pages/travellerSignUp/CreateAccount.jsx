import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useState, useEffect, useRef } from "react";
import { Eye, EyeOff, User, Mail, Lock, Phone } from "lucide-react";
import { useTranslation } from "react-i18next";
import logo from "../../assets/icruise-logo.png";
import loginBack from "../../assets/feature-left-arrow.png";
import illustration from "../../assets/happy-travelers.png";
import dropdownIcon from "../../assets/lang-arrow.png";
import { translateToEnglish } from "../../utils/translateToEnglish";
import { EMAIL_ERROR_KEYS, emailProblem, sanitizeEmail } from "../../utils/emailDomains";
import { CC_DIGITS } from "../../utils/phoneCountries";

const API = import.meta.env.VITE_API_BASE_URL;


// Country code → expected local digit count

const SPECIAL = /[@$!%*?&_#^~]/;

// Security question keys (display via t(), English text for DB)
const QUESTION_KEYS = [
  "sq_placeholder","sq_born","sq_pet","sq_school","sq_mother",
  "sq_car","sq_book","sq_food","sq_country","sq_sport","sq_sibling","sq_street",
];
const QUESTION_EN = {
  sq_born:"What city were you born in?",
  sq_pet:"What is the name of your first pet?",
  sq_school:"What was the name of your primary school?",
  sq_mother:"What is your mother's maiden name?",
  sq_car:"What was the make of your first car?",
  sq_book:"What is your favourite book?",
  sq_food:"What is your favourite food?",
  sq_country:"What is your favourite country?",
  sq_sport:"What sport did you play growing up?",
  sq_sibling:"What is the middle name of your eldest sibling?",
  sq_street:"What street did you grow up on?",
};

// ── Validators — return translation keys (or {key,values} for dynamic) ───────
const validateName = (val) => {
  if (!val.trim()) return "err_name_required";
  if (!/^[a-zA-Z\u0600-\u06FF\s]+$/.test(val)) return "err_name_letters_only";
  const lower = val.toLowerCase().replace(/\s+/g, "");
  for (let i = 0; i <= lower.length - 4; i++) {
    let asc = true, desc = true;
    for (let j = i; j < i + 3; j++) {
      if (lower.charCodeAt(j+1) !== lower.charCodeAt(j)+1) asc = false;
      if (lower.charCodeAt(j+1) !== lower.charCodeAt(j)-1) desc = false;
    }
    if (asc || desc) return "err_name_sequential";
  }
  return "";
};

const validatePhone = (val) => {
  const v = val.trim();
  if (!v) return "err_phone_required";
  if (!v.startsWith("+")) return "err_phone_country_code";
  const digits = v.slice(1).replace(/[\s\-()]/g, "");
  if (!/^\d+$/.test(digits)) return "err_phone_digits_only";
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    if (CC_DIGITS[code] !== undefined) {
      const local = digits.slice(len);
      const expected = CC_DIGITS[code];
      if (local.length !== expected)
        return { key: "err_phone_digits_count", values: { code, expected, entered: local.length } };
      return "";
    }
  }
  if (digits.length < 7 || digits.length > 15) return "err_phone_invalid";
  return "";
};

// Email rules + typing filter shared with the booking forms (utils/emailDomains)
const validateEmail = (val) => {
  const problem = emailProblem(val);
  return problem ? EMAIL_ERROR_KEYS[problem] : "";
};

const validatePassword = (val) => {
  if (!val) return "err_password_required";
  if (val.length < 8) return "err_password_min";
  if (val.length > 128) return "err_password_max";
  if (!/[A-Z]/.test(val)) return "err_password_upper";
  if (!/[a-z]/.test(val)) return "err_password_lower";
  if (!/[0-9]/.test(val)) return "err_password_number";
  if (!SPECIAL.test(val)) return "err_password_special";
  for (let i = 0; i < val.length - 1; i++)
    if (SPECIAL.test(val[i]) && SPECIAL.test(val[i+1])) return "err_password_consecutive";
  return "";
};

const validateConfirmPassword = (val, pwd) => {
  if (!val) return "err_confirm_required";
  if (val !== pwd) return "err_confirm_match";
  return "";
};

export default function CreateAccount() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirectAfterLogin = searchParams.get("redirect");
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === "ar";

  const [open, setOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [selectedKey, setSelectedKey] = useState("sq_placeholder");

  // Coming back from the OTP step ("Back" / "Sign Up Again") keeps the email
  const [formData, setFormData] = useState({
    name: "", mobile: "", email: location.state?.prefillEmail || "", password: "",
    confirmPassword: "", securityQuestionKey: "", answer: "", agreed: false,
  });

  const [errors, setErrors] = useState({
    name: "", mobile: "", email: "", password: "",
    confirmPassword: "", securityQuestion: "", answer: "", agreed: "",
  });

  const [emailChecking, setEmailChecking] = useState(false);
  const emailDebounce = useRef(null);
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    const handler = () => setOpen(false);
    if (open) document.addEventListener("click", handler);
    return () => document.removeEventListener("click", handler);
  }, [open]);

  // ── Debounced email duplicate check ────────────────────────────────────────
  const checkEmailExists = (val) => {
    clearTimeout(emailDebounce.current);
    const formatErr = validateEmail(val);
    if (formatErr) { setErrors((e) => ({ ...e, email: formatErr })); return; }
    setEmailChecking(true);
    emailDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`${API}/auth/check-email?email=${encodeURIComponent(val.trim().toLowerCase())}`, { credentials: "include" });
        const data = await res.json();
        if (data.is_partner) {
          setErrors((e) => ({ ...e, email: "err_email_partner" }));
        } else if (data.exists) {
          setErrors((e) => ({ ...e, email: "err_email_exists" }));
        } else {
          setErrors((e) => ({ ...e, email: "" }));
        }
      } catch { /* silent */ }
      finally { setEmailChecking(false); }
    }, 600);
  };

  // ── Submit ─────────────────────────────────────────────────────────────────
  const runAllValidations = () => {
    // DB-level email errors (from check-email debounce) must survive this call —
    // validateEmail only checks format, so if the DB check already flagged the
    // email we must keep that error instead of clearing it.
    const dbEmailError =
      errors.email === "err_email_exists" || errors.email === "err_email_partner"
        ? errors.email
        : "";
    const e = {
      name: validateName(formData.name),
      mobile: validatePhone(formData.mobile),
      email: validateEmail(formData.email) || dbEmailError,
      password: validatePassword(formData.password),
      confirmPassword: validateConfirmPassword(formData.confirmPassword, formData.password),
      securityQuestion: !formData.securityQuestionKey ? "err_security_question" : "",
      answer: !formData.answer.trim() ? "err_answer_required" : "",
      agreed: formData.agreed ? "" : "err_terms",
    };
    setErrors(e);
    return Object.values(e).every((v) => !v);
  };

  const handleSubmit = async () => {
    // Block submit while the email DB check is still in flight
    if (emailChecking) {
      setErrors((e) => ({ ...e, email: "err_email_checking" }));
      return;
    }
    if (!runAllValidations()) return;
    setTranslating(true);
    // Translate Arabic user input to English before storing
    const [englishName, englishAnswer] = await Promise.all([
      translateToEnglish(formData.name),
      translateToEnglish(formData.answer),
    ]);
    setTranslating(false);
    setLoading(true);
    setApiError("");
    try {
      const body = new URLSearchParams({
        name: englishName,
        phone_number: formData.mobile,
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        conform_password: formData.confirmPassword,
        security_question: QUESTION_EN[formData.securityQuestionKey] || "",
        security_answer: englishAnswer,
        preferred_language: i18n.language,
      });
      const res = await fetch(`${API}/auth/signup`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });
      const data = await res.json();
      if (res.ok) {
        navigate("/create-account-verification", { state: { email: formData.email, redirectAfterLogin } });
      } else if (res.status === 409) {
        if (data.detail === "already_a_partner") {
          setErrors((prev) => ({ ...prev, email: "err_email_partner" }));
          setApiError("already_partner");
        } else if (data.detail === "Phone already exists") {
          setErrors((prev) => ({ ...prev, mobile: "err_phone_exists" }));
          setApiError("phone_already_registered");
        } else {
          setErrors((prev) => ({ ...prev, email: "err_email_exists" }));
          setApiError("already_registered");
        }
      } else {
        setApiError(data.detail || "Registration failed. Please try again.");
      }
    } catch {
      setApiError("Server error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // ── Display helpers ────────────────────────────────────────────────────────
  const errMsg = (err) => {
    if (!err) return null;
    const msg = typeof err === "object" ? t(err.key, err.values) : t(err);
    return <p className="text-[#FF0D0D] text-xs mt-1">{msg}</p>;
  };

  const fieldBox = (hasErr) =>
    `flex items-center bg-white py-3 border rounded-lg focus-within:ring-2 px-3 mt-1 ${
      hasErr ? "border-[#FF0D0D] focus-within:ring-red-300" : "border-gray-300 focus-within:ring-blue-400"
    }`;
  const iconCls = (hasErr) => `shrink-0 ${isRTL ? "ml-2" : "mr-2"} ${hasErr ? "text-[#FF0D0D]" : "text-gray-500 opacity-60"}`;
  const labelCls = (hasErr) => `text-sm ${hasErr ? "text-[#FF0D0D]" : "text-[#030229]"}`;

  const btnLabel = translating ? t("translating_btn") : loading ? t("creating_account_btn") : t("create_account_btn");

  return (
    <div className="flex h-dvh md:h-screen overflow-hidden bg-[#F4F7FB]" dir={isRTL ? "rtl" : "ltr"}>

      {/* Left — scrollable */}
      <div className="flex flex-col w-full lg:w-[50%] overflow-y-auto px-10 lg:px-12 py-6">

        {/* Logo */}
        <div className="flex items-center gap-2 mb-3 cursor-pointer w-fit" onClick={() => navigate("/")}>
          <img src={logo} alt="logo" className="h-9 w-9" />
          <div>
            <h2 className="text-sm font-bold text-blue-600">{t("iCruiseEgypt")}</h2>
            <p className="text-xs text-gray-500">{t("ai_powered_label")}</p>
          </div>
        </div>

        {/* Back */}
        <div
          className="flex items-center gap-2 pt-6 cursor-pointer text-gray-800 hover:text-gray-600 transition-colors"
          onClick={() => navigate(-1)}
        >
          <img src={loginBack} alt="back" className={`w-4 h-4 ${isRTL ? "rotate-180" : ""}`} />
          <span className="text-sm font-medium">{t("back")}</span>
        </div>

        {/* Form */}
        <div className="flex flex-1 flex-col justify-center py-4">
          <div className="mb-6 flex flex-col items-center text-center">
            <img src={logo} alt="logo" className="h-14 w-14 mb-3" />
            <h1 className="text-3xl font-semibold text-[#313131]">{t("signup_title")}</h1>
            <p className="text-sm text-gray-500 mt-1">{t("signup_subtitle")}</p>
          </div>

          <div className="space-y-3 mt-3">

            {/* Full Name + Mobile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className={labelCls(errors.name)}>{t("full_name")} <span className="text-red-500">*</span></label>
                <div className={fieldBox(errors.name)}>
                  <User size={16} className={iconCls(errors.name)} />
                  <input
                    placeholder="John Doe"
                    value={formData.name}
                    className="bg-transparent outline-none text-sm w-full"
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({ ...formData, name: val });
                      setErrors({ ...errors, name: validateName(val) });
                    }}
                    onBlur={() => setErrors({ ...errors, name: validateName(formData.name) })}
                  />
                </div>
                {errMsg(errors.name)}
              </div>

              <div>
                <label className={labelCls(errors.mobile)}>{t("mobile_number")} <span className="text-red-500">*</span></label>
                <div className={fieldBox(errors.mobile)}>
                  <Phone size={16} className={iconCls(errors.mobile)} />
                  <input
                    placeholder="+91 9876543210"
                    value={formData.mobile}
                    className="bg-transparent outline-none text-sm w-full"
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({ ...formData, mobile: val });
                      setErrors({ ...errors, mobile: validatePhone(val) });
                    }}
                    onBlur={() => setErrors({ ...errors, mobile: validatePhone(formData.mobile) })}
                  />
                </div>
                {errMsg(errors.mobile)}
                {!errors.mobile && !formData.mobile && (
                  <p className="text-[10px] text-gray-400 mt-1">{t("phone_hint")}</p>
                )}
              </div>
            </div>

            {/* Email */}
            <div>
              <div className="flex items-center justify-between">
                <label className={labelCls(errors.email)}>{t("email_address")} <span className="text-red-500">*</span></label>
                <span className="text-[10px] text-gray-400">{t("email_hint")} · <span className="text-blue-400">{t("english_only")}</span></span>
              </div>
              <div className={fieldBox(errors.email)}>
                <Mail size={16} className={iconCls(errors.email)} />
                <input
                  type="text"
                  placeholder="you@gmail.com"
                  value={formData.email}
                  className="bg-transparent outline-none text-sm w-full"
                  dir="ltr"
                  onChange={(e) => {
                    const val = sanitizeEmail(e.target.value);
                    setFormData({ ...formData, email: val });
                    checkEmailExists(val);
                  }}
                  onBlur={() => checkEmailExists(formData.email)}
                />
                {emailChecking && <span className="text-[10px] text-gray-400 mx-2 shrink-0">{t("email_checking")}</span>}
              </div>
              {errMsg(errors.email)}
            </div>

            {/* Password + Confirm */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className={labelCls(errors.password)}>{t("password")} <span className="text-red-500">*</span></label>
                <div className={`${fieldBox(errors.password)} justify-between`}>
                  <div className="flex items-center gap-2 w-full">
                    <Lock size={16} className={iconCls(errors.password)} />
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      value={formData.password}
                      className="bg-transparent outline-none text-sm w-full"
                      dir="ltr"
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({ ...formData, password: val });
                        setErrors({
                          ...errors,
                          password: validatePassword(val),
                          confirmPassword: formData.confirmPassword
                            ? validateConfirmPassword(formData.confirmPassword, val)
                            : errors.confirmPassword,
                        });
                      }}
                      onBlur={() => setErrors({ ...errors, password: validatePassword(formData.password) })}
                    />
                  </div>
                  <button type="button" onClick={() => setShowPassword(!showPassword)}
                    className={errors.password ? "text-[#FF0D0D]" : "opacity-60"}>
                    {showPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                </div>
                {errMsg(errors.password)}
              </div>

              <div>
                <label className={labelCls(errors.confirmPassword)}>{t("confirm_password")} <span className="text-red-500">*</span></label>
                <div className={`${fieldBox(errors.confirmPassword)} justify-between`}>
                  <div className="flex items-center gap-2 w-full">
                    <Lock size={16} className={iconCls(errors.confirmPassword)} />
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="••••••••"
                      value={formData.confirmPassword}
                      className="bg-transparent outline-none text-sm w-full"
                      dir="ltr"
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({ ...formData, confirmPassword: val });
                        setErrors({ ...errors, confirmPassword: validateConfirmPassword(val, formData.password) });
                      }}
                      onBlur={() => setErrors({
                        ...errors,
                        confirmPassword: validateConfirmPassword(formData.confirmPassword, formData.password),
                      })}
                    />
                  </div>
                  <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className={errors.confirmPassword ? "text-[#FF0D0D]" : "opacity-60"}>
                    {showConfirmPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                </div>
                {errors.confirmPassword
                  ? errMsg(errors.confirmPassword)
                  : formData.confirmPassword && formData.confirmPassword === formData.password
                    ? <p className="text-green-500 text-xs mt-1">{t("passwords_match_success")}</p>
                    : null}
              </div>
            </div>

            {/* Security Question */}
            <div>
              <label className={labelCls(errors.securityQuestion)}>
                {t("security_question")} <span className="text-red-500">*</span>
              </label>
              <div className="relative z-10 mt-1">
                <div
                  onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
                  className={`flex items-center justify-between bg-white py-3 border rounded-lg px-4 cursor-pointer transition ${
                    errors.securityQuestion ? "border-[#FF0D0D]" : "border-gray-300 hover:border-blue-400"
                  }`}
                >
                  <span className={`text-sm ${selectedKey === "sq_placeholder" ? "text-gray-400" : "text-[#374151]"}`}>
                    {t(selectedKey)}
                  </span>
                  <img src={dropdownIcon} className={`w-3.5 h-2 opacity-60 transition-transform ${open ? "rotate-180" : ""}`} />
                </div>
                {open && (
                  <div className="absolute w-full bg-white border rounded-md shadow-lg mt-1 max-h-48 overflow-y-auto z-20">
                    {QUESTION_KEYS.map((key, i) => (
                      <div
                        key={key}
                        onClick={() => {
                          setSelectedKey(key);
                          setFormData({ ...formData, securityQuestionKey: i === 0 ? "" : key });
                          setErrors({ ...errors, securityQuestion: i === 0 ? "err_security_question" : "" });
                          setOpen(false);
                        }}
                        className={`px-4 py-2 text-sm cursor-pointer hover:bg-blue-50 ${
                          i === 0 ? "text-gray-400" : "text-[#374151]"
                        }`}
                      >
                        {t(key)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {errMsg(errors.securityQuestion)}
            </div>

            {/* Answer */}
            <div>
              <label className={labelCls(errors.answer)}>{t("your_answer")} <span className="text-red-500">*</span></label>
              <input
                placeholder={t("type_answer_placeholder")}
                value={formData.answer}
                className={`py-3 w-full rounded-lg px-4 border text-sm focus:ring-2 outline-none mt-1 ${
                  errors.answer
                    ? "border-[#FF0D0D] bg-red-50 focus:ring-red-300"
                    : "bg-white border-gray-300 focus:ring-blue-400"
                }`}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormData({ ...formData, answer: val });
                  setErrors({ ...errors, answer: val.trim() ? "" : "err_answer_required" });
                }}
                onBlur={() => setErrors({
                  ...errors,
                  answer: formData.answer.trim() ? "" : "err_answer_required",
                })}
              />
              {errMsg(errors.answer)}
            </div>

            {/* Terms */}
            <div>
              <div className="flex items-center gap-2 text-sm text-[#374151]">
                <input
                  type="checkbox"
                  checked={formData.agreed}
                  className="w-4 h-4 accent-[#2563EB] shrink-0"
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFormData({ ...formData, agreed: checked });
                    setErrors({ ...errors, agreed: checked ? "" : "err_terms" });
                  }}
                />
                <p>
                  {t("terms_agree")}{" "}
                  <span className="text-[#2563EB] cursor-pointer hover:underline">{t("terms_of_use")}</span>{" "}
                  {t("and")}{" "}
                  <span className="text-[#2563EB] cursor-pointer hover:underline">{t("privacy_policy")}</span>.
                </p>
              </div>
              {errMsg(errors.agreed)}
            </div>

            {/* Submit */}
            <div className="mt-4">
              {apiError === "already_partner" ? (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2 flex items-center justify-between gap-2">
                  <p className="text-[#FF0D0D] text-xs">You are already registered as a partner. You cannot sign up as a traveler.</p>
                  <button
                    type="button"
                    onClick={() => navigate("/admin-partner-login")}
                    className="text-xs text-white bg-[#3869EB] px-3 py-1 rounded-md hover:bg-[#2952C2] transition shrink-0"
                  >
                    Partner Login
                  </button>
                </div>
              ) : apiError === "already_registered" ? (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2 flex items-center justify-between gap-2">
                  <p className="text-[#FF0D0D] text-xs">This email is already registered.</p>
                  <button
                    type="button"
                    onClick={() => navigate("/login")}
                    className="text-xs text-white bg-[#3869EB] px-3 py-1 rounded-md hover:bg-[#2952C2] transition shrink-0"
                  >
                    Go to Login
                  </button>
                </div>
              ) : apiError === "phone_already_registered" ? (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2 flex items-center justify-between gap-2">
                  <p className="text-[#FF0D0D] text-xs">{t("err_phone_exists")}</p>
                  <button
                    type="button"
                    onClick={() => navigate("/login")}
                    className="text-xs text-white bg-[#3869EB] px-3 py-1 rounded-md hover:bg-[#2952C2] transition shrink-0"
                  >
                    Go to Login
                  </button>
                </div>
              ) : apiError ? (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2">
                  <p className="text-[#FF0D0D] text-xs">{apiError}</p>
                </div>
              ) : null}
              <button
                onClick={handleSubmit}
                disabled={loading || translating}
                className="w-full py-3 rounded-lg text-white text-base font-medium transition bg-[#3869EB] hover:opacity-90 cursor-pointer disabled:opacity-60"
              >
                {btnLabel}
              </button>
            </div>

            <p className="text-center text-sm text-[#313131]">
              {t("already_have_account")}{" "}
              <span onClick={() => navigate("/login")} className="text-[#FF8682] cursor-pointer hover:underline">
                {t("Login")}
              </span>
            </p>

          </div>
        </div>
      </div>

      {/* Right illustration */}
      <div className="hidden lg:flex w-[50%] items-center justify-center">
        <img src={illustration} className="w-[75%] object-contain" />
      </div>

    </div>
  );
}
