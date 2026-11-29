// Handing a payment to Stripe. The backend answers a create-session call with
// either { url } — Stripe's hosted Checkout page — or, for Arabic (which that
// page doesn't have), { client_secret, publishable_key, return_url, cancel_url }
// for Stripe's embedded payment form, shown in Arabic by StripeEmbeddedCheckout.
// Both end on the same return_url, handled in App.jsx.

export const STRIPE_EMBEDDED_EVENT = "icruise:stripe-embedded";

export function goToStripe(data) {
  if (data?.client_secret) {
    window.dispatchEvent(new CustomEvent(STRIPE_EMBEDDED_EVENT, { detail: data }));
    return;
  }
  window.isRedirectingToStripe = true; // Prevent session expiry on unload
  window.location.href = data.url;
}

// Stripe.js, loaded once from Stripe (as Stripe requires) the first time it's needed
let stripeJs = null;

export function loadStripeJs() {
  if (window.Stripe) return Promise.resolve(window.Stripe);
  if (!stripeJs) {
    stripeJs = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/v3/";
      script.async = true;
      script.onload = () => (window.Stripe ? resolve(window.Stripe) : reject(new Error("Stripe.js unavailable")));
      script.onerror = () => {
        stripeJs = null;   // let a later attempt try again
        script.remove();
        reject(new Error("Stripe.js failed to load"));
      };
      document.head.appendChild(script);
    });
  }
  return stripeJs;
}
