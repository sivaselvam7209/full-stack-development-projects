import React, { useState } from 'react';
import { Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import logo from '../../assets/icruise-logo.png';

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

const sanitizeEmail = (value) => {
  let hasAt = false;
  return value.split("").filter((ch) => {
    if (ch === "@") { if (hasAt) return false; hasAt = true; return true; }
    return /[a-zA-Z0-9._%+\-]/.test(ch);
  }).join("");
};

// initialEmail: kept when coming back from a later step
const EmailVerificationForm = ({ onGetOTP, initialEmail = '' }) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'ar';

  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const validateEmail = (val) => {
    if (!val.trim()) return t('err_email_required');
    if (!val.includes('@')) return t('err_email_at');
    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(val.trim())) return t('err_email_invalid');
    const domain = val.trim().split('@')[1]?.toLowerCase();
    if (!ALLOWED_DOMAINS.includes(domain)) return t('err_email_domain');
    return '';
  };

  const isValid = !emailError && email.trim().length > 0;

  const handleGetOTP = async () => {
    const err = validateEmail(email);
    setEmailError(err);
    if (err) return;
    setLoading(true);
    setApiError('');
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/forgot-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (res.ok) {
        setOtpSent(true);
        setTimeout(() => onGetOTP(email.trim().toLowerCase()), 1200);
      } else {
        setApiError(data.detail || t('evf_failed_to_send_otp'));
      }
    } catch { setApiError(t('wo_server_error_retry')); }
    finally { setLoading(false); }
  };

  return (
    <div className="flex flex-col w-full max-w-[450px] mx-auto" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex justify-center w-full mb-[32px]">
        <img src={logo} alt="logo" className="w-[72px] h-[72px] object-contain" />
      </div>

      <div className="flex flex-col items-center w-full mb-[36px]">
        <h2 className="text-[36px] font-bold text-[#1E293B] leading-none tracking-tight mb-[10px]">
          {t('forgot_password_title')}
        </h2>
        <p className="text-[#6B7280] text-[15px] leading-none text-center">
          {t('forgot_password_subtitle')}
        </p>
      </div>

      <div className="flex flex-col w-full">
        <div className="flex items-center justify-between mb-[6px]">
          <label className={`text-[15px] font-semibold ${emailError ? 'text-red-500' : 'text-[#1E293B]'}`}>
            {t('email_address')}
          </label>
          <span className="text-[11px] text-gray-400">{t('email_hint')}</span>
        </div>

        <div className="relative flex items-center mb-[4px]">
          <Mail className={`absolute ${isRTL ? 'right-[16px]' : 'left-[16px]'} ${emailError ? 'text-red-400' : 'text-[#9CA3AF]'}`}
            size={18} strokeWidth={2} />
          <input
            type="text"
            placeholder="example@gmail.com"
            value={email}
            dir="ltr"
            onChange={(e) => {
              const clean = sanitizeEmail(e.target.value);
              setEmail(clean);
              setEmailError(validateEmail(clean));
              setApiError('');
            }}
            onBlur={() => setEmailError(validateEmail(email))}
            onKeyDown={(e) => e.key === 'Enter' && handleGetOTP()}
            className={`w-full bg-white border-[1.5px] rounded-[10px] py-[14px] ${isRTL ? 'pr-[46px] pl-[16px]' : 'pl-[46px] pr-[16px]'} text-[15px] text-[#333333] outline-none focus:ring-1 transition-all placeholder:text-[#9CA3AF] ${
              emailError
                ? 'border-red-400 focus:ring-red-300 focus:border-red-400'
                : 'border-[#D1D5DB] focus:ring-[#3869EB] focus:border-[#3869EB]'
            }`}
          />
        </div>

        {emailError && <p className="text-red-500 text-[12px] text-left mb-[4px]">{emailError}</p>}

        {apiError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-[8px]">
            <p className="text-red-500 text-[12px]">{apiError}</p>
          </div>
        )}

        {otpSent && (
          <div className="bg-green-50 border border-green-300 rounded-lg px-3 py-2 mb-[8px] flex items-center gap-2">
            <span className="text-green-600 text-[18px]">✓</span>
            <p className="text-green-700 text-[13px] font-medium">{t("otp_sent_redirecting")}</p>
          </div>
        )}

        {!emailError && !apiError && !otpSent && <div className="mb-[28px]" />}

        <button onClick={handleGetOTP} disabled={!isValid || loading || otpSent}
          className={`w-full text-white font-medium py-[14px] rounded-[8px] transition-all text-[16px] border-none outline-none ${
            isValid && !loading
              ? 'bg-[#3869EB] hover:bg-[#2952C2] active:scale-[0.99] cursor-pointer'
              : 'bg-[#A0B4F0] cursor-not-allowed'
          }`}>
          {loading ? t('sending_otp_btn') : t('get_otp_btn')}
        </button>
      </div>
    </div>
  );
};

export default EmailVerificationForm;
