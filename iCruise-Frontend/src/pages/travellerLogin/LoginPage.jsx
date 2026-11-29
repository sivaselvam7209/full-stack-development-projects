import { useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams, useLocation, Link } from "react-router-dom";
import { Eye, EyeOff, Mail, Lock, RotateCcw, Volume2 } from "lucide-react";
import { LuCircleHelp } from "react-icons/lu";
import { useTranslation } from "react-i18next";
import container from "../../assets/congrats-login.png";
import cruiseImage from "../../assets/loginCruiseimg.png";
import Loginlogo from "../../assets/icruise-logo.png";
import microsoftIcon from "../../assets/LoginMs.png";
import GoogleIcon from "../../assets/LoginGoogle.png";
import SuccessModal from "./SuccessModal";
import DeviceSignInModal from "../../components/DeviceSignInModal";
import { usesCodeSignIn } from "../../utils/codeSignIn";

const API = import.meta.env.VITE_API_BASE_URL;

const ALLOWED_DOMAINS = [
  // Common global
  "gmail.com","outlook.com","hotmail.com","live.com","msn.com",
  "yahoo.com","yahoo.co.in","yahoo.co.uk",
  "icloud.com","me.com","mac.com",
  "aol.com","protonmail.com","proton.me",
  "zoho.com","gmx.com","yandex.com","mail.com",
  // India
  "rediffmail.com","indiatimes.com","in.com",
  // Custom
  "thestackly.com",
];

// Strip invalid characters: only allow letters, digits, . _ % + - and ONE @
const sanitizeEmail = (value) => {
  let hasAt = false;
  return value.split("").filter((ch) => {
    if (ch === "@") {
      if (hasAt) return false; // block second @
      hasAt = true;
      return true;
    }
    return /[a-zA-Z0-9._%+\-]/.test(ch);
  }).join("");
};

// Return translation keys so t() can render them in any language
const validateEmail = (val) => {
  if (!val.trim()) return "err_email_required";
  if (!val.includes("@")) return "err_email_at";
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(val.trim())) return "err_email_invalid";
  const domain = val.trim().split("@")[1]?.toLowerCase();
  if (!ALLOWED_DOMAINS.includes(domain)) return "err_email_domain";
  return "";
};

const validatePassword = (val) => {
  if (!val) return "err_password_required";
  if (val.length < 8) return "err_password_min";
  if (val.length > 128) return "err_password_max";
  if (!/[A-Z]/.test(val)) return "err_password_upper";
  if (!/[a-z]/.test(val)) return "err_password_lower";
  if (!/[0-9]/.test(val)) return "err_password_number";
  if (!/[@$!%*?&_#^~]/.test(val)) return "err_password_special";
  return "";
};

const LoginPage = () => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === "ar";
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);

  // Field-level errors
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [captchaError, setCaptchaError] = useState("");
  const [apiError, setApiError] = useState(""); // server errors
  const [isPartnerBlocked, setIsPartnerBlocked] = useState(false);

  // CAPTCHA
  const [captchaId, setCaptchaId] = useState("");
  const [captchaText, setCaptchaText] = useState("");
  const [captchaInput, setCaptchaInput] = useState("");
  const [captchaLoading, setCaptchaLoading] = useState(false);

  // Account-locked modal
  const [showLockedModal, setShowLockedModal] = useState(false);
  const [lockedMsg, setLockedMsg] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [passwordExpired, setPasswordExpired] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  // Google / Microsoft sign-in with a code (the test server's http://<IP>)
  const [codeSignIn, setCodeSignIn] = useState(null);

  // Security question recovery (shown after account lockout)
  const [showSecurityQ, setShowSecurityQ]       = useState(false);
  const [securityQuestion, setSecurityQuestion] = useState("");   // selected question text
  const [securityAnswer, setSecurityAnswer]     = useState("");
  const [securityError, setSecurityError]       = useState("");
  const [securityLoading, setSecurityLoading]   = useState(false);

  // Submitted/stored value stays the canonical English text (matches what's
  // saved at signup) — only the visible label is translated via SECURITY_QUESTION_KEYS.
  const SECURITY_QUESTION_KEYS = [
    "sq_born", "sq_pet", "sq_school", "sq_mother", "sq_car",
    "sq_book", "sq_food", "sq_country", "sq_sport", "sq_sibling", "sq_street",
  ];
  const SECURITY_QUESTIONS = [
    "What city were you born in?",
    "What is the name of your first pet?",
    "What was the name of your primary school?",
    "What is your mother's maiden name?",
    "What was the make of your first car?",
    "What is your favourite book?",
    "What is your favourite food?",
    "What is your favourite country?",
    "What sport did you play growing up?",
    "What is the middle name of your eldest sibling?",
    "What street did you grow up on?",
  ];

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const handleRedirect = useCallback(() => {
    const redirect = searchParams.get("redirect");
    const target = redirect
      ? decodeURIComponent(redirect)
      : (location.state?.from === "explore" ? "/explore" : "/dashboardTraveller");
    window.location.replace(target);
  }, [searchParams, location.state]);

  // Google / Microsoft sign-in: their own page, or — where they won't send the
  // sign-in back (the test server's http://<IP>) — a code (DeviceSignInModal)
  const startSocialLogin = (provider) => {
    setApiError("");
    if (usesCodeSignIn()) {
      setCodeSignIn(provider);
      return;
    }
    window.location.href = `${API}/auth/${provider}/login`;
  };

  // Auto-show success modal after a Google / Microsoft sign-in redirect
  useEffect(() => {
    if (searchParams.get("google") === "success" || searchParams.get("microsoft") === "success") {
      setShowSuccess(true);
      window.history.replaceState({}, "", "/login");
    }
    if (searchParams.get("error") === "google_failed") {
      setApiError("Google login failed. Please try again.");
      window.history.replaceState({}, "", "/login");
    }
    if (searchParams.get("error") === "microsoft_failed") {
      setApiError("Microsoft login failed. Please try again.");
      window.history.replaceState({}, "", "/login");
    }
  }, [searchParams]);

  // ── CAPTCHA ──────────────────────────────────────────────────
  const fetchCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    setCaptchaInput("");
    try {
      const res = await fetch(`${API}/auth/captcha`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setCaptchaId(data.captcha_id);
      setCaptchaText(data.captcha_text);
    } catch {
      setCaptchaText("ERR");
      setCaptchaId("");
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  // Auto-redirect if already logged in — skip the form entirely.
  // IMPORTANT: the auth cookie can outlive sessionStorage (e.g. a new tab), so we
  // must (re)hydrate icruise_role here. Without it, ProtectedRoute on the target
  // page sees no role and bounces back to /login → infinite redirect loop.
  useEffect(() => {
    fetch(`${API}/auth/me`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(user => {
        if (user) {
          sessionStorage.setItem("icruise_role", user.role || "traveler");
          handleRedirect();
        } else {
          setCheckingAuth(false);
        }
      })
      .catch(() => {
        setCheckingAuth(false);
      });
  }, [handleRedirect]);

  useEffect(() => {
    fetchCaptcha();
    const savedEmail = localStorage.getItem("icruise_remembered_email");
    if (savedEmail) {
      setEmail(savedEmail);
      setRememberMe(true);
    }
  }, [fetchCaptcha]);

  const speakCaptcha = () => {
    if (!captchaText || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(captchaText.split("").join("  "));
    utterance.rate = 0.45;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  };

  // ── Login ───────────────────────────────────────────────────────
  const handleLogin = async () => {
    // Run all validations
    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    const cErr = !captchaInput.trim() ? "err_captcha_required" : "";

    setEmailError(eErr);
    setPasswordError(pErr);
    setCaptchaError(cErr);
    setApiError("");
    setPasswordExpired(false);
    setIsPartnerBlocked(false);

    if (eErr || pErr || cErr) return;

    setLoading(true);
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          captcha_id: captchaId,
          captcha_value: captchaInput,
          remember_me: rememberMe,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        sessionStorage.setItem("icruise_role", data.role || "traveler");
        if (rememberMe) {
          localStorage.setItem("icruise_remembered_email", email.trim().toLowerCase());
        } else {
          localStorage.removeItem("icruise_remembered_email");
        }
        setShowSuccess(true);
      } else if (res.status === 429) {
        // Account locked — go directly to security question (skip lock-time screen)
        setApiError("Account temporarily locked. Please verify your security question to reset your password.");
        setLockedMsg("Account temporarily locked. Please verify your security question.");
        setShowLockedModal(true);
        setShowSecurityQ(true);   // jump straight to security question form
        setSecurityQuestion("");  // reset dropdown
        setSecurityAnswer("");
        setSecurityError("");
        fetchCaptcha();
      } else if (res.status === 400) {
        // CAPTCHA failed — show error right below the captcha box
        setCaptchaError(data.detail || "Invalid CAPTCHA. Please refresh and try again.");
        setCaptchaInput("");
        fetchCaptcha();
      } else if (res.status === 403 && data.detail === "partner_account") {
        setIsPartnerBlocked(true);
        fetchCaptcha();
      } else if (res.status === 403 && data.detail === "password_expired") {
        setPasswordExpired(true);
        fetchCaptcha();
      } else {
        // Show remaining attempts inline (e.g. "Invalid email or password. 2 attempt(s) remaining before account is locked.")
        setApiError(data.detail || "Invalid email or password.");
        fetchCaptcha();
      }
    } catch {
      setApiError("Unable to connect. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !loading && !captchaLoading) handleLogin();
  };

  const handleSecuritySubmit = async () => {
    if (!securityQuestion) { setSecurityError(t("err_security_question")); return; }
    if (!securityAnswer.trim()) { setSecurityError(t("err_answer_required")); return; }
    setSecurityLoading(true); setSecurityError("");
    try {
      const res = await fetch(`${API}/auth/verify-security-question`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), question: securityQuestion, answer: securityAnswer.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        // OTP already sent by backend — skip email step, go straight to OTP entry
        setShowLockedModal(false);
        setShowSecurityQ(false);
        navigate("/forgot-password", {
          state: { email: email.trim().toLowerCase(), fromLockout: true },
          replace: true,
        });
      } else {
        setSecurityError(data.detail || t("err_incorrect_answer"));
      }
    } catch { setSecurityError(t("wo_server_error_retry")); }
    finally { setSecurityLoading(false); }
  };

  // ── Render ────────────────────────────────────────────────────────
  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#0160B5]" />
      </div>
    );
  }

  return (
    <div className="flex h-dvh md:h-screen overflow-hidden bg-[#f1f2f5]" dir={isRTL ? "rtl" : "ltr"}>

      {/* ── Left panel ── */}
      <div className="flex w-full min-w-0 flex-col px-8 py-4 md:w-[40%] lg:px-12 overflow-y-auto">

        {/* Brand */}
        <div className="flex items-center gap-2 mb-3 cursor-pointer w-fit" onClick={() => navigate("/")}>
          <img src={Loginlogo} alt="logo" className="h-8 w-8" />
          <div>
            <h2 className="text-sm font-bold text-blue-600">{t("iCruiseEgypt")}</h2>
            <p className="text-xs text-gray-500">{t("ai_powered_label")}</p>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-center">

          {/* Heading */}
          <div className="mb-4 flex flex-col items-center text-center">
            <img src={Loginlogo} alt="logo" className="h-10 w-10 mb-2" />
            <h1 className="text-2xl font-semibold text-[#313131]">{t("welcome_to_icruise")}</h1>
            <p className="text-xs text-gray-500 mt-0.5">{t("login_page_subtitle")}</p>
          </div>

          {/* Email */}
          <div className="mb-2">
            <div className="flex items-center justify-between">
              <label className={`text-sm ${emailError ? "text-[#FF0D0D]" : "text-[#030229]"}`}>
                {t("email_address")}
              </label>
              <span className="text-[10px] text-gray-400">{t("email_hint")} · <span className="text-blue-400">{t("english_only")}</span></span>
            </div>
            <div className="relative mt-1">
              <Mail className={`absolute left-3 top-2.5 ${emailError ? "text-[#FF0D0D]" : "text-[#030229]"}`} size={16} />
              <input
                type="text"
                placeholder="example@gmail.com"
                value={email}
                dir="ltr"
                onChange={(e) => {
                  const clean = sanitizeEmail(e.target.value);
                  setEmail(clean);
                  setEmailError(validateEmail(clean));
                }}
                onBlur={() => setEmailError(validateEmail(email))}
                onKeyDown={handleKeyDown}
                className={`w-full pl-9 pr-3 py-2 border rounded-lg bg-white focus:outline-none text-sm ${
                  emailError ? "border-[#FF0D0D] focus:ring-2 focus:ring-red-300" : "border-gray-300 focus:ring-2 focus:ring-blue-400"
                }`}
              />
            </div>
            {emailError && <p className="text-[#FF0D0D] text-xs mt-1">{t(emailError)}</p>}
          </div>

          {/* Password */}
          <div className="mb-1">
            <label className={`text-sm ${passwordError ? "text-[#FF0D0D]" : "text-[#030229]"}`}>{t("password")}</label>
            <div className="relative mt-1">
              <Lock className={`absolute left-3 top-2.5 ${passwordError ? "text-[#FF0D0D]" : "text-[#030229]"}`} size={16} />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                dir="ltr"
                onChange={(e) => { setPassword(e.target.value); setPasswordError(validatePassword(e.target.value)); }}
                onBlur={() => setPasswordError(validatePassword(password))}
                onKeyDown={handleKeyDown}
                placeholder="••••••••"
                className={`w-full pl-9 pr-9 py-2 rounded-lg bg-white focus:outline-none border text-sm ${
                  passwordError ? "border-[#FF0D0D] focus:ring-2 focus:ring-red-300" : "border-gray-300 focus:ring-2 focus:ring-blue-400"
                }`}
              />
              <button type="button" onClick={() => setShowPassword((p) => !p)}
                className={`absolute right-3 top-2.5 ${passwordError ? "text-[#FF0D0D]" : "text-[#030229]"}`}>
                {showPassword ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
            </div>
            {passwordError && <p className="text-[#FF0D0D] text-xs mt-1">{t(passwordError)}</p>}
            {!passwordError && (
              <p className="text-[10px] text-gray-400 mt-1 flex items-center gap-1">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                {t("lp_password_valid_45")}
              </p>
            )}
          </div>

          {isPartnerBlocked && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-1 mb-1 flex items-center justify-between gap-2">
              <p className="text-[#FF0D0D] text-xs">You are registered as a partner. Traveler login is not allowed for partner accounts.</p>
              <button
                type="button"
                onClick={() => navigate("/admin-partner-login")}
                className="text-xs text-white bg-[#3869EB] px-3 py-1 rounded-md hover:bg-[#2952C2] transition shrink-0"
              >
                Partner Login
              </button>
            </div>
          )}

          {apiError && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-1 mb-1">
              <p className="text-[#FF0D0D] text-xs">{apiError}</p>
            </div>
          )}

          {passwordExpired && (
            <div className="bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 mt-1 mb-1">
              <p className="text-amber-800 text-sm font-semibold mb-1">Password change required</p>
              <p className="text-amber-700 text-xs mb-2">
                Your password needs to be updated. A reset link has been sent to your email.
                Please reset your password to continue:
              </p>
              <Link
                to="/forgot-password"
                className="inline-block bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold px-4 py-1.5 rounded-lg transition-colors"
              >
                Reset Password →
              </Link>
            </div>
          )}

          {/* Remember me + Forgot */}
          <div className="flex items-center justify-between mb-3 text-sm mt-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)} className="accent-[#3869EB]" />
              <span className="text-xs">{t("remember_me")}</span>
            </label>
            <Link to="/forgot-password" className="text-xs text-[#FF8682] hover:underline">
              {t("forgot_password_link")}
            </Link>
          </div>

          {/* CAPTCHA */}
          <div className="bg-[#D5E7FF] p-3 rounded-xl border border-[#557CFF]">
            <div className="bg-white rounded-lg px-4 py-2 mb-2 text-center overflow-x-auto whitespace-nowrap text-[#333333] select-none shadow-inner font-sans">
              {captchaLoading
                ? <span className="text-gray-400 text-sm tracking-normal">Loading…</span>
                : <span className="text-base sm:text-xl tracking-[0.2em]">{captchaText}</span>
              }
            </div>
            <div className="flex gap-2">
              <input type="text" placeholder={t("captcha_placeholder")}
                value={captchaInput} dir="ltr"
                onChange={(e) => { setCaptchaInput(e.target.value); if (captchaError) setCaptchaError(""); }}
                onKeyDown={handleKeyDown} maxLength={8}
                className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
              />
              <div className="flex flex-col gap-0.5 text-gray-500 shrink-0">
                <button type="button" title={t("captcha_refresh")} onClick={fetchCaptcha} disabled={captchaLoading}
                  className="p-1 hover:bg-white rounded transition-colors disabled:opacity-40"><RotateCcw size={15} /></button>
                <button type="button" title={t("captcha_listen")} onClick={speakCaptcha}
                  className="p-1 hover:bg-white rounded transition-colors"><Volume2 size={15} /></button>
                <button type="button" title={t("captcha_help")}
                  className="p-1 hover:bg-white rounded transition-colors"><LuCircleHelp size={15} /></button>
              </div>
            </div>
            <div className="flex justify-between items-center mt-1.5 px-1">
              <a href="#" className="text-[10px] text-blue-500 hover:underline">Privacy & Terms</a>
              <span className="text-[10px] font-bold text-gray-500">reCAPTCHA</span>
            </div>
          </div>
          {captchaError && <p className="text-[#FF0D0D] text-xs mt-1">{t(captchaError)}</p>}

          <button className="w-full bg-[#3869EB] mt-3 text-white py-2 rounded-lg hover:bg-blue-700 transition disabled:opacity-60 disabled:cursor-not-allowed text-sm"
            onClick={handleLogin} disabled={loading || captchaLoading}>
            {loading ? t("logging_in_btn") : t("login_btn")}
          </button>

          <p className="text-center text-xs mt-2">
            {t("no_account")}{" "}
            <span className="text-[#FF8682] cursor-pointer hover:underline" onClick={() => navigate("/signup")}>
              {t("Signup")}
            </span>
          </p>

          <div className="flex items-center my-3">
            <div className="flex-1 h-px bg-gray-300" />
            <span className="mx-3 text-gray-500 text-xs">{t("or_login_with")}</span>
            <div className="flex-1 h-px bg-gray-300" />
          </div>

          {/* Google, then Microsoft */}
          <div className="grid grid-cols-2 gap-3">
            <button className="border border-[#3869EB] py-1.5 rounded-lg flex justify-center hover:bg-blue-50 transition"
              title="Login with Google" onClick={() => startSocialLogin("google")}>
              <img src={GoogleIcon} className="h-5 w-5" alt="Google" />
            </button>
            <button className="border border-[#3869EB] py-1.5 rounded-lg flex justify-center hover:bg-blue-50 transition"
              title="Login with Microsoft" onClick={() => startSocialLogin("microsoft")}>
              <img src={microsoftIcon} className="h-5 w-5" alt="Microsoft" />
            </button>
          </div>

        </div>
      </div>

      {/* ── Right panel ── */}
      <div className="relative hidden md:flex md:w-[60%] items-center justify-center overflow-hidden bg-[#f1f2f5]">
        <img src={cruiseImage} alt="cruise" className="w-full h-[95%] object-cover object-center" />
      </div>

      {codeSignIn && (
        <DeviceSignInModal
          provider={codeSignIn}
          role="traveler"
          onClose={() => setCodeSignIn(null)}
          onSignedIn={() => {
            setCodeSignIn(null);
            setShowSuccess(true);   // the same "Congratulations" as after the Google / Microsoft page
          }}
          onRefused={(detail) => {
            setCodeSignIn(null);
            setApiError(detail || t("device_error", { defaultValue: "Something went wrong. Please try again." }));
          }}
        />
      )}

      {showSuccess && (
        <SuccessModal
          mode={(searchParams.get("redirect") && searchParams.get("redirect").includes("explore")) || location.state?.from === "explore" ? "explore" : "dashboard"}
          onLogin={() => {
            const hasPendingAI = !!sessionStorage.getItem("seshat_pending_booking")
              || !!sessionStorage.getItem("active_booking");
            if (hasPendingAI) { window.location.href = "/"; return; }
            // Hard refresh so React state/session context is clean after login
            handleRedirect();
          }}
        />
      )}

      {/* Account Blocked Modal — Security Question recovery */}
      {showLockedModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-[420px] rounded-2xl p-7 relative shadow-2xl" dir={isRTL ? "rtl" : "ltr"}>

            {/* Close */}
            <button
              onClick={() => { setShowLockedModal(false); setShowSecurityQ(false); setSecurityAnswer(""); setSecurityQuestion(""); setSecurityError(""); }}
              className={`absolute ${isRTL ? "left-4" : "right-4"} top-4 text-gray-400 hover:text-gray-700 text-xl font-light cursor-pointer leading-none`}>
              ×
            </button>

            {/* Warning icon */}
            <div className="flex justify-center mb-4">
              <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                  <line x1="12" y1="9" x2="12" y2="13"/>
                  <line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
              </div>
            </div>

            {/* Title & description */}
            <h2 className="text-center text-[#1a1a2e] text-[20px] font-bold mb-2">{t("account_blocked_title")}</h2>
            <p className="text-center text-sm text-[#666666] leading-relaxed mb-5">
              {t("account_blocked_msg")}
            </p>

            {/* Security Question */}
            <div className="mb-3">
              <label className="block text-sm font-semibold text-[#1a1a2e] mb-1">{t("security_question")}</label>
              <div className="relative">
                <select
                  value={securityQuestion}
                  onChange={(e) => { setSecurityQuestion(e.target.value); setSecurityError(""); }}
                  className="w-full appearance-none border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-400 bg-white cursor-pointer text-gray-700"
                >
                  <option value="">{t("sq_placeholder")}</option>
                  {SECURITY_QUESTIONS.map((q, i) => (
                    <option key={q} value={q}>{isRTL ? t(SECURITY_QUESTION_KEYS[i]) : q}</option>
                  ))}
                </select>
                <svg className={`absolute ${isRTL ? "left-3" : "right-3"} top-3 pointer-events-none text-gray-400`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </div>
            </div>

            {/* Answer */}
            <div className="mb-1">
              <input
                type="text"
                value={securityAnswer}
                onChange={(e) => { setSecurityAnswer(e.target.value); setSecurityError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter" && !securityLoading) handleSecuritySubmit(); }}
                placeholder={t("sq_answer_placeholder")}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-400"
              />
              <p className="text-[11px] text-gray-400 mt-1">{t("sq_case_hint")}</p>
            </div>

            {securityError && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2 mb-1">
                <p className="text-red-500 text-xs">{securityError}</p>
              </div>
            )}

            {/* Verify button */}
            <button
              onClick={handleSecuritySubmit}
              disabled={securityLoading}
              className="w-full bg-[#3869EB] text-white py-2.5 rounded-lg hover:bg-blue-700 transition mt-4 cursor-pointer text-sm font-medium disabled:opacity-60">
              {securityLoading ? t("verifying_btn") : t("verify_reset_password_btn")}
            </button>

            {/* Contact support */}
            <p className="text-center text-xs text-gray-400 mt-3">
              {t("cant_remember_answer")}{" "}
              <a href="mailto:support@icruise.com" className="text-blue-500 hover:underline font-medium">
                {t("contact_support")}
              </a>
            </p>

          </div>
        </div>
      )}

    </div>
  );
};

export default LoginPage;
