import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { seshatPopupStyle } from "./seshatTheme";
import CountdownBadge from "./CountdownBadge";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const OTP_LENGTH = 6;
const OTP_VALIDITY_SECONDS = 3 * 60;
const MAX_RESENDS = 3;
const RESEND_COOLDOWN_SECONDS = 30;

function maskEmail(email) {
  const [user, domain] = (email || "").split("@");
  if (!user || !domain) return email || "";
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}${"*".repeat(Math.max(user.length - 2, 1))}@${domain}`;
}

const formatTime = (s) => {
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
};

/**
 * Wallet payment OTP popup, styled to match the wallet payment screen's
 * dark cruise-background card.
 */
export default function WalletOtpModal({
  bookingReference,
  email,
  countdown,
  onVerified,
  onMaxAttemptsReached,
  onClose,
}) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const inputsRef = useRef([]);
  const [otp, setOtp] = useState(Array(OTP_LENGTH).fill(""));
  const [otpError, setOtpError] = useState("");
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCount, setResendCount] = useState(0);
  const [otpTimer, setOtpTimer] = useState(OTP_VALIDITY_SECONDS);
  const [resendCooldown, setResendCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  useEffect(() => {
    if (otpTimer <= 0) return;
    const id = setInterval(() => setOtpTimer((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [otpTimer]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setInterval(() => setResendCooldown((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [resendCooldown]);

  const otpExpired = otpTimer <= 0;

  const handleOtpChange = (e, i) => {
    const val = e.target.value.replace(/\D/g, "").slice(-1);
    const next = [...otp]; next[i] = val; setOtp(next);
    if (otpError) setOtpError("");
    if (val && i < OTP_LENGTH - 1) inputsRef.current[i + 1]?.focus();
  };

  const handleOtpKeyDown = (e, i) => {
    if (e.key === "Backspace") {
      if (!otp[i] && i > 0) { inputsRef.current[i - 1]?.focus(); }
      else { const next = [...otp]; next[i] = ""; setOtp(next); }
    }
    if (e.key === "Enter" && !loading) handleVerify();
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    const next = Array(OTP_LENGTH).fill("");
    pasted.split("").forEach((ch, i) => { next[i] = ch; });
    setOtp(next);
    inputsRef.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
  };

  const handleVerify = async () => {
    if (otp.some((d) => d === "")) {
      setOtpError(t("wo_enter_complete_otp"));
      return;
    }
    if (otpExpired) {
      setApiError(t("wo_otp_expired_resend"));
      return;
    }
    setApiError("");
    setLoading(true);
    try {
      const res = await fetch(`${BASE}/wallet/verify-payment-otp`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_reference: bookingReference, otp: otp.join("") }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success && data.verified) {
        onVerified?.();
        return;
      }
      if (data.max_attempts_reached) {
        onMaxAttemptsReached?.();
        return;
      }
      setApiError(data.message || t("wo_invalid_otp"));
      setOtp(Array(OTP_LENGTH).fill(""));
      inputsRef.current[0]?.focus();
    } catch {
      setApiError(t("wo_server_error_retry"));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCount >= MAX_RESENDS || resendLoading || resendCooldown > 0) return;
    setResendLoading(true);
    setApiError("");
    try {
      const res = await fetch(`${BASE}/wallet/resend-payment-otp`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_reference: bookingReference }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setResendCount((c) => c + 1);
        setOtpTimer(OTP_VALIDITY_SECONDS);
        setResendCooldown(RESEND_COOLDOWN_SECONDS);
        setOtp(Array(OTP_LENGTH).fill(""));
        setOtpError("");
        setApiError("");
        inputsRef.current[0]?.focus();
      } else {
        setApiError(data.detail || t("wo_failed_resend"));
      }
    } catch {
      setApiError(t("wo_network_error_retry"));
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60">
      <div
        className="relative w-full max-w-[560px] min-h-[520px] flex flex-col justify-center max-h-[90vh] overflow-y-auto rounded-2xl p-6 text-white shadow-2xl"
        style={seshatPopupStyle}
      >

        <CountdownBadge remainingMs={countdown} position={isAr ? "top-5 left-14" : "top-5 right-14"}/>

        <button
          onClick={onClose}
          className={`absolute top-3 z-30 w-7 h-7 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/35 text-white transition ${isAr ? "left-3" : "right-3"}`}
        >
          <X size={15} />
        </button>

        <div className="relative z-10">
            <div className="pt-8">
              <h2 className="text-[22px] font-bold text-white text-center mb-2">{t("wo_verify_payment")}</h2>
              <p className="text-[13px] text-white/80 text-center mb-6 leading-relaxed">
                {t("wo_sent_code_to")}{" "}
                <span className="font-semibold text-white" dir="ltr">{maskEmail(email)}</span>
              </p>

              <div className="flex gap-2.5 justify-center mb-3" onPaste={handleOtpPaste}>
                {[...Array(OTP_LENGTH)].map((_, i) => (
                  <input
                    key={i}
                    maxLength={1}
                    inputMode="numeric"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck="false"
                    data-lpignore="true"
                    data-1p-ignore
                    ref={(el) => (inputsRef.current[i] = el)}
                    value={otp[i]}
                    className={`w-11 h-12 text-center border-2 rounded-lg text-lg font-semibold outline-none transition-colors ${
                      otpExpired
                        ? "border-white/20 bg-white/10 text-white/40"
                        : otp[i]
                        ? "border-white bg-white/20 text-white"
                        : "border-white/40 bg-white/10 text-white"
                    }`}
                    onChange={(e) => handleOtpChange(e, i)}
                    onKeyDown={(e) => handleOtpKeyDown(e, i)}
                    disabled={otpExpired}
                  />
                ))}
              </div>

              {otpError && (
                <p className="flex items-center justify-center gap-1.5 bg-red-100 border-l-4 border-red-500 rounded-md px-2 py-1 mb-3 text-xs font-semibold text-red-700">
                  <span className="shrink-0">⚠</span>
                  <span>{otpError}</span>
                </p>
              )}

              <p className="text-center text-xs mb-5">
                {otpExpired ? (
                  <span className="text-red-300 font-medium">{t("wo_code_expired_resend")}</span>
                ) : (
                  <span className="text-white/70">{t("wo_code_expires_in")} {formatTime(otpTimer)}</span>
                )}
              </p>

              {apiError && (
                <div className="bg-red-100 border-l-4 border-red-500 rounded-lg px-3 py-2 mb-4">
                  <p className="text-red-700 text-xs font-semibold text-center">{apiError}</p>
                </div>
              )}

              <button
                onClick={handleVerify}
                disabled={loading || otpExpired}
                className="w-full h-[42px] bg-white text-[#0A3A8A] text-[14px] font-semibold rounded-md hover:opacity-90 transition disabled:opacity-50 mb-4"
              >
                {loading ? t("wo_verifying") : t("wo_verify_and_pay")}
              </button>

              <p className="text-center text-xs text-white/70">
                {t("wo_didnt_get_code")}{" "}
                {resendCount >= MAX_RESENDS ? (
                  <span className="text-white/40">{t("wo_no_more_resends")}</span>
                ) : resendCooldown > 0 ? (
                  <span className="text-white/40">
                    {t("wo_resend_otp_in")} {formatTime(resendCooldown)}
                  </span>
                ) : (
                  <span
                    onClick={handleResend}
                    className={`text-white font-medium cursor-pointer hover:underline ${
                      resendLoading ? "opacity-50 pointer-events-none" : ""
                    }`}
                  >
                    {resendLoading ? t("wo_sending") : t("wo_resend_otp_count", { count: resendCount, max: MAX_RESENDS })}
                  </span>
                )}
              </p>
            </div>
        </div>
      </div>
    </div>
  );
}
