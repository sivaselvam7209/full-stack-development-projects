import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import thumbsUp from '../../assets/thumbsup.png';

// mode: "explore" → came from Start Explore button
//       "dashboard" → came from landing page Login button
const SuccessModal = ({ onLogin, mode = "explore" }) => {
  const [visible,   setVisible]   = useState(false);
  const [countdown, setCountdown] = useState(3);
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'ar';

  const isPendingBooking = !!sessionStorage.getItem("seshat_pending_booking")
    || !!sessionStorage.getItem("active_booking");

  const isDashboard = mode === "dashboard" && !isPendingBooking;

  // Animate in
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 10);
    return () => clearTimeout(timer);
  }, []);

  // Auto-redirect after 3 seconds
  useEffect(() => {
    if (countdown <= 0) { onLogin(); return; }
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown, onLogin]);

  const bodyText = isPendingBooking
    ? t('sm_resuming_booking')
    : isDashboard
      ? t('sm_welcome_dashboard')
      : t('continue_explore');

  const btnLabel = isPendingBooking
    ? t('sm_go_now')
    : isDashboard
      ? t('sm_go_dashboard')
      : t('sm_go_explore');

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center px-4"
      dir={isRTL ? 'rtl' : 'ltr'}>
      <div
        className="bg-white rounded-[18px] w-full max-w-[483px] max-h-[90vh] overflow-y-auto p-6 sm:p-[36px] flex flex-col items-center justify-center gap-[20px] sm:gap-[27px] text-center shadow-2xl"
        style={{
          transform: visible ? 'scale(1)' : 'scale(0.85)',
          opacity: visible ? 1 : 0,
          transition: 'transform 0.25s cubic-bezier(0.34,1.56,0.64,1), opacity 0.2s ease',
        }}
      >
        <div className="flex flex-col items-center gap-[8px]">
          <h2 className="text-[32px] font-bold text-[#333333] tracking-tight leading-none">
            {t('congrats_title')}
          </h2>
          <p className="text-[#6B7280] text-[14px]">{t('logged_in_success')}</p>
        </div>

        <img src={thumbsUp} alt="Success" className="w-[150px] h-[150px] object-contain select-none" />

        <div className="flex flex-col items-center gap-[16px] w-full">
          <p className="text-[#333333] text-[16px] leading-none">{bodyText}</p>
          <p className="text-gray-400 text-sm">
            {t('sm_redirecting_in')} <span className="font-bold text-[#3869EB]">{countdown}s</span>...
          </p>
          <button onClick={onLogin}
            className="w-full max-w-[280px] bg-[#3869EB] hover:bg-[#2952C2] text-white font-semibold py-[14px] rounded-[8px] transition-colors text-[16px] cursor-pointer">
            {btnLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SuccessModal;
