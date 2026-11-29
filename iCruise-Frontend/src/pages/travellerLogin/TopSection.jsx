import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import logo from '../../assets/icruise-logo.png';

const TopSection = ({ onBack, showBack = true }) => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'ar';

  return (
    <div className="flex flex-col items-start gap-6" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex items-center gap-[16px] cursor-pointer w-fit" onClick={() => navigate('/')}>
        <img src={logo} alt="Logo" className="w-[61.5px] h-auto object-contain" />
        <div className="flex flex-col gap-[9px]">
          <h1 className="text-[26px] font-semibold leading-none tracking-tight m-0 text-[#2563EB]">
            {t('iCruiseEgypt')}
          </h1>
          <p className="text-gray-600 text-[18px] leading-none m-0">{t('ai_powered_label')}</p>
        </div>
      </div>

      {showBack && (
        <button onClick={onBack}
          className="flex items-center gap-2 text-gray-800 hover:text-gray-500 transition-colors group mt-2 cursor-pointer">
          <div className="w-6 h-6 rounded-full border-[1.5px] border-gray-800 group-hover:border-gray-500 flex items-center justify-center transition-colors">
            {isRTL ? <ArrowRight size={14} strokeWidth={2} /> : <ArrowLeft size={14} strokeWidth={2} />}
          </div>
          <span className="text-[20px] font-medium">{t('back')}</span>
        </button>
      )}
    </div>
  );
};

export default TopSection;
