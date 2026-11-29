import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// The booking/payment flow sets this flag so an active-announcement popup does
// NOT interrupt an in-progress payment / e-ticket summary. Call setBookingActive
// (true) when the payment flow opens and (false) once the summary is closed.
let _bookingCount = 0;
export const setBookingActive = (on) => {
  _bookingCount = Math.max(0, _bookingCount + (on ? 1 : -1));
  try {
    if (_bookingCount > 0) sessionStorage.setItem("icruise_booking_active", "1");
    else sessionStorage.removeItem("icruise_booking_active");
    window.dispatchEvent(new Event("icruise-booking-active-change"));
  } catch { /* ignore */ }
};
const isBookingActive = () => {
  try { return sessionStorage.getItem("icruise_booking_active") === "1"; } catch { return false; }
};

// Global maintenance gate — mounted once in App. While any announcement is Active
// (published) it shows a popup with the title + message on every page.
//  • On the traveler login route it is BLOCKING (login is unavailable).
//  • Elsewhere it is a dismissible notice.
//  • Admins are exempt (they manage the platform), so it never blocks/nags them.
//  • While a booking payment is in progress the popup is deferred; it appears
//    once the booking / e-ticket summary is closed.
export default function MaintenanceGate() {
  const location = useLocation();
  const [anns, setAnns] = useState([]);
  const [bookingActive, setBooking] = useState(isBookingActive());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`${BASE}/announcements/active`, { credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (alive) setAnns(Array.isArray(data?.announcements) ? data.announcements : []);
      } catch { /* ignore transient errors */ }
    };
    load();
    // Re-check often so the popup clears promptly once the admin sets it Inactive.
    const id = setInterval(load, 15000);
    const onBk = () => setBooking(isBookingActive());
    window.addEventListener("icruise-booking-active-change", onBk);
    return () => { alive = false; clearInterval(id); window.removeEventListener("icruise-booking-active-change", onBk); };
  }, []);

  // While a booking is active, poll the flag so we reappear right after it clears.
  useEffect(() => {
    if (!bookingActive) return;
    const t = setInterval(() => setBooking(isBookingActive()), 1500);
    return () => clearInterval(t);
  }, [bookingActive]);

  // Admins manage the platform — never gate them.
  let role = "";
  try { role = sessionStorage.getItem("icruise_role") || ""; } catch { /* ignore */ }
  if (role === "admin") return null;

  // The shared admin/partner login page is NOT overlaid here (the overlay would
  // hide the Admin/Partner dropdown). Its login form blocks Partner logins at
  // submit time instead, so Admins can still switch the dropdown and sign in.
  if (location.pathname.startsWith("/admin-partner-login")) return null;

  const blocking = /^\/login\/?$/.test(location.pathname); // traveler login
  // Non-dismissible: shows while an announcement is Active and only clears when
  // the admin sets it Inactive (deferred while a booking payment is in progress).
  const show = anns.length > 0 && !bookingActive;
  if (!show) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-4 text-3xl">
          🛠️
        </div>
        <div className="max-h-[50vh] overflow-y-auto">
          {anns.map((a) => (
            <div key={a.announcement_id} className="mb-4">
              <h2 className="text-lg font-bold text-[#141414]">{a.title}</h2>
              <p className="text-sm text-gray-600 mt-1 leading-relaxed whitespace-pre-wrap">{a.message}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-500 mt-3">
          {blocking
            ? "The platform is under maintenance right now — login is temporarily unavailable. Please try again later."
            : "The platform is under maintenance right now. Please check back once it's back to normal."}
        </p>
      </div>
    </div>
  );
}

export { isBookingActive };
