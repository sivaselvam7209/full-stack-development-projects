import React from "react";
import { X, Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { seshatPopupStyle } from "./generateItenarary/seshatTheme";

export default function LoginCheck({ open, onClose, onLogin, onSignup }) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/60">
      <div
        className="relative z-10 rounded-2xl px-6 py-8 w-[90%] max-w-[360px] overflow-hidden shadow-2xl text-center text-white"
        style={seshatPopupStyle}
      >
        {/* Close */}
        <button onClick={onClose}
          className="absolute top-4 right-4 w-7 h-7 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/35 text-white transition shrink-0">
          <X size={16}/>
        </button>

        {/* Lock icon circle */}
        <div className="mx-auto w-16 h-16 rounded-full bg-white/20 flex items-center justify-center mb-5">
          <Lock className="w-7 h-7 text-white" strokeWidth={1.8}/>
        </div>

        {/* Main message */}
        <p className="text-white text-[18px] font-bold leading-snug mb-6 px-2">
          {t("lc_please_login")}
        </p>

        {/* Login button */}
        <button onClick={onLogin}
          className="w-full py-3 rounded-xl text-[15px] font-semibold text-white shadow-md transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer mb-4"
          style={{ background:"linear-gradient(to right,#2563EB,#60A5FA)" }}>
          {t("lc_login")}
        </button>

        {/* Sign up link */}
        <p className="text-[12px] text-white/80">
          {t("lc_no_account")}{" "}
          <button onClick={onSignup} className="text-[#FF8682] font-medium cursor-pointer">
            {t("lc_signup")}
          </button>
        </p>
      </div>
    </div>
  );
}
