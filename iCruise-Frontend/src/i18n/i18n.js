import  i18n from "i18next"
import {initReactI18next} from "react-i18next"

import en from "../locales/en/translation.json"
import ar from "../locales/ar/translation.json"

const savedLang = localStorage.getItem('i18n_language');
const browserLang = navigator.language?.startsWith('ar') ? 'ar' : 'en';

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: savedLang || browserLang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
});

// Keep the logged-in account's stored language preference in sync with this
// toggle. Server-side content that depends on it (e.g. the booking
// confirmation email) reads that field, so it must track whichever language
// the traveler is actually browsing in, not a one-time signup choice.
// Silently a no-op for guests (the endpoint 401s and the catch swallows it).
const syncLanguageToServer = (lng) => {
  const base = import.meta.env.VITE_API_BASE_URL || "";
  fetch(`${base}/auth/me/language`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: lng }),
  }).catch(() => {});
};

i18n.on('languageChanged', (lng) => {
  localStorage.setItem('i18n_language', lng);
  document.documentElement.lang = lng;
  document.documentElement.dir = lng === 'ar' ? 'rtl' : 'ltr';
  syncLanguageToServer(lng);
});

// Also sync once on initial load — 'languageChanged' only fires on an actual
// change, so a returning user whose account predates this sync (or who never
// re-toggles) would otherwise never get corrected.
syncLanguageToServer(i18n.language);

export default i18n