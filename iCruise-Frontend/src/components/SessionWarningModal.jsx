import { useEffect } from "react";
import { useTranslation } from "react-i18next";

// Shown during the last 30 seconds of the 3-minute inactivity window
// (hooks/useSessionGuard.js) — any touch, key or mouse movement keeps the
// user signed in. The guard counts the seconds and logs out at 3 minutes;
// this popup only shows what is left.
export default function SessionWarningModal({ secondsLeft, onExtend }) {
  const { t } = useTranslation();
  const count = Math.max(0, secondsLeft);

  // Any user activity → extend session and close modal
  useEffect(() => {
    const extend = () => onExtend();
    window.addEventListener("mousemove",  extend);
    window.addEventListener("keydown",    extend);
    window.addEventListener("click",      extend);
    window.addEventListener("touchstart", extend);
    window.addEventListener("scroll",     extend);
    return () => {
      window.removeEventListener("mousemove",  extend);
      window.removeEventListener("keydown",    extend);
      window.removeEventListener("click",      extend);
      window.removeEventListener("touchstart", extend);
      window.removeEventListener("scroll",     extend);
    };
  }, [onExtend]);

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-sm w-full mx-4 text-center">

        {/* Icon */}
        <div className="flex justify-center mb-4">
          <div className="w-16 h-16 rounded-full bg-yellow-100 flex items-center justify-center">
            <svg className="w-8 h-8 text-yellow-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        </div>

        <h2 className="text-xl font-bold text-gray-800 mb-2">{t("sw_title")}</h2>
        <p className="text-gray-500 text-sm mb-4">{t("sw_message")}</p>

        {/* Countdown */}
        <div className="flex items-center justify-center mb-4">
          <div className={`w-16 h-16 rounded-full border-4 flex items-center justify-center font-bold text-2xl
            ${count <= 10 ? "border-red-400 text-red-500" : "border-yellow-400 text-yellow-600"}`}>
            {count}
          </div>
        </div>

        <p className="text-xs text-gray-400">{t("sw_hint")}</p>
      </div>
    </div>
  );
}
