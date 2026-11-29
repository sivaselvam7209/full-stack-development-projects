import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

const ADMIN_PATHS = ["/dashboard", "/listing", "/bookings", "/smarttrip", "/revenue-commission", "/partner-management", "/partner"];

function getRedirectPath() {
  // If we're already on a login page, stay there
  const path = window.location.pathname;
  if (path === "/admin-partner-login") return "/admin-partner-login";
  if (path === "/login") return "/login";
  // If we came from an admin page (stored in history)
  const role = sessionStorage.getItem("icruise_role");
  if (role === "admin" || role === "partner") return "/admin-partner-login";
  return "/login";
}

export default function SessionExpiredModal() {
  const { t } = useTranslation();
  const location  = useLocation();
  const navigate  = useNavigate();
  const [visible,   setVisible]   = useState(false);
  const [countdown, setCountdown] = useState(5);
  const [loginPath, setLoginPath] = useState("/login");

  useEffect(() => {
    // Never show the modal when already on a login page — user just needs to fill the form
    if (location.pathname === "/login" || location.pathname === "/admin-partner-login") return;
    if (location.state?.sessionExpired) {
      setVisible(true);
      setCountdown(5);
      setLoginPath(getRedirectPath());
      window.history.replaceState({}, "");
    }
  }, [location]);

  useEffect(() => {
    if (!visible) return;
    if (countdown <= 0) {
      setVisible(false);
      return;
    }
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [visible, countdown]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60">
      <div className="bg-white rounded-2xl shadow-xl p-8 max-w-sm w-full mx-4 text-center">
        {/* Icon */}
        <div className="flex justify-center mb-4">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center">
            <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
        </div>

        <h2 className="text-xl font-bold text-gray-800 mb-2">{t("se2_session_expired")}</h2>
        <p className="text-gray-500 text-sm mb-6">
          {t("se2_expired_inactivity")}<br />
          {t("se2_please_login_again")}
        </p>

        {/* Countdown ring */}
        <p className="text-xs text-gray-400 mb-4">
          {t("sm_redirecting_in")} <span className="font-semibold text-red-500">{countdown}</span>s...
        </p>

        <button
          onClick={() => { setVisible(false); navigate(loginPath, { replace: true }); }}
          className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#041F6C] text-white font-semibold hover:opacity-90 transition"
        >
          {t("se2_login_now")}
        </button>
      </div>
    </div>
  );
}
