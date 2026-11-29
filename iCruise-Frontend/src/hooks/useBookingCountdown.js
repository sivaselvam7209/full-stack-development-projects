import { useEffect, useRef, useState } from "react";

const DEADLINE_KEY = "booking_deadline";
const DURATION_MS = 4 * 60 * 1000; // 4 minutes

/**
 * Sessionstorage-backed countdown for the booking flow.
 * Persists an absolute epoch deadline so it survives refreshes and
 * Stripe redirect round-trips (wall-clock time keeps moving).
 *
 * @param {Object} opts
 * @param {boolean} opts.active   - whether the countdown should be running
 * @param {Function} opts.onExpire - called once when the countdown reaches 0
 * @param {*}        opts.resetKey - change it (after clearing the stored deadline)
 *                                   to start a fresh countdown
 * @returns {number|null} remaining milliseconds, or null when inactive
 */
export function useBookingCountdown({ active, onExpire, resetKey = 0 }) {
  const [remainingMs, setRemainingMs] = useState(null);
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  });

  useEffect(() => {
    if (!active) {
      sessionStorage.removeItem(DEADLINE_KEY);
      expiredRef.current = false;
      setRemainingMs(null);
      return;
    }

    let deadline = Number(sessionStorage.getItem(DEADLINE_KEY));
    if (!deadline || isNaN(deadline)) {
      deadline = Date.now() + DURATION_MS;
      sessionStorage.setItem(DEADLINE_KEY, String(deadline));
    }

    const tick = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        setRemainingMs(0);
        if (!expiredRef.current) {
          expiredRef.current = true;
          onExpireRef.current?.();
        }
        return;
      }
      setRemainingMs(remaining);
    };

    expiredRef.current = false;
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [active, resetKey]);

  return remainingMs;
}
