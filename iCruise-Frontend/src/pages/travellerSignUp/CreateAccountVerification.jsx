import { useRef, useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import logo from "../../assets/icruise-logo.png";
import loginBack from "../../assets/feature-left-arrow.png";
import illustration from "../../assets/thumbsup.png";
import congratsImg from "../../assets/congrats-login.png";

const API = import.meta.env.VITE_API_BASE_URL;
const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

export default function CreateAccountVerification() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === "ar";
  const email = location.state?.email || "";
  const redirectAfterLogin = location.state?.redirectAfterLogin || "";

  const inputsRef = useRef([]);
  const [otp, setOtp] = useState(Array(OTP_LENGTH).fill(""));
  const [timer, setTimer] = useState(RESEND_SECONDS);
  const [canResend, setCanResend] = useState(false);

  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [otpError, setOtpError] = useState("");
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [openModal, setOpenModal] = useState(false);
  const [otpSentPopup, setOtpSentPopup] = useState(true);

  useEffect(() => { if (!email) navigate("/signup"); }, [email, navigate]);

  const goBackToSignup = () => navigate(
    redirectAfterLogin ? `/signup?redirect=${encodeURIComponent(redirectAfterLogin)}` : "/signup",
    { state: { prefillEmail: email } }
  );

  // Block browser Back/Forward navigation on OTP page (TC_iC_OTP_019)
  useEffect(() => {
    window.history.pushState(null, "", window.location.href);
    const handlePopState = () => {
      window.history.pushState(null, "", window.location.href);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Auto-dismiss the OTP sent popup after 4 seconds
  useEffect(() => {
    if (!otpSentPopup) return;
    const t = setTimeout(() => setOtpSentPopup(false), 4000);
    return () => clearTimeout(t);
  }, [otpSentPopup]);
  useEffect(() => {
    document.body.style.overflow = openModal ? "hidden" : "auto";
    return () => { document.body.style.overflow = "auto"; };
  }, [openModal]);

  useEffect(() => {
    if (timer === 0) { setCanResend(true); return; }
    const id = setInterval(() => setTimer((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [timer]);

  const toArabicNumerals = (str) =>
    str.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const formatTime = (s) => {
    const base = `00:${s < 10 ? `0${s}` : s}`;
    return isRTL ? toArabicNumerals(base) : base;
  };

  const validateOtp = (current = otp) => {
    if (current.some((d) => d === "")) {
      setOtpError(t("err_otp_complete")); return false;
    }
    if (!/^\d+$/.test(current.join(""))) {
      setOtpError(t("err_otp_digits")); return false;
    }
    setOtpError(""); return true;
  };

  const handleVerify = async () => {
    setSubmitAttempted(true);
    setApiError("");
    if (!validateOtp()) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/auth/verify-otp`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp: otp.join("") }),
      });
      const data = await res.json();
      if (res.ok) {
        setOpenModal(true);
      } else if (res.status === 429) {
        setIsLocked(true);
        setApiError(data.detail || "Account temporarily locked. Too many wrong OTP attempts. Please sign up again.");
      } else {
        setApiError(data.detail || "Invalid OTP. Please try again.");
      }
    } catch { setApiError("Server error. Please try again."); }
    finally { setLoading(false); }
  };

  const handleResend = async () => {
    if (!canResend || resendLoading) return;
    setResendLoading(true);
    setApiError(""); setOtpError(""); setResendSuccess(false);
    setOtp(Array(OTP_LENGTH).fill(""));
    setSubmitAttempted(false);
    inputsRef.current[0]?.focus();
    try {
      const res = await fetch(`${API}/auth/resend-signup-otp`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (res.ok) {
        setResendSuccess(true);
        setTimeout(() => setResendSuccess(false), 3000);
      } else if (res.status === 400) {
        // Pending signup session was lost (e.g. server restarted) — ask user to sign up again
        setSessionExpired(true);
      } else {
        setApiError(data.detail || "Failed to resend OTP. Please try again.");
      }
    } catch { setApiError("Server error. Please try again."); }
    finally { setResendLoading(false); setTimer(RESEND_SECONDS); setCanResend(false); }
  };

  const handleOtpChange = (e, i) => {
    const val = e.target.value.replace(/\D/g, "").slice(-1);
    const next = [...otp]; next[i] = val; setOtp(next);
    if (submitAttempted) validateOtp(next);
    if (val && i < OTP_LENGTH - 1) inputsRef.current[i + 1]?.focus();
  };

  const handleOtpKeyDown = (e, i) => {
    if (e.key === "Backspace") {
      if (!otp[i] && i > 0) { inputsRef.current[i - 1]?.focus(); }
      else { const next = [...otp]; next[i] = ""; setOtp(next); if (submitAttempted) validateOtp(next); }
    }
    if (e.key === "Enter" && !loading) handleVerify();
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    const next = Array(OTP_LENGTH).fill("");
    pasted.split("").forEach((ch, i) => { next[i] = ch; });
    setOtp(next);
    if (submitAttempted) validateOtp(next);
    inputsRef.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
  };

  return (
    <div className="flex h-dvh md:h-screen overflow-hidden bg-[#F4F7FB]" dir={isRTL ? "rtl" : "ltr"}>

      <div className="flex flex-col w-full lg:w-[50%] overflow-y-auto px-10 py-6">

        {/* Brand */}
        <div className="flex items-center gap-2 mb-3 cursor-pointer w-fit" onClick={() => navigate("/")}>
          <img src={logo} alt="logo" className="h-9 w-9" />
          <div>
            <h2 className="text-sm font-bold text-blue-600">{t("iCruiseEgypt")}</h2>
            <p className="text-xs text-gray-500">{t("ai_powered_label")}</p>
          </div>
        </div>

        {/* Back — straight to the signup form (email kept). Not navigate(-1):
            the browser-Back block above swallows every history step back. */}
        <div className="flex items-center gap-2 pt-6 cursor-pointer text-gray-800 hover:text-gray-600 transition-colors"
          role="button" tabIndex={0}
          onClick={goBackToSignup}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goBackToSignup(); } }}>
          <img src={loginBack} alt="back" className={`w-4 h-4 ${isRTL ? "rotate-180" : ""}`} />
          <span className="text-sm font-medium">{t("back")}</span>
        </div>

        <div className="flex flex-1 flex-col justify-center">
          <div className="mb-6 flex flex-col items-center text-center">
            <img src={logo} alt="logo" className="h-14 w-14 mb-3" />
            <h1 className="text-3xl font-semibold text-[#313131]">{t("email_verification_title")}</h1>
            <p className="text-sm text-gray-500 mt-1">
              {t("otp_sent_to")} <span className="text-[#3869EB] font-medium">{email}</span>
            </p>
          </div>

          <p className="text-sm font-medium text-[#030229] mb-2">{t("enter_otp_label")}</p>

          <div className="flex gap-3 mb-2" onPaste={handleOtpPaste}>
            {[...Array(OTP_LENGTH)].map((_, i) => (
              <input key={i} maxLength={1} inputMode="numeric"
                ref={(el) => (inputsRef.current[i] = el)}
                value={otp[i]}
                className={`w-12 h-12 text-center border-2 rounded-lg text-lg font-semibold outline-none transition-colors ${
                  submitAttempted && !otp[i]
                    ? "border-[#FF0D0D] bg-red-50 text-[#FF0D0D]"
                    : otp[i] ? "border-[#3869EB] bg-blue-50 text-[#3869EB]"
                    : "border-gray-300 bg-white"
                }`}
                onChange={(e) => handleOtpChange(e, i)}
                onKeyDown={(e) => handleOtpKeyDown(e, i)}
              />
            ))}
          </div>

          {otpError && <p className="text-[#FF0D0D] text-xs mb-3">{otpError}</p>}

          {apiError && (
            <div className={`border rounded-lg px-3 py-2 mb-3 ${isLocked ? "bg-red-100 border-red-400" : "bg-red-50 border-red-200"}`}>
              <p className="text-[#FF0D0D] text-xs font-medium">{apiError}</p>
              {isLocked && (
                <button
                  onClick={() => navigate("/signup")}
                  className="mt-2 text-xs bg-[#3869EB] text-white px-4 py-1.5 rounded-md hover:bg-[#2952C2] transition"
                >
                  Sign Up Again
                </button>
              )}
            </div>
          )}

          {resendSuccess && (
            <div className="bg-green-50 border border-green-300 rounded-lg px-3 py-2 mb-3 flex items-center gap-2">
              <span className="text-green-600 text-[16px]">✓</span>
              <p className="text-green-700 text-xs font-medium">OTP resent successfully! Please check your email.</p>
            </div>
          )}

          {sessionExpired && (
            <div className="bg-yellow-50 border border-yellow-300 rounded-lg px-4 py-3 mb-3">
              <p className="text-yellow-800 text-xs font-semibold mb-1">Your signup session has expired.</p>
              <p className="text-yellow-700 text-xs mb-2">
                This can happen if the server was restarted. Please sign up again — your email has not been registered.
              </p>
              <button
                onClick={() => navigate("/signup", { state: { prefillEmail: email } })}
                className="text-xs bg-[#3869EB] text-white px-4 py-1.5 rounded-md hover:bg-[#2952C2] transition"
              >
                Sign Up Again
              </button>
            </div>
          )}

          <p className="text-sm text-[#313131] mb-6">
            {t("didnt_receive")}{" "}
            {canResend ? (
              <span onClick={handleResend}
                className={`text-[#3869EB] cursor-pointer hover:underline ${resendLoading ? "opacity-50 pointer-events-none" : ""}`}>
                {resendLoading ? t("sending_btn") : t("resend_otp")}
              </span>
            ) : (
              <span className="text-gray-400">{t("resend_in")} {formatTime(timer)}</span>
            )}
          </p>

          {!sessionExpired && !isLocked && (
            <button onClick={handleVerify} disabled={loading}
              className="w-[68%] py-3 rounded-lg text-white text-base font-medium transition bg-[#3869EB] hover:opacity-90 cursor-pointer disabled:opacity-60">
              {loading ? t("verifying_btn") : t("verify_account_btn")}
            </button>
          )}
        </div>
      </div>

      <div className="hidden lg:flex w-[50%] items-center justify-center">
        <img src={illustration} className="w-[80%] object-contain" />
      </div>

      {/* OTP Sent Popup — shown on page load, auto-dismisses after 4s */}
      {otpSentPopup && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-[420px] animate-fade-in">
          <div className="bg-white border border-green-300 rounded-2xl shadow-2xl px-6 py-5 flex flex-col items-center text-center gap-3">
            <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center">
              <span className="text-green-600 text-2xl font-bold">✓</span>
            </div>
            <p className="text-[16px] font-semibold text-[#1E293B]">{t("cav_otp_sent_success")}</p>
            <p className="text-[13px] text-gray-500">
              {t("cav_check_your_email")}<br />
              <span className="font-semibold text-[#3869EB]" dir="ltr">{email}</span>
            </p>
            <button
              onClick={() => setOtpSentPopup(false)}
              className="text-xs text-gray-400 hover:text-gray-600 underline mt-1"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Success Modal */}
      {openModal && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm z-50 px-4">
          <div className="bg-white w-[90%] max-w-[420px] rounded-2xl p-6 shadow-xl relative" dir={isRTL ? "rtl" : "ltr"}>
            <h2 className="text-[22px] font-semibold text-[#313131] mb-1">{t("congrats_title")}</h2>
            <p className="text-[13px] text-[#3869EB] mb-6">{t("account_created_msg")}</p>
            <div className="flex justify-center mb-6">
              <img src={congratsImg} className="w-[120px] h-[120px] object-contain" />
            </div>
            <p className="text-center text-[13px] text-[#000000] mb-6">{t("continue_login_msg")}</p>
            <div className="flex justify-center">
              <button onClick={() => { setOpenModal(false); navigate(redirectAfterLogin ? `/login?redirect=${encodeURIComponent(redirectAfterLogin)}` : "/login"); }}
                className="w-[220px] h-[40px] bg-[#3869EB] text-white text-[13px] rounded-md hover:opacity-90 transition">
                {t("go_to_login_btn")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
