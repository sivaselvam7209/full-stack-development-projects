// Explicit (user-initiated) logout.
//
// Mirrors the teardown the idle-timeout logout in hooks/useSessionGuard.js
// already does: the backend clears the httpOnly `access_token` cookie, and the
// client drops the role that ProtectedRoute reads. Nothing else is cleared —
// language preference, remembered email, etc. deliberately survive a logout.
const API = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export async function logoutSession() {
  try {
    await fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" });
  } catch {
    // Network failure — still end the client-side session below.
  }
  sessionStorage.removeItem("icruise_role");
}
