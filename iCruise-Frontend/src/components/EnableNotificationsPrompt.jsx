import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  isPushSupported,
  getPushStatus,
  isAlreadySubscribed,
  enablePushNotifications,
  syncPushSubscription,
} from "../utils/pushNotifications";

const DISMISS_KEY = "icruise_push_prompt_dismissed";

// Small floating banner offering to turn on push notifications — booking
// confirmations, refunds, departure reminders, price drops on cruises the
// traveler looked at, etc. (see PUSH_NOTIFICATIONS.md). Mounted once inside
// the traveler dashboard, where a logged-in session is guaranteed (the
// backend ties every subscription to the current traveler's account).
//
// Silently renders nothing when: the browser doesn't support Web Push, a
// subscription already exists, permission was explicitly denied, or the
// traveler dismissed the banner before — this is an offer, never a blocking
// gate. When permission is already granted but no subscription exists yet
// (see the effect below), it finishes registering in the background with no
// banner at all, since there's nothing left to ask the traveler.
export default function EnableNotificationsPrompt() {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isPushSupported()) return;

      const status = await getPushStatus();
      if (status === "denied") return; // traveler explicitly blocked it — respect that, never re-ask

      const subscribed = await isAlreadySubscribed();
      if (subscribed) {
        // Set up already — but maybe by another traveler who signed in on this
        // browser before; make sure it now delivers to this one
        await syncPushSubscription();
        return;
      }

      if (status === "granted") {
        // Permission was already granted — from an earlier session, from the
        // browser's own site-settings UI, or because the backend's database
        // (and therefore its record of this subscription) was reset — but no
        // subscription actually exists. Notification.requestPermission() is a
        // no-op silent resolve when already granted (no popup), so it's safe
        // to just finish the subscribe step directly, with no banner needed:
        // there's nothing left to ask, only a registration call to make.
        await enablePushNotifications();
        return;
      }

      // status === "default" — permission genuinely undecided. This is the
      // only case that needs the banner, since requesting permission MUST be
      // triggered by a user gesture (a click) or most browsers silently
      // ignore the prompt.
      if (localStorage.getItem(DISMISS_KEY) === "1") return;
      if (!cancelled) setVisible(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const handleEnable = async () => {
    setBusy(true);
    const ok = await enablePushNotifications();
    setBusy(false);
    // Whether it worked or the traveler denied the OS prompt, there's nothing
    // more this banner can do — either way it shouldn't linger on screen.
    setVisible(false);
    if (!ok) localStorage.setItem(DISMISS_KEY, "1");
  };

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setVisible(false);
  };

  if (!visible) return null;

  // z-45: above the page, under every popup (logout, booking details…) so the
  // offer never covers a dialog. On phones it sits above the chat button.
  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="fixed bottom-24 sm:bottom-4 left-1/2 -translate-x-1/2 z-[45] w-[calc(100%-2rem)] max-w-sm sm:left-4 sm:translate-x-0"
    >
      <div className="flex items-start gap-3 rounded-2xl bg-white shadow-xl border border-gray-100 p-4">
        <div className="w-10 h-10 rounded-full bg-[#EAF1FA] flex items-center justify-center shrink-0">
          <Bell size={18} className="text-[#3869EB]" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-[#212832]">
            {t("push_prompt_title")}
          </p>
          <p className="text-[12px] text-gray-500 mt-0.5">
            {t("push_prompt_body")}
          </p>

          <div className="flex flex-col-reverse sm:flex-row gap-2 mt-3">
            <button
              onClick={handleDismiss}
              className="w-full sm:w-auto px-3 py-1.5 rounded-lg text-[12px] font-medium text-gray-500 border border-gray-200 cursor-pointer"
            >
              {t("push_prompt_not_now")}
            </button>
            <button
              onClick={handleEnable}
              disabled={busy}
              className={`w-full sm:w-auto px-3 py-1.5 rounded-lg text-[12px] font-semibold text-white bg-[#3869EB] hover:bg-[#2f57c9] transition ${busy ? "opacity-70 cursor-not-allowed" : "cursor-pointer"}`}
            >
              {busy ? t("push_prompt_enabling") : t("push_prompt_enable")}
            </button>
          </div>
        </div>

        <button
          onClick={handleDismiss}
          aria-label="Dismiss"
          className="p-1 -m-1 text-gray-300 hover:text-gray-500 cursor-pointer shrink-0"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
