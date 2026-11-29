import { useEffect, useRef } from "react";

// Cruise prices change while a traveler page is open — the admin edits a base
// price, a price override or a discount. Calls `refresh` when the traveler
// comes back to the tab / window, and as soon as a price push arrives while
// the page is on screen (public/sw.js tells open tabs) — at most once every
// few seconds, so focus + visibility firing together fetch only once.
export default function usePriceRefresh(refresh) {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  });

  useEffect(() => {
    let last = 0;
    const run = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 3000) return;
      last = Date.now();
      refreshRef.current?.();
    };
    const onPush = (event) => {
      // A price push, or booking closed / open again (the card's sailing changed)
      if (event.data?.type !== "push-received" || !["price_update", "booking_status"].includes(event.data.kind)) return;
      last = 0;
      run();
    };
    const sw = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", run);
    sw?.addEventListener("message", onPush);
    return () => {
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", run);
      sw?.removeEventListener("message", onPush);
    };
  }, []);
}
