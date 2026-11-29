// Public switches from the backend (GET /api/app-config), loaded once before
// the app renders (main.jsx). Defaults apply if the request fails.

const BASE = import.meta.env.VITE_API_BASE_URL || "";

let config = { allow_past_dates: false };

export async function loadAppConfig() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${BASE}/app-config`, { credentials: "include", signal: controller.signal });
    if (res.ok) config = { ...config, ...(await res.json()) };
  } catch {
    /* keep the defaults */
  } finally {
    clearTimeout(timer);
  }
}

/** Testing (ALLOW_PAST_DATES on the server): past sailing dates can be saved and booked. */
export const pastDatesAllowed = () => Boolean(config.allow_past_dates);
