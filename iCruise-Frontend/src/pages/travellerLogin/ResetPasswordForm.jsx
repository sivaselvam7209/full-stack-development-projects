import React, { useState } from 'react';
import { Lock, Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import logo from '../../assets/icruise-logo.png';

const PASSWORD_RULES = [
  { test: (p) => p.length >= 8,          label: 'At least 8 characters' },
  { test: (p) => /[A-Z]/.test(p),        label: 'One uppercase letter (A–Z)' },
  { test: (p) => /[a-z]/.test(p),        label: 'One lowercase letter (a–z)' },
  { test: (p) => /[0-9]/.test(p),        label: 'One number (0–9)' },
  { test: (p) => /[@$!%*?&]/.test(p),    label: 'One special character (@$!%*?&)' },
];

const ResetPasswordForm = ({ onReset, email }) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'ar';

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [touched, setTouched] = useState(false);

  const allRulesPassed = PASSWORD_RULES.every(({ test }) => test(password));
  const isValid = allRulesPassed && password === confirm;
  const mismatch = confirm.length > 0 && password !== confirm;

  const handleReset = async () => {
    if (!isValid) return;
    setLoading(true); setApiError('');
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/reset-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, new_password: password, conform_password: confirm }),
      });
      const data = await res.json();
      if (res.ok) onReset();
      else setApiError(data.detail || 'Failed to reset password. Please try again.');
    } catch { setApiError('Server error. Please try again.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="flex flex-col w-full max-w-[450px] mx-auto" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex justify-center w-full mb-[20px]">
        <img src={logo} alt="logo" className="w-[64px] h-[64px] object-contain" />
      </div>

      <div className="flex flex-col items-start w-full mb-[24px]">
        <h2 className="text-[32px] font-bold text-[#1E293B] leading-none tracking-tight mb-[8px]">
          {t('create_new_password')}
        </h2>
        <p className="text-[#6B7280] text-[15px] leading-tight text-left pr-[20px]">
          {t('new_password_subtitle')}
        </p>
      </div>

      <div className="flex flex-col w-full">
        <div className="mb-[16px]">
          <label className="block text-left text-[15px] font-semibold text-[#1E293B] mb-[6px]">
            {t('password')}
          </label>
          <div className="relative flex items-center">
            <Lock className={`absolute ${isRTL ? 'right-[16px]' : 'left-[16px]'} text-[#9CA3AF]`} size={18} strokeWidth={2} />
            <input type={showPassword ? 'text' : 'password'} placeholder="••••••••"
              value={password} dir="ltr"
              onChange={(e) => { setPassword(e.target.value); setTouched(true); }}
              className={`w-full bg-white rounded-[10px] py-[14px] ${isRTL ? 'pr-[46px] pl-[46px]' : 'pl-[46px] pr-[46px]'} text-[15px] text-[#333333] outline-none focus:ring-2 focus:ring-[#3869EB] transition-all placeholder:text-[#9CA3AF] border border-[#F3F4F6] shadow-sm`}
            />
            <button type="button" onClick={() => setShowPassword(!showPassword)}
              className={`absolute ${isRTL ? 'left-[16px]' : 'right-[16px]'} text-[#374151] hover:text-[#111827] outline-none cursor-pointer`}>
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
          {touched && (
            <ul className="mt-[8px] space-y-[3px]">
              {PASSWORD_RULES.map(({ test, label }) => (
                <li key={label} className={`text-[12px] flex items-center gap-1 ${test(password) ? 'text-green-600' : 'text-red-500'}`}>
                  <span>{test(password) ? '✓' : '✗'}</span> {label}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mb-[24px]">
          <label className="block text-left text-[15px] font-semibold text-[#1E293B] mb-[6px]">
            {t('confirm_password')}
          </label>
          <div className="relative flex items-center">
            <Lock className={`absolute ${isRTL ? 'right-[16px]' : 'left-[16px]'} text-[#9CA3AF]`} size={18} strokeWidth={2} />
            <input type={showConfirm ? 'text' : 'password'} placeholder="••••••••"
              value={confirm} dir="ltr"
              onChange={(e) => setConfirm(e.target.value)}
              className={`w-full bg-white rounded-[10px] py-[14px] ${isRTL ? 'pr-[46px] pl-[46px]' : 'pl-[46px] pr-[46px]'} text-[15px] text-[#333333] outline-none focus:ring-2 transition-all placeholder:text-[#9CA3AF] border shadow-sm ${
                mismatch ? 'border-red-400 focus:ring-red-300' : 'border-[#F3F4F6] focus:ring-[#3869EB]'
              }`}
            />
            <button type="button" onClick={() => setShowConfirm(!showConfirm)}
              className={`absolute ${isRTL ? 'left-[16px]' : 'right-[16px]'} text-[#374151] hover:text-[#111827] cursor-pointer`}>
              {showConfirm ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
          <p className={`text-left text-[12px] mt-[6px] ${mismatch ? 'text-red-500' : 'text-[#9CA3AF]'}`}>
            {mismatch ? t('passwords_no_match') : t('both_passwords_must_match')}
          </p>
        </div>

        {apiError && <p className="text-red-500 text-[12px] mb-[12px]">{apiError}</p>}
        <button onClick={isValid && !loading ? handleReset : undefined} disabled={!isValid || loading}
          className={`w-full text-white font-medium py-[14px] rounded-[8px] transition-all text-[16px] border-none outline-none ${
            isValid && !loading ? 'bg-[#3869EB] hover:bg-[#2952C2] active:scale-[0.99] cursor-pointer' : 'bg-[#A0B4F0] cursor-not-allowed'
          }`}>
          {loading ? t('resetting_btn') : t('reset_password_btn')}
        </button>
      </div>
    </div>
  );
};

export default ResetPasswordForm;
