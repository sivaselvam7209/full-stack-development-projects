// iCruise Egypt — Web Push service worker.
//
// Deliberately a plain static file served at /sw.js (NOT bundled through
// Vite): a service worker's scope is limited to the directory it's served
// from and everything below it, so it has to live at the site root to ever
// see requests/pushes for the whole app. Kept intentionally tiny — its only
// job is receiving a push and opening the right page on click; every actual
// notification's title/body/url is decided by the backend (push_service.py)
// and simply passed through here.

self.addEventListener("install", () => {
  // Activate immediately rather than waiting for the old worker to be
  // released — there's no offline-caching logic here to worry about
  // clobbering mid-flight, so there's nothing to lose by skipping the wait.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "iCruise Egypt", body: event.data ? event.data.text() : "" };
  }

  const title = data.title || "iCruise Egypt";
  const options = {
    body: data.body || "",
    icon: data.icon || "/vite.svg",
    badge: "/vite.svg",
    tag: data.tag || "icruise-notification",
    // Repeat pushes of the same type (same tag) replace the old one in the
    // OS tray instead of piling up — renotify so the replacement still alerts.
    renotify: true,
    data: { url: data.url || "/", notification_id: data.notification_id || null },
  };

  // Tell open iCruise tabs as well: after a "price_update" push the prices on
  // screen are stale, and the traveler pages refresh them (usePriceRefresh)
  const tellOpenTabs = self.clients.matchAll({ type: "window", includeUncontrolled: true })
    .then((tabs) => tabs.forEach((tab) => tab.postMessage({
      type: "push-received", kind: data.type || null, cruise_id: data.cruise_id || null,
    })))
    .catch(() => {});

  event.waitUntil(Promise.all([self.registration.showNotification(title, options), tellOpenTabs]));
});

// Pushes sent before they linked to the traveler dashboard pointed at
// /dashboard (the admin's page, which turns travelers away) — open the
// traveler's own dashboard instead, with the same booking.
function travelerPath(path) {
  if (path === "/dashboard" || path.startsWith("/dashboard/support/")) return "/dashboardTraveller";
  if (!path.startsWith("/dashboard?")) return path;
  const params = new URLSearchParams(path.slice("/dashboard?".length));
  const booking = params.get("booking");
  if (!booking) return "/dashboardTraveller";
  const refund = params.get("tab") === "refunds" ? "&view=refund" : "";
  return `/dashboardTraveller?booking=${encodeURIComponent(booking)}${refund}`;
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetPath = travelerPath(event.notification.data?.url || "/");

  event.waitUntil(
    (async () => {
      const clientsList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const targetUrl = new URL(targetPath, self.location.origin).href;

      // Focus an already-open iCruise tab and hand it the destination rather
      // than always opening a new one — most users already have the site open.
      for (const client of clientsList) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.postMessage({ type: "push-notification-click", url: targetPath });
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })()
  );
});
