import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Loader2, X } from "lucide-react";
import { useTranslation } from "react-i18next";

const API = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
const NAMES = { google: "Google", microsoft: "Microsoft" };
const NETWORK_ERROR = "network";   // shown translated

// The page to type the code on, shown without "https://www." (google.com/device)
const shortUrl = (url) => String(url || "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

// The Clipboard API only exists on secure (https / localhost) pages — the test
// server is http://, so fall back to a hidden text box + execCommand there.
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(box);
    return ok;
  } catch {
    return false;
  }
}

const formatTime = (seconds) => {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * "Sign in with a code" — Google / Microsoft sign-in on a site they won't send
 * a sign-in back to (the test server's http://<IP>; see utils/codeSignIn.js).
 * Gets a code from the backend (/auth/device/<provider>/start), shows it with
 * the page to enter it on, and asks the backend every few seconds whether the
 * user has finished there (/auth/device/poll). The backend then logs them in
 * with the same checks as the normal Google / Microsoft sign-in.
 *
 *   onSignedIn(result)  logged in — result: { role, redirect? }
 *   onRefused(detail)   signed in, but not allowed (e.g. not an admin)
 */
export default function DeviceSignInModal({ provider, role = "traveler", onClose, onSignedIn, onRefused }) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === "ar";
  const name = NAMES[provider] || provider;

  const [phase, setPhase] = useState("starting");   // starting | waiting | denied | expired | error
  const [flow, setFlow] = useState(null);           // { user_code, verification_url, expires_in, interval }
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [attempt, setAttempt] = useState(0);        // "Get a new code" starts over

  // The latest callbacks without restarting the sign-in when the page re-renders
  const callbacks = useRef({ onSignedIn, onRefused });
  useEffect(() => {
    callbacks.current = { onSignedIn, onRefused };
  });

  useEffect(() => {
    let alive = true;
    let timer = null;

    const poll = async () => {
      try {
        const res = await fetch(`${API}/auth/device/poll`, { method: "POST", credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (!alive) return;
        if (res.ok && data.status === "pending") {
          timer = setTimeout(poll, (data.interval || 5) * 1000);
          return;
        }
        if (data.status === "ok") {
          callbacks.current.onSignedIn?.(data);
          return;
        }
        if (data.status === "refused") {
          callbacks.current.onRefused?.(data.detail);
          return;
        }
        setPhase(data.status === "denied" ? "denied" : data.status === "expired" ? "expired" : "error");
        setError(typeof data.detail === "string" ? data.detail : "");
      } catch {
        if (alive) timer = setTimeout(poll, 5000);   // a network blip — keep asking
      }
    };

    (async () => {
      try {
        const res = await fetch(`${API}/auth/device/${provider}/start`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role }),
        });
        const data = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) {
          setError(typeof data.detail === "string" ? data.detail : "");
          setPhase("error");
          return;
        }
        setFlow(data);
        setSecondsLeft(data.expires_in || 0);
        setPhase("waiting");
        timer = setTimeout(poll, (data.interval || 5) * 1000);
      } catch {
        if (!alive) return;
        setError(NETWORK_ERROR);
        setPhase("error");
      }
    })();

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [provider, role, attempt]);

  // Countdown to the code's expiry
  useEffect(() => {
    if (phase !== "waiting") return undefined;
    const tick = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(tick);
          setPhase("expired");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [phase]);

  const handleCopy = async () => {
    if (flow?.user_code && (await copyText(flow.user_code))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // A fresh code: back to "Getting your code…" and start over
  const retry = () => {
    setPhase("starting");
    setError("");
    setCopied(false);
    setAttempt((n) => n + 1);
  };

  return (
    // No close on a click outside: the user comes back from another tab or their
    // phone while it's waiting — only Cancel / ✕ close it
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-signin-title"
        dir={isRTL ? "rtl" : "ltr"}
        className="relative w-full max-w-[420px] rounded-2xl bg-white p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t("device_cancel", { defaultValue: "Cancel" })}
          className="absolute top-4 end-4 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
        >
          <X size={18} />
        </button>

        <h2 id="device-signin-title" className="pe-8 text-lg font-semibold text-[#141414]">
          {t("device_title", { name, defaultValue: "Sign in with {{name}}" })}
        </h2>

        {phase === "starting" && (
          <div className="flex items-center gap-2 py-10 justify-center text-sm text-gray-500">
            <Loader2 size={18} className="animate-spin" />
            {t("device_starting", { defaultValue: "Getting your code…" })}
          </div>
        )}

        {phase === "waiting" && flow && (
          <>
            <ol className="mt-4 space-y-4 text-sm text-[#313131]">
              <li>
                <p className="mb-2">
                  <span className="font-semibold">1.</span>{" "}
                  {t("device_step_open", { defaultValue: "Open this page (in a new tab or on your phone):" })}
                </p>
                <a
                  href={flow.verification_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#3869EB] px-3 py-1.5 font-medium text-[#3869EB] hover:bg-blue-50"
                  dir="ltr"
                >
                  {shortUrl(flow.verification_url)} <ExternalLink size={14} />
                </a>
              </li>
              <li>
                <p className="mb-2">
                  <span className="font-semibold">2.</span>{" "}
                  {t("device_step_code", { defaultValue: "Enter this code:" })}
                </p>
                <div className="flex items-center gap-2" dir="ltr">
                  <span className="select-all rounded-lg bg-[#EAF1FA] px-4 py-2 font-mono text-2xl font-bold tracking-[0.2em] text-[#03206C]">
                    {flow.user_code}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
                  >
                    {copied ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
                    {copied ? t("device_copied", { defaultValue: "Copied" }) : t("device_copy", { defaultValue: "Copy" })}
                  </button>
                </div>
              </li>
              <li>
                <p>
                  <span className="font-semibold">3.</span>{" "}
                  {t("device_step_account", {
                    name,
                    defaultValue: "Choose your {{name}} account and allow access. This page signs you in by itself.",
                  })}
                </p>
              </li>
            </ol>

            <div className="mt-5 flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2.5 text-xs text-gray-500">
              <span className="flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-[#3869EB]" />
                {t("device_waiting", { name, defaultValue: "Waiting for you to finish on {{name}}…" })}
              </span>
              <span className="shrink-0 tabular-nums" dir="ltr">{formatTime(secondsLeft)}</span>
            </div>
          </>
        )}

        {(phase === "denied" || phase === "expired" || phase === "error") && (
          <div className="py-6 text-center">
            <p className="text-sm text-red-600" role="alert">
              {phase === "denied"
                ? t("device_denied", { name, defaultValue: "Sign-in was cancelled on {{name}}." })
                : phase === "expired"
                  ? t("device_expired", { defaultValue: "This code has expired." })
                  : error === NETWORK_ERROR
                    ? t("device_network_error", { defaultValue: "Couldn't reach the server. Please check your connection." })
                    : error || t("device_error", { defaultValue: "Something went wrong. Please try again." })}
            </p>
            <button
              type="button"
              onClick={retry}
              className="mt-4 rounded-lg bg-[#3869EB] px-5 py-2 text-sm font-semibold text-white hover:bg-[#2f57c9]"
            >
              {phase === "expired"
                ? t("device_new_code", { defaultValue: "Get a new code" })
                : t("device_try_again", { defaultValue: "Try again" })}
            </button>
          </div>
        )}

        <p className="mt-5 text-[11px] leading-relaxed text-gray-400">
          {t("device_why", {
            name,
            defaultValue: "This site has no secure (https) address yet, so {{name}} sign-in uses a code instead of opening {{name}}'s page.",
          })}
        </p>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-[#141414] hover:bg-gray-50"
          >
            {t("device_cancel", { defaultValue: "Cancel" })}
          </button>
        </div>
      </div>
    </div>
  );
}
