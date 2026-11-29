// Web Push subscribe/unsubscribe flow — talks to the /api/push/* endpoints
// in app/api/push_api.py. See PUSH_NOTIFICATIONS.md at the repo root for the
// full backend design.

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const API = BASE.replace(/\/+$/, "");

export const isPushSupported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

// The browser's PushManager.subscribe() wants the VAPID public key as a
// Uint8Array, but the backend hands it over as a base64url string (the
// standard interchange format) — this is the standard conversion every
// Web Push tutorial uses.
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function registerServiceWorker() {
  if (!isPushSupported()) return null;
  // Reuses an existing registration if one is already active — safe to call
  // on every mount, this is not a re-register.
  return navigator.serviceWorker.register("/sw.js");
}

// Returns "granted" | "denied" | "default" | "unsupported" — never throws,
// so callers can render UI purely off this without a try/catch of their own.
export async function getPushStatus() {
  if (!isPushSupported()) return "unsupported";
  return Notification.permission; // "granted" | "denied" | "default"
}

// True once this exact browser already holds an active push subscription
// (regardless of whether the backend still has it marked active — a stale
// local subscription is harmless to re-detect as "subscribed" here; the
// backend's own /push/subscribe upsert reconciles it).
export async function isAlreadySubscribed() {
  if (!isPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return !!sub;
  } catch {
    return false;
  }
}

// The whole enable-notifications flow: register the SW, ask permission (must
// be called from a user gesture — a click handler — or most browsers silently
// ignore the prompt), subscribe with the server's VAPID key, then tell the
// backend about this device. Returns true on success.
export async function enablePushNotifications() {
  if (!isPushSupported()) return false;

  const keyRes = await fetch(`${API}/push/vapid-public-key`).catch(() => null);
  const keyData = await keyRes?.json().catch(() => null);
  if (!keyData?.enabled || !keyData?.public_key) {
    // Server has no VAPID keypair configured yet — nothing to subscribe to.
    return false;
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return false;

  const reg = await registerServiceWorker();
  if (!reg) return false;
  await navigator.serviceWorker.ready;

  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true, // required by the spec — every push must show a visible notification
      applicationServerKey: urlBase64ToUint8Array(keyData.public_key),
    });
  }

  return sendSubscription(subscription);
}

// Tells the backend this browser's subscription belongs to the logged-in
// traveler (its /push/subscribe upserts by endpoint and re-links the user).
async function sendSubscription(subscription) {
  const json = subscription.toJSON();
  const res = await fetch(`${API}/push/subscribe`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: json.keys,
      user_agent: navigator.userAgent?.slice(0, 255),
    }),
  }).catch(() => null);

  return !!res?.ok;
}

// A browser holds ONE push subscription however many travelers sign in on it.
// Re-link it to whoever is signed in now — otherwise the second traveler on a
// browser never got a push (they all kept going to the first account, even
// while someone else was signed in). Only a POST: no permission prompt.
export async function syncPushSubscription() {
  if (!isPushSupported() || Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const subscription = await reg?.pushManager.getSubscription();
    return subscription ? await sendSubscription(subscription) : false;
  } catch {
    return false;
  }
}

// Saving a cruise is asking for its price alerts. Called from the save click
// (a user gesture, so the browser may show its permission prompt when the
// traveler hasn't decided yet); already allowed → make sure this browser
// delivers to the traveler who saved it. Never asks again once blocked.
export async function enablePushForSavedCruise() {
  if (!isPushSupported() || Notification.permission === "denied") return false;
  if (Notification.permission === "granted" && (await syncPushSubscription())) return true;
  return enablePushNotifications();
}

// Reverses enablePushNotifications() — unsubscribes this browser both locally
// and on the backend. Used by a "turn off notifications" control if one is
// ever added; safe to call even if never subscribed.
export async function disablePushNotifications() {
  if (!isPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const subscription = await reg?.pushManager.getSubscription();
    if (!subscription) return true;

    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await fetch(`${API}/push/unsubscribe`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    }).catch(() => null);
    return true;
  } catch {
    return false;
  }
}
