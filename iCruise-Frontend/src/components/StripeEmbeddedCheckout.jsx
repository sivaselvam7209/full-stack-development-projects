import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CreditCard, Loader2, Lock, X } from "lucide-react";
import { STRIPE_EMBEDDED_EVENT, loadStripeJs } from "@/utils/stripePayment";

// Stripe's hosted Checkout page has no Arabic, so Arabic-speaking travelers
// pay here instead: Stripe's own payment form (Payment Element), embedded and
// in Arabic. Card details go straight to Stripe. Opened by goToStripe()
// (utils/stripePayment.js); paying sends Stripe to the payment's return_url,
// cancelling goes to its cancel_url — the same pages as the hosted flow.
const LANG = "ar";

const APPEARANCE = {
  theme: "stripe",
  variables: {
    colorPrimary: "#2563EB",
    colorText: "#0F172A",
    colorDanger: "#DC2626",
    fontFamily: "Poppins, 'Segoe UI', Tahoma, sans-serif",
    borderRadius: "10px",
    spacingUnit: "4px",
  },
};

export default function StripeEmbeddedCheckout() {
  const [payment, setPayment] = useState(null);

  useEffect(() => {
    const open = (event) => setPayment(event.detail);
    window.addEventListener(STRIPE_EMBEDDED_EVENT, open);
    return () => window.removeEventListener(STRIPE_EMBEDDED_EVENT, open);
  }, []);

  if (!payment) return null;
  return <PaymentForm key={payment.client_secret} payment={payment} />;
}

function PaymentForm({ payment }) {
  const { t } = useTranslation();
  const label = (key, options) => t(key, { lng: LANG, ...options });
  const mountRef = useRef(null);
  const stripeRef = useRef(null);
  const elementsRef = useRef(null);
  const [state, setState] = useState("loading");   // loading | ready | paying | failed
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let element = null;
    loadStripeJs()
      .then((Stripe) => {
        if (cancelled || !mountRef.current) return;
        const stripe = Stripe(payment.publishable_key, { locale: LANG });
        const elements = stripe.elements({ clientSecret: payment.client_secret, locale: LANG, appearance: APPEARANCE });
        element = elements.create("payment", { layout: "tabs" });
        element.on("ready", () => { if (!cancelled) setState("ready"); });
        element.on("loaderror", (event) => {
          if (cancelled) return;
          setState("failed");
          setError(event?.error?.message || t("spe_load_error", { lng: LANG }));
        });
        element.mount(mountRef.current);
        stripeRef.current = stripe;
        elementsRef.current = elements;
      })
      .catch(() => {
        if (cancelled) return;
        setState("failed");
        setError(t("spe_load_error", { lng: LANG }));
      });
    return () => {
      cancelled = true;
      element?.destroy();
    };
  }, [payment, t]);

  const amount = new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency: String(payment.currency || "usd").toUpperCase(),
  }).format(Number(payment.amount) || 0);

  const pay = async () => {
    if (state !== "ready") return;
    setState("paying");
    setError("");
    window.isRedirectingToStripe = true; // Prevent session expiry on unload
    const result = await stripeRef.current.confirmPayment({
      elements: elementsRef.current,
      confirmParams: { return_url: payment.return_url },
    });
    // Only reached when the payment didn't go through — otherwise Stripe is
    // already on its way to return_url
    window.isRedirectingToStripe = false;
    setError(result?.error?.message || label("spe_pay_error"));
    setState("ready");
  };

  const cancel = () => {
    if (state === "paying") return;
    window.isRedirectingToStripe = true;
    window.location.href = payment.cancel_url;
  };

  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      role="dialog" aria-modal="true" aria-labelledby="spe-title" dir="rtl" lang={LANG}>
      <div className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <CreditCard size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="spe-title" className="text-base font-bold text-[#0F172A]">{label("spe_title")}</h2>
              <p className="text-xs text-gray-500">{label("spe_subtitle")}</p>
            </div>
          </div>
          <button type="button" onClick={cancel} disabled={state === "paying"} aria-label={label("spe_cancel")}
            className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-40 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
            <span className="text-sm text-gray-600">{label(payment.topup_reference ? "spe_for_topup" : "spe_for_booking")}</span>
            <span className="text-lg font-bold text-[#0F172A]" dir="ltr">{amount}</span>
          </div>

          {state === "loading" && (
            <p className="flex items-center justify-center gap-2 py-6 text-sm text-gray-500" role="status">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" /> {label("spe_loading")}
            </p>
          )}
          {/* Stripe draws its form in here */}
          <div ref={mountRef} className={state === "loading" || state === "failed" ? "hidden" : ""} />

          {error && (
            <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" onClick={cancel} disabled={state === "paying"}
              className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer">
              {label("spe_cancel")}
            </button>
            <button type="button" onClick={pay} disabled={state !== "ready"}
              className="flex flex-[2] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer">
              {state === "paying" && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
              {state === "paying" ? label("spe_paying") : (
                // the amount isolated, so "US$" isn't reordered inside the Arabic
                <>{label("spe_pay")} <bdi dir="ltr">{amount}</bdi></>
              )}
            </button>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-gray-400">
            <Lock size={12} aria-hidden="true" /> {label("spe_secure")}
          </p>
        </div>
      </div>
    </div>
  );
}
