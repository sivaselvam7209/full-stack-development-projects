import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import logo from '../../assets/icruise-logo.png';

const TIMER_SECONDS = 60;

const OTPForm = ({ onVerify, email }) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'ar';

  const [otp, setOtp] = useState(['','','','','','']);
  const inputRefs = useRef([]);
  const [timer, setTimer] = useState(TIMER_SECONDS);
  const [canResend, setCanResend] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [otpError, setOtpError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  useEffect(() => {
    if (timer === 0) { setCanResend(true); return; }
    const interval = setInterval(() => setTimer((s) => s - 1), 1000);
    return () => clearInterval(interval);
  }, [timer]);

  // Block browser Back/Forward navigation on OTP page (TC_iC_OTP_019)
  useEffect(() => {
    window.history.pushState(null, "", window.location.href);
    const handlePopState = () => {
      window.history.pushState(null, "", window.location.href);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleResend = async () => {
    if (!canResend) return;
    setTimer(TIMER_SECONDS); setCanResend(false);
    setOtp(['','','','','','']); setApiError(''); setOtpError(''); setAttempted(false); setIsLocked(false);
    setTimeout(() => inputRefs.current[0]?.focus(), 0);
    try {
      await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/forgot-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
    } catch { /* silent */ }
  };

  const handleChange = (index, value) => {
    if (!/^\d?$/.test(value)) return;
    const newOtp = [...otp]; newOtp[index] = value; setOtp(newOtp);
    if (attempted && newOtp.every((d) => d !== '')) setOtpError('');
    if (value !== '' && index < 5) inputRefs.current[index + 1].focus();
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && otp[index] === '' && index > 0)
      inputRefs.current[index - 1].focus();
    if (e.key === 'Enter' && isOtpComplete && !loading) handleVerify();
  };

  const toArabicNumerals = (str) =>
    str.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const rawSeconds = String(timer).padStart(2, '0');
  const seconds = isRTL ? toArabicNumerals(rawSeconds) : rawSeconds;
  const arabicZero = isRTL ? '٠٠' : '00';
  const isOtpComplete = otp.every((d) => d !== '');

  const handleVerify = async () => {
    setAttempted(true);
    if (!isOtpComplete) { setOtpError(t('err_otp_complete')); return; }
    setLoading(true); setApiError(''); setOtpError('');
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/verify-otp-forget-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: otp.join('') }),
      });
      const data = await res.json();
      if (res.ok) {
        onVerify();
      } else if (res.status === 429) {
        setIsLocked(true);
        setApiError(data.detail || t('otp_locked_msg'));
        // Enable resend immediately so user can request a fresh OTP
        setTimer(0); setCanResend(true);
      } else {
        setApiError(data.detail || t('otp_invalid_try_again'));
      }
    } catch { setApiError(t('wo_server_error_retry')); }
    finally { setLoading(false); }
  };

  return (
    <div className="flex flex-col w-full max-w-[450px] mx-auto" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex justify-center w-full mb-[24px]">
        <img src={logo} alt="logo" className="w-[72px] h-[72px] object-contain" />
      </div>

      <div className="flex flex-col items-center w-full mb-[32px]">
        <h2 className="text-[36px] font-bold text-[#1E293B] leading-none tracking-tight mb-[10px]">
          {t('forgot_password_title')}
        </h2>
        <p className="text-[#6B7280] text-[15px] leading-none text-center">
          {t('otp_sent_to_email')} <span className="font-semibold text-[#1E293B]">{email}</span>
        </p>
      </div>

      <div className="flex flex-col w-full">
        <label className="block text-left text-[18px] font-semibold text-[#1E293B] mb-[6px]">
          {t('enter_otp_received')}
        </label>

        <div className="flex flex-row justify-between gap-1.5 sm:gap-0 w-full mb-[8px]">
          {otp.map((digit, index) => (
            <input key={index} ref={(el) => (inputRefs.current[index] = el)}
              type="text" inputMode="numeric" maxLength={1} value={digit}
              onChange={(e) => handleChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              className={`w-9 h-9 sm:w-[56px] sm:h-[56px] text-center text-base sm:text-[24px] font-semibold text-[#333333] border rounded-[8px] bg-transparent outline-none focus:ring-1 transition-colors cursor-text ${
                attempted && !digit
                  ? 'border-[#FF0D0D] bg-red-50'
                  : digit ? 'border-[#3869EB] bg-blue-50 focus:ring-[#3869EB]'
                  : 'border-[#374151] focus:border-[#3869EB] focus:ring-[#3869EB]'
              }`}
            />
          ))}
        </div>

        {otpError && <p className="text-[#FF0D0D] text-[12px] mb-[8px]">{otpError}</p>}

        <div className="relative mb-[24px] cursor-default"
          onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
          <p className="text-left text-[15px] text-[#6B7280] select-none">
            {t('didnt_receive_code')}
            <span className="ml-1 inline-flex items-center gap-2 transition-all duration-200"
              style={{ opacity: hovered ? 1 : 0, pointerEvents: hovered ? 'auto' : 'none' }}>
              {!canResend && (
                <span className="text-[#6B7280] font-medium">
                  {t('resend_in')} <span className="text-[#3869EB] font-semibold">{arabicZero}:{seconds}</span>
                </span>
              )}
              <button onClick={handleResend} disabled={!canResend}
                className={`font-semibold border-none outline-none bg-transparent p-0 transition-colors ${
                  canResend ? 'text-[#3869EB] hover:text-[#2952C2] cursor-pointer' : 'text-[#A0B4F0] cursor-not-allowed'
                }`}>
                {canResend ? t('resend_otp') : t('request_new_code')}
              </button>
            </span>
          </p>
        </div>

        {apiError && (
          <div className={`border rounded-lg px-3 py-2 mb-[12px] ${isLocked ? 'bg-red-100 border-red-400' : 'bg-red-50 border-red-200'}`}>
            <p className={`text-[12px] font-medium ${isLocked ? 'text-red-700' : 'text-red-500'}`}>{apiError}</p>
            {isLocked && (
              <p className="text-[11px] text-red-600 mt-1">
                {t('otp_click_resend_hint')}
              </p>
            )}
          </div>
        )}

        <button onClick={isOtpComplete && !loading && !isLocked ? handleVerify : undefined}
          disabled={!isOtpComplete || loading || isLocked}
          className={`w-full text-white font-medium py-[14px] rounded-[8px] transition-all text-[16px] border-none outline-none ${
            isOtpComplete && !loading && !isLocked
              ? 'bg-[#3869EB] hover:bg-[#2952C2] active:scale-[0.99] cursor-pointer'
              : 'bg-[#A0B4F0] cursor-not-allowed'
          }`}>
          {loading ? t('verifying_btn') : t('verify_otp_btn')}
        </button>
      </div>
    </div>
  );
};

export default OTPForm;
