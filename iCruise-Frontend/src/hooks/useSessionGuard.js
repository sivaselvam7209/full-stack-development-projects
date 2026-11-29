import { useEffect, useRef, useCallback, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";

// Session rules (admin, partner and traveler alike):
//   • a signed-in user is only logged out by pressing Logout, or
//   • after 3 minutes without touching the keyboard, mouse or screen —
//     desktop and mobile — with a countdown popup during the last 30 seconds.
// Nothing else logs anyone out: not finishing a booking, not refreshing, not
// a long working day (the backend renews the token while the user is active).
// Activity in any open iCruise tab keeps every tab signed in.
const API                = import.meta.env.VITE_API_BASE_URL;
export const IDLE_LOGOUT_MS = 3 * 60 * 1000;   // must match INACTIVITY_TIMEOUT_SECONDS (backend)
const WARN_BEFORE_MS     = 30 * 1000;
const TICK_MS            = 1000;
const PING_DEBOUNCE_MS   = 15 * 1000;        // tell the server about activity at most every 15s
const SERVER_CHECK_MS    = 30 * 1000;        // notice a session ended elsewhere
const SHARED_KEY         = "icruise_last_activity";
const SHARED_WRITE_MS    = 5 * 1000;

const ADMIN_PATHS = [
  "/dashboard", "/listing", "/bookings", "/smarttrip",
  "/revenue-commission", "/partner-management", "/agency-management", "/help",
  "/partner",  // covers /partner/dashboard, /partner/bookings, etc.
];

// Sign-in pages: nobody is signed in there, so no idle timer
const AUTH_PATHS = [
  "/login", "/admin-partner-login", "/forgot-password",
  "/signup", "/create-account-verification",
];

// Public pages stay where they are after an idle logout (the page just
// reloads signed out); protected pages go to the right login screen.
const PUBLIC_PATHS = ["/", "/about", "/become-partner", "/partner-login", "/explore"];

const matches = (path, list) => list.some((p) => path === p || (p !== "/" && path.startsWith(p + "/")));

function getLoginPath(role, currentPath = "") {
  if (matches(currentPath, ADMIN_PATHS) || role === "admin" || role === "partner") {
    return "/admin-partner-login";
  }
  return "/login";
}

// When expiring from the explore page, preserve from:"explore" so login
// redirects back to /explore instead of /dashboardTraveller.
// For all other pages, pass sessionExpired:true to show the modal.
function getExpiredState(role, currentPath) {
  if (currentPath === "/explore" || currentPath.startsWith("/explore/")) {
    return { from: "explore" };
  }
  return role ? { sessionExpired: true } : undefined;
}

function readShared() {
  try { return Number(localStorage.getItem(SHARED_KEY)) || 0; } catch { return 0; }
}

function writeShared(value) {
  try { localStorage.setItem(SHARED_KEY, String(value)); } catch { /* storage unavailable */ }
}

export function useSessionGuard() {
  const navigate  = useNavigate();
  const location  = useLocation();
  const path      = location.pathname;

  const lastActivity = useRef(0);
  const lastShared   = useRef(0);
  const lastPingAt   = useRef(0);
  const loggingOut   = useRef(false);

  const [warningActive,  setWarningActive]  = useState(false);
  const [warningSeconds, setWarningSeconds] = useState(30);

  const isAuthPage = matches(path, AUTH_PATHS);

  // The server already ended the session (logged out in another tab, or the
  // backend expired it) — drop the role and send the user to sign in.
  const handleExpiry = useCallback(() => {
    setWarningActive(false);
    const role = sessionStorage.getItem("icruise_role");
    sessionStorage.removeItem("icruise_role");
    if (matches(path, PUBLIC_PATHS)) {
      window.location.reload();
      return;
    }
    navigate(getLoginPath(role, path), { replace: true, state: getExpiredState(role, path) });
  }, [navigate, path]);

  // 3 minutes without any activity: end the session on the server too
  const doIdleLogout = useCallback(async () => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    try { await fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" }); } catch { /* still end it locally */ }
    loggingOut.current = false;
    handleExpiry();
  }, [handleExpiry]);

  const pingServer = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastPingAt.current < PING_DEBOUNCE_MS) return;
    lastPingAt.current = now;
    fetch(`${API}/auth/ping`, { credentials: "include" })
      .then((r) => { if (r.status === 401) handleExpiry(); })
      .catch(() => {});   // network hiccup — the idle timer still decides
  }, [handleExpiry]);

  const markActive = useCallback(() => {
    const now = Date.now();
    lastActivity.current = now;
    if (now - lastShared.current > SHARED_WRITE_MS) {
      lastShared.current = now;
      writeShared(now);
    }
    setWarningActive(false);
    pingServer();
  }, [pingServer]);

  // "Continue Session" in the warning popup (any activity also counts)
  const extendSession = useCallback(() => {
    lastActivity.current = Date.now();
    writeShared(lastActivity.current);
    setWarningActive(false);
    pingServer(true);
  }, [pingServer]);

  useEffect(() => {
    if (isAuthPage) return undefined;
    // Read on every tick: the role can appear after this effect ran (e.g. a
    // new tab restoring the session) or disappear (logged out elsewhere).
    const signedIn = () => Boolean(sessionStorage.getItem("icruise_role"));
    lastActivity.current = Date.now();
    if (signedIn()) writeShared(lastActivity.current);

    const tick = setInterval(() => {
      if (!signedIn()) return;
      const lastSeen = Math.max(lastActivity.current, readShared());
      const idle = Date.now() - lastSeen;
      if (idle >= IDLE_LOGOUT_MS) {
        doIdleLogout();
      } else if (idle >= IDLE_LOGOUT_MS - WARN_BEFORE_MS) {
        setWarningSeconds(Math.max(1, Math.ceil((IDLE_LOGOUT_MS - idle) / 1000)));
        setWarningActive(true);
      } else {
        setWarningActive(false);
      }
    }, TICK_MS);

    const serverCheck = setInterval(() => {
      if (!signedIn()) return;
      fetch(`${API}/auth/session-check`, { credentials: "include" })
        .then((r) => { if (r.status === 401) handleExpiry(); })
        .catch(() => {});
    }, SERVER_CHECK_MS);

    // Guests are never timed out — only a signed-in session is tracked
    const onActivity = () => {
      if (signedIn()) markActive();
      else lastActivity.current = Date.now();
    };
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "touchmove", "scroll", "wheel"];
    events.forEach((name) => window.addEventListener(name, onActivity, { passive: true }));
    return () => {
      clearInterval(tick);
      clearInterval(serverCheck);
      events.forEach((name) => window.removeEventListener(name, onActivity));
    };
  }, [isAuthPage, path, markActive, doIdleLogout, handleExpiry]);

  return { warningActive, warningSeconds, extendSession, handleExpiry: doIdleLogout };
}
