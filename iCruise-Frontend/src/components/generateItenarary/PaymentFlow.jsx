import { useState, useRef, useEffect } from "react";
import { setBookingActive } from "../MaintenanceGate";
import { useTranslation } from "react-i18next";
import {
  X, CreditCard, Wallet, Download,
  RotateCcw, AlertCircle, CheckCircle,
  XCircle, Eye, CircleCheck, Home, Check,
} from "lucide-react";
import ETicket from "./ETicket";
import BookingConfirmation from "./BookingConfirmation";
import CountdownBadge from "./CountdownBadge";
import WalletOtpModal from "./WalletOtpModal";
import { seatSelectionPayload } from "../../utils/cabinInventory";
import { seshatPopupStyle } from "./seshatTheme";
import stripeImg from "../../assets/stripe.png";
import bvWalletImg from "../../assets/bv_wallet.png";
import { goToStripe } from "@/utils/stripePayment";

const BASE = import.meta.env.VITE_API_BASE_URL;

// ── Shared wrapper ────────────────────────────────────────────────────────────
// Every popup in this flow uses the same solid blue card (matching the booking
// steps in BookingValidation) — not the cruise's own photo — regardless of
// which cruise the booking is for.
function Wrap({ children, onClose, countdown }) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 font-sans">
      <div className="relative w-[95%] max-w-[560px] max-h-[90vh] overflow-y-auto rounded-2xl p-6 text-white shadow-2xl" style={seshatPopupStyle}>
        <CountdownBadge remainingMs={countdown} position={isAr ? "top-5 left-14" : "top-5 right-14"}/>
        {/* Close button — directly on modal card, top corner (mirrors to the left in Arabic) */}
        {onClose && (
          <button onClick={onClose}
            className={`absolute top-3 z-30 w-7 h-7 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/35 text-white transition ${isAr ? "left-3" : "right-3"}`}>
            <X size={15}/>
          </button>
        )}
        <div className="relative z-10">{children}</div>
      </div>
    </div>
  );
}

function BInput({ label, placeholder, value, onChange, type = "text" }) {
  return (
    <div>
      <p className="text-[12px] font-semibold mb-1 opacity-80">{label}</p>
      <input type={type} placeholder={placeholder} value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full bg-white/15 border border-white/30 rounded-xl px-4 py-2.5 text-[13px] text-white placeholder-white/40 outline-none focus:border-white/60"/>
    </div>
  );
}

function PayOption({ Icon, image, label, sub, selected, onClick }) {
  return (
    <button onClick={onClick}
      className={`w-full flex items-center justify-between gap-3 px-5 py-4 rounded-xl transition text-start cursor-pointer ${
        selected ? "bg-[#7db1f9] ring-2 ring-white" : "bg-[#679df6] hover:bg-[#72a5f8]"
      }`}>
      <div className="flex items-center gap-4 min-w-0">
        {image
          ? <img src={image} alt={label} className="h-8 w-auto object-contain shrink-0"/>
          : Icon ? <Icon size={24} className="text-white shrink-0"/> : null}
        <div className="flex flex-col min-w-0">
          <span className="text-white font-bold text-[16px]">{label}</span>
          {sub && <span className="text-white text-[13px]">{sub}</span>}
        </div>
      </div>
      <div className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 ${
        selected ? "border-[1.5px] border-white" : "border border-white/80"
      }`}>
        {selected && <div className="w-2.5 h-2.5 bg-white rounded-full"/>}
      </div>
    </button>
  );
}

function Spinner({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="animate-spin">
      <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="3" strokeOpacity="0.25"/>
      <path d="M12 2a10 10 0 0 1 10 10" stroke="white" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  );
}

// ── Booking progress indicator (also used by BookingValidation's step header) ──
// `steps` = [{ id, label? }], `labels` = { [id]: text }. Steps before
// `currentStep` show a check mark; the current one is highlighted.
export function StepIndicator({ currentStep, steps, labels }) {
  return (
    <div className="flex items-center w-full mb-6 overflow-x-auto">
      {steps.map((step, idx) => {
        const isDone   = step.id < currentStep;
        const isActive = step.id === currentStep;
        const label    = labels?.[step.id] ?? step.label ?? "";
        return (
          <div key={step.id} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center">
              <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border ${
                isDone || isActive ? "border-white" : "border-transparent"
              }`}>
                <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[14px] sm:text-[15px] font-bold ${
                  isDone || isActive ? "bg-white text-[#488bf4]" : "bg-[#7ab1fc] text-white"
                }`}>
                  {isDone ? <Check size={18} strokeWidth={3}/> : step.id}
                </div>
              </div>
              <span className="text-white text-[10px] sm:text-[12px] mt-2 text-center leading-tight">{label}</span>
            </div>
            {idx < steps.length - 1 && <div className="flex-1 h-[1.5px] bg-white mx-2 sm:mx-4 mb-5"/>}
          </div>
        );
      })}
    </div>
  );
}

const PAYMENT_STEPS = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

// ── PHASES: 5=method 6=details 7=processing 8=success 9=pending ──────────────

export default function PaymentFlow({
  // booking context
  total          = 0,
  bookingRef     = "",
  realBookingRef,
  setRealBookingRef,
  bookingPayload = {},   // { cruise_id, cruise_name, cabin_type, cabin_price, taxes, discount, departure_date, return_date, session_key }
  travelerData   = {},   // { name, age, passport, contact, email }
  cruiseName     = "",
  image          = null,
  destination    = "",
  nights,
  duration,
  travelDates    = "",
  selectedCabin  = "Deluxe",
  livePorts      = [],
  liveShipName   = "",
  liveDeparturePort = "",
  liveReturnPort    = "",
  // phase control
  initialPhase   = 5,
  initialFailed  = false,
  showConfirmation,
  setShowConfirmation,
  onClose,
  onBack,          // back to review (phase 4)
  countdown,       // global 10-min countdown remaining ms (passed down to every Wrap)
  onPaymentSuccess, // notify parent so it can persist "active_booking" for refresh recovery
  // Show the 4-step "Book Your Cruise" progress bar on the payment-method screen.
  // Off by default: only the SeShat flow (BookingValidation) uses those 4 steps —
  // the non-AI flow (CruiseBooking) has its own step bar.
  showStepIndicator = false,
  onBeforePayment,  // optional async ({ ref, amount }) => boolean — gate before charging
  onSeatConflict,   // a picked cabin was taken meanwhile → parent reopens the seat map
}) {
  const { t, i18n } = useTranslation();

  const [phase,         setPhase]         = useState(initialPhase);
  const [paymentMethod, setPaymentMethod] = useState(initialPhase === 6 ? "wallet" : "");
  const [paymentSelected, setPaymentSelected] = useState(initialPhase === 6);
  const [paymentLoading,setPaymentLoading]= useState(false);
  const [paymentFailed, setPaymentFailed] = useState(initialFailed);
  const [paymentCancelled, setPaymentCancelled] = useState(false);
  const [showNetworkError, setShowNetworkError] = useState(false);
  // Message from the booking API when a cabin picked on the seat map is gone
  const [seatConflict, setSeatConflict] = useState("");
  const paymentDoneRef = useRef(false);

  // Overlays
  const [showTicket,       setShowTicket]       = useState(false);
  // Snapshot of e-ticket display data, captured the first time the ticket is
  // opened and reused on subsequent opens so re-fetches (which can fail once
  // the session has gone idle) don't blank out previously-shown details.
  const [ticketSnapshot,   setTicketSnapshot]   = useState(null);

  const activeRef = realBookingRef || bookingRef;

  const [walletBalance, setWalletBalance] = useState(0);
  const [walletFetched, setWalletFetched] = useState(false);
  const [walletFetching, setWalletFetching] = useState(false);
  const [walletError, setWalletError] = useState("");
  const [showTopupInput, setShowTopupInput] = useState(false);
  const [topupAmount, setTopupAmount] = useState("");

  // Wallet payment OTP verification
  const [showWalletOtpModal, setShowWalletOtpModal] = useState(false);
  const [pendingPaymentRef, setPendingPaymentRef] = useState(null);
  const [otpSending, setOtpSending] = useState(false);

  // Let the parent (BookingValidation) know we've reached the success screen so
  // it can persist "active_booking" for hard-refresh recovery — its own `phase`
  // state otherwise stays at the value it had before delegating to PaymentFlow.
  useEffect(() => {
    if (phase === 8) onPaymentSuccess?.();
  }, [phase, onPaymentSuccess]);

  // Mark a booking payment as in progress so the maintenance popup doesn't
  // interrupt it (deferred until the payment/summary flow closes).
  useEffect(() => {
    setBookingActive(true);
    return () => setBookingActive(false);
  }, []);

  useEffect(() => {
    if (phase === 6 && paymentMethod === "wallet" && !walletFetched && !walletFetching) {
      setWalletFetching(true);
      fetch(`${BASE}/wallet/balance`, { credentials: "include" })
        .then(r => r.json())
        .then(d => {
          setWalletBalance(Number(d.available_balance || 0));
          setWalletFetched(true);
          setWalletFetching(false);
        })
        .catch(() => {
          setWalletBalance(0);
          setWalletFetched(true);
          setWalletFetching(false);
        });
    }
  }, [phase, paymentMethod, walletFetched, walletFetching]);

  // ── 2-minute inactivity timeout on the wallet payment screen (and its OTP popup) ──
  // Independent of the global 10-min countdown — only sends the user back to Step 3.
  // `onBack` is captured via a ref so the 1s countdown re-renders from the parent
  // (which recreate `onBack` as a new function each tick) don't reset this timer.
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    if (!(phase === 6 && paymentMethod === "wallet")) return;

    let timeoutId;
    const INACTIVITY_MS = 2 * 60 * 1000;

    const reset = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        setShowWalletOtpModal(false);
        onBackRef.current?.();
      }, INACTIVITY_MS);
    };

    const events = ["mousemove", "keydown", "click", "touchstart"];
    events.forEach(ev => window.addEventListener(ev, reset));
    reset();

    return () => {
      clearTimeout(timeoutId);
      events.forEach(ev => window.removeEventListener(ev, reset));
    };
  }, [phase, paymentMethod]);

  // Leaving the success screen keeps the traveler signed in — only Logout or
  // 3 minutes of inactivity end a session (hooks/useSessionGuard.js).
  const closeAfterBooking = () => {
    // Clear the persisted booking state so a refresh after leaving this
    // screen doesn't re-trigger App.jsx's Hard Refresh Recovery and
    // re-show the booking confirmation popup.
    sessionStorage.removeItem("active_booking");
    sessionStorage.removeItem("booking_deadline");
    onClose?.();
  };

  const PAYMENT_METHODS = [
    { id:"stripe", Icon:CreditCard, image: stripeImg,   label: t("pf_pay_with_stripe"), sub: t("pf_stripe_sub") },
    { id:"wallet", Icon:Wallet,     image: bvWalletImg, label: t("pf_pay_with_wallet"), sub: t("pf_wallet_sub") },
  ];

  // ── Helper: create booking in DB ─────────────────────────────────────────
  // A real booking reference (e.g. from the "without AI" flow's /traveler/book
  // call) already exists before PaymentFlow mounts — only the Seshat/AI flow
  // starts from the "BK-2026-000123" placeholder and needs this to actually
  // create the booking. Re-posting here for an already-real ref would spawn a
  // second, wrongly-totalled booking (this endpoint defaults taxes to $200)
  // and that duplicate's reference would replace the correct one everywhere
  // downstream (confirmation screen, revenue).
  const createBooking = async () => {
    if (bookingRef && bookingRef !== "BK-2026-000123") return bookingRef;
    let conflict = null;
    try {
      const res = await fetch(`${BASE}/bookings`, {
        method:"POST", credentials:"include",
        headers:{"Content-Type":"application/json"},
        body: JSON.stringify({
          ...bookingPayload,
          traveler_name:     travelerData.name,
          traveler_age:      travelerData.age,
          traveler_passport: travelerData.passport,
          traveler_contact:  travelerData.contact,
          traveler_email:    travelerData.email,
          locale:            i18n.language,
          // Cabins picked on the ship seat map + the token that holds them
          ...seatSelectionPayload(bookingPayload.cruise_id),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setRealBookingRef?.(data.booking_reference);
        return data.booking_reference;
      }
      if (res.status === 409) {
        // A picked cabin was taken meanwhile — never charge for a cabin the
        // traveler doesn't get. The caller shows the message instead of paying.
        const body = await res.json().catch(() => ({}));
        conflict = new Error(typeof body.detail === "string" ? body.detail : t("pf_cabin_unavailable"));
        conflict.seatConflict = true;
      }
    } catch (_) {}
    if (conflict) throw conflict;
    return bookingRef;
  };

  // ── Stripe ────────────────────────────────────────────────────────────────
  const openStripeCheckout = async () => {
    setPaymentLoading(true);
    try {
      if (onBeforePayment) {
        const ok = await onBeforePayment({ ref: bookingRef, amount: total });
        if (!ok) { setPaymentLoading(false); return; }
      }
      const ref = await createBooking();
      const res = await fetch(`${BASE}/payments/stripe/create-session`, {
        method:"POST", credentials:"include",
        headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ booking_reference: ref, amount: total, cruise_name: cruiseName, email: travelerData.email || "", currency:"usd", locale: i18n.language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to create Stripe session");

      localStorage.setItem("stripe_booking", JSON.stringify({
        bookingRef: ref, cruiseName, image, destination, nights,
        duration: duration || bookingPayload?.duration || bookingPayload?.duration_text,
        travelDates,
        selectedCabin, travelerName: travelerData.name, travelerAge: travelerData.age,
        travelerPassport: travelerData.passport, travelerContact: travelerData.contact,
        travelerEmail: travelerData.email, total,
        discountedPrice: bookingPayload.cabin_price,
        // Full travelers list (SeShat multi-traveler flow) — restored on return
        travelers: bookingPayload.travelers,
        passengers: travelerData.passengers,
      }));

      goToStripe(data);   // hosted page, or Stripe's form in Arabic
    } catch (err) {
      if (err.seatConflict) {
        setSeatConflict(err.message);
      } else if (err instanceof TypeError || err.message === "Failed to fetch") {
        setShowNetworkError(true);
      } else {
        setPaymentFailed(true);
      }
      setPaymentLoading(false);
    }
  };

  // ── NETWORK ERROR DIALOG ───────────────────────────────────────────────────
  if (showNetworkError) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(10, 18, 40, 0.97)', backdropFilter: 'blur(6px)', fontFamily: "'Segoe UI', Arial, sans-serif"
      }}>
        <style>{`
          @keyframes ica-slidein-net {
            from { transform: translateY(32px); opacity: 0; }
            to   { transform: translateY(0);    opacity: 1; }
          }
        `}</style>
        <div style={{
          background: '#fff', borderRadius: '16px', boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
          width: 'min(440px, 92vw)', overflow: 'hidden', animation: 'ica-slidein-net 0.3s ease both'
        }}>
          <div style={{
            background: 'linear-gradient(135deg, #0a1228 0%, #1a3a6e 100%)', color: '#fff',
            padding: '28px 32px 20px', position: 'relative'
          }}>
            <h2 style={{ margin: '0 0 4px', fontSize: '22px', fontWeight: 700, letterSpacing: '-0.3px' }}>{t("pf_connection_error")}</h2>
            <p style={{ margin: 0, fontSize: '13px', opacity: 0.75 }}>{t("pf_check_network")}</p>
            <button 
              onClick={() => {
                setShowNetworkError(false);
                setPaymentFailed(false);
                setPaymentMethod("");
                setPaymentSelected(false);
                setPhase(5);
              }}
              style={{
                position: 'absolute', top: '16px', right: '16px', background: 'rgba(255,255,255,0.15)',
                border: 'none', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer',
                color: '#fff', fontSize: '18px', lineHeight: '32px', textAlign: 'center'
              }}
            >&#x2715;</button>
          </div>
          <div style={{ padding: '28px 32px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
              <AlertCircle size={48} color="#dc2626" />
            </div>
            <p style={{ fontSize: '15px', color: '#374151', marginBottom: '24px', fontWeight: 500 }}>
              {t("pf_network_issue_detected")}
            </p>
            <button 
              onClick={() => {
                setShowNetworkError(false);
                setPaymentFailed(false);
                setPaymentMethod("");
                setPaymentSelected(false);
                setPhase(5);
              }}
              style={{
                width: '100%', padding: '12px', background: 'linear-gradient(135deg, #1a3a6e, #2563eb)',
                color: '#fff', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {t("pf_back_to_payment")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── CABIN NO LONGER AVAILABLE (taken while the traveler was booking) ─────
  if (seatConflict) return (
    <Wrap onClose={onClose} countdown={countdown}>
      <div className="flex items-center justify-center mb-6 pt-2">
        <div className="w-32 h-32 rounded-full bg-white/15 flex items-center justify-center">
          <div className="w-20 h-20 rounded-full bg-white/25 flex items-center justify-center"><AlertCircle className="w-11 h-11 text-white"/></div>
        </div>
      </div>
      <h2 className="text-[24px] font-bold text-white text-center mb-2">{t("pf_cabin_unavailable_title")}</h2>
      <p className="text-white/90 text-[14px] text-center mb-2">{seatConflict}</p>
      <p className="text-white/75 text-[13px] text-center mb-6">{t("pf_not_charged")}</p>
      <div className="flex justify-center">
        <button
          onClick={() => { setSeatConflict(""); (onSeatConflict || onBack)?.(); }}
          className="px-6 py-3 rounded-xl text-white text-[14px] font-bold cursor-pointer bg-[#2563EB] hover:bg-[#1D4ED8]">
          {t("pf_choose_cabins_again")}
        </button>
      </div>
    </Wrap>
  );

  // ── PAYMENT FAILED ────────────────────────────────────────────────────────
  if (paymentFailed) return (
    <Wrap onClose={onClose} countdown={countdown}>
      
      <div className="flex items-center justify-center mb-6 pt-2">
        <div className="w-32 h-32 rounded-full bg-white/15 flex items-center justify-center">
          <div className="w-20 h-20 rounded-full bg-white/25 flex items-center justify-center"><XCircle className="w-11 h-11 text-white"/></div>
        </div>
      </div>
      <h2 className="text-[28px] font-bold text-white text-center mb-2">{t("pf_payment_failed")}</h2>
      <p className="text-white/80 text-[13px] text-center mb-5">{t("pf_something_wrong")}</p>
      <div className="w-full rounded-xl p-5 mb-6" style={{ background:"rgba(255,255,255,0.18)" }}>
        <p className="text-white text-[14px] font-semibold mb-2">{t("pf_possible_reasons")}</p>
        <p className="text-white/90 text-[13px] mb-1">{t("pf_insufficient_balance")}</p>
        <p className="text-white/90 text-[13px]">{t("pf_network_issue")}</p>
        <p className="text-white/90 text-[13px]">{t("pf_otp_limit_exceeded")}</p>
      </div>
      <div className="flex justify-center gap-3 flex-wrap">
        <button onClick={() => {
          setPaymentFailed(false);
          setWalletError("");
          setShowWalletOtpModal(false);
          setPendingPaymentRef(null);
          setWalletFetched(false);
        }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white text-white text-[13px] font-semibold hover:bg-white/10 transition" style={{ background:"rgba(255,255,255,0.12)" }}>
          <RotateCcw size={14}/> {t("pf_retry")}
        </button>
        <button onClick={() => {
          setPaymentFailed(false);
          setWalletError("");
          setShowWalletOtpModal(false);
          setPendingPaymentRef(null);
          setWalletFetched(false);
          setPaymentMethod("");
          setPaymentSelected(false);
          setPhase(5);
        }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-[13px] font-semibold transition" style={{ background:"linear-gradient(to right,#2563EB,#60A5FA)" }}>
          <CreditCard size={14}/> {t("pf_change_method")}
        </button>
        <button onClick={onClose} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/50 text-white text-[13px] font-semibold hover:bg-white/10 transition" style={{ background:"rgba(255,255,255,0.08)" }}>
          <Home size={14}/> {t("pf_go_home")}
        </button>
      </div>
    </Wrap>
  );

  // ── PAYMENT CANCELLED (user closed the wallet OTP popup) ──────────────────
  if (paymentCancelled) return (
    <Wrap onClose={onClose} countdown={countdown}>
      <div className="flex items-center justify-center mb-6 pt-2">
        <div className="w-32 h-32 rounded-full bg-white/15 flex items-center justify-center">
          <div className="w-20 h-20 rounded-full bg-white/25 flex items-center justify-center"><XCircle className="w-11 h-11 text-white"/></div>
        </div>
      </div>
      <h2 className="text-[28px] font-bold text-white text-center mb-2">{t("pf_payment_cancelled")}</h2>
      <p className="text-white/80 text-[13px] text-center mb-6">{t("pf_payment_cancelled_msg")}</p>
      <div className="flex justify-center">
        <button onClick={onClose} className="flex items-center gap-2 px-5 py-3 rounded-xl border border-white/50 text-white text-[13px] font-semibold hover:bg-white/10 transition" style={{ background:"rgba(255,255,255,0.12)" }}>
          <Home size={14}/> {t("pf_go_home")}
        </button>
      </div>
    </Wrap>
  );

  // ── PHASE 5 — Select Payment Method ──────────────────────────────────────
  if (phase === 5) {
    const isAr = i18n.language?.startsWith("ar");
    return (
    <Wrap onClose={onClose} countdown={countdown}>
      <div className="flex flex-col text-start" dir={isAr ? "rtl" : "ltr"}>
        {showStepIndicator ? (
          <>
            <h2 className={`text-white text-[26px] sm:text-[32px] font-bold mb-6 ${isAr ? "mt-4" : ""}`}>{t("pf_book_your_cruise")}</h2>
            <StepIndicator
              currentStep={4}
              steps={PAYMENT_STEPS}
              labels={{ 1: t("pf_step1_label"), 2: t("pf_step2_label"), 3: t("pf_step3_label"), 4: t("pf_step4_label") }}
            />
            <h3 className="text-white text-[22px] sm:text-[24px] font-bold mt-2 mb-1">{t("pf_payment_title")}</h3>
          </>
        ) : (
          <h2 className={`text-white text-[22px] sm:text-[24px] font-bold mb-1 ${isAr ? "mt-4" : ""}`}>{t("pf_step4_title")}</h2>
        )}
        <p className="text-white text-[15px] mb-6">{t("pf_choose_payment_method")}</p>

        {/* Cruise + Total amount due */}
        <div className="bg-[#6FA4F8] rounded-xl px-5 py-4 mb-6 text-white">
          {cruiseName && <p className="text-[13px] mb-1 opacity-90">{t("pf_cruise_colon")} {cruiseName}</p>}
          <div className="flex justify-between items-center gap-3 font-medium text-[15px]">
            <span>{t("pf_total_amount_due")}</span>
            <span className="font-bold text-[18px]">${total.toLocaleString()}</span>
          </div>
        </div>

        {/* Options — once the wallet has been checked, show its balance */}
        <div className="space-y-4 mb-8">
          {PAYMENT_METHODS.map(pm => {
            let sub = pm.sub;
            if (pm.id === "wallet" && walletFetched) {
              sub = walletBalance < total
                ? <span>{t("pf_balance_colon")} ${walletBalance.toLocaleString()} <span className="text-[#FFE2E2] font-semibold">({t("pf_insufficient")})</span></span>
                : `${t("pf_balance_colon")} $${walletBalance.toLocaleString()}`;
            }
            return (
              <PayOption key={pm.id} Icon={pm.Icon} image={pm.image} label={pm.label} sub={sub}
                selected={paymentMethod === pm.id}
                onClick={() => { setPaymentMethod(pm.id); setPaymentSelected(true); }}/>
            );
          })}
        </div>

        {/* Buttons */}
        <div className="flex justify-between items-center gap-3">
          <button onClick={onBack}
            className="w-32 sm:w-36 py-3 rounded-xl text-[14px] font-bold text-white cursor-pointer bg-[#6FA4F8] hover:bg-[#72A5F8] flex items-center justify-center gap-2">
            <span>{isAr ? "→" : "←"}</span> {t("pf_back")}
          </button>
          <button
            disabled={paymentLoading || !paymentSelected}
            onClick={() => {
              if (!paymentSelected) { setPaymentFailed(true); return; }
              if (paymentMethod === "stripe") openStripeCheckout();
              else setPhase(6); // wallet
            }}
            className="flex-1 sm:flex-none sm:w-48 py-3 rounded-xl text-[14px] font-bold text-white cursor-pointer disabled:opacity-60 bg-[#2563EB] hover:bg-[#1D4ED8] flex justify-center items-center">
            {paymentLoading ? t("pf_processing_ellipsis") : t("pf_confirm_and_pay")}
          </button>
        </div>
      </div>
    </Wrap>
    );
  }

  // ── PHASE 6 — Payment Details ─────────────────────────────────────────────
  if (phase === 6) {
    // ── Wallet — Amazon-style: show balance vs total, handle shortfall ──
    if (paymentMethod === "wallet") {
      if (!walletFetched || walletFetching) {
        return (
          <Wrap onClose={onClose} countdown={countdown}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 shrink-0"><Spinner size={36}/></div>
              <h2 className="text-[20px] font-bold">{t("pf_fetching_wallet")}</h2>
            </div>
          </Wrap>
        );
      }

      const WALLET_BALANCE = walletBalance;
      const shortfall     = Math.max(0, total - WALLET_BALANCE);
      const canPay        = WALLET_BALANCE >= total;

      const completeWalletPayment = async (ref) => {
        setPhase(7); // show "Processing Payment" screen
        if (ref) {
          try {
            const res = await fetch(`${BASE}/wallet/pay-booking`, {
              method:"POST", credentials:"include",
              headers:{"Content-Type":"application/json"},
              body: JSON.stringify({ booking_reference: ref, amount: total }),
            });
            if (res.ok) {
              setPhase(8); // success
            } else {
              const err = await res.json().catch(() => ({}));
              setWalletError(err.detail || t("pf_failed_wallet_payment"));
              setPaymentFailed(true);
            }
          } catch (err) {
            if (err instanceof TypeError || err.message === "Failed to fetch") {
              setShowNetworkError(true);
            } else {
              setWalletError(t("pf_server_error_wallet_deduction"));
              setPaymentFailed(true); // failure
            }
          }
        } else setPaymentFailed(true);
      };

      const handlePayNowClick = async () => {
        setOtpSending(true);
        try {
          const ref = await createBooking();
          if (!ref) { setPaymentFailed(true); return; }
          const res = await fetch(`${BASE}/wallet/send-payment-otp`, {
            method: "POST", credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ booking_reference: ref, email: travelerData.email }),
          });
          if (res.ok) {
            setPendingPaymentRef(ref);
            setShowWalletOtpModal(true);
          } else {
            const err = await res.json().catch(() => ({}));
            setWalletError(err.detail || t("pf_failed_send_otp"));
          }
        } catch (err) {
          if (err.seatConflict) {
            setSeatConflict(err.message);
          } else if (err instanceof TypeError || err.message === "Failed to fetch") {
            setShowNetworkError(true);
          } else {
            setWalletError(t("pf_server_error_sending_otp"));
          }
        } finally {
          setOtpSending(false);
        }
      };

      return (
        <Wrap onClose={showWalletOtpModal ? undefined : onClose} countdown={showWalletOtpModal ? null : countdown}>


          <div className="flex items-center gap-4 mb-4 mt-1">
            <div className="w-[50px] h-[50px] rounded-full flex items-center justify-center shrink-0 border border-white/30" style={{ background:"rgba(255,255,255,0.2)" }}>
              <Wallet size={24} className="text-white"/>
            </div>
            <div>
              <h2 className="text-white text-[26px] font-bold leading-tight">{t("dt_wallet")}</h2>
              <p className="text-white/90 text-[15px]">{t("pf_balance_colon")} ${WALLET_BALANCE.toLocaleString()}</p>
            </div>
          </div>

          {/* Full width divider line */}
          <div className="border-t border-white/20 w-[calc(100%+3rem)] -mx-6 my-6" />

          {/* Amount Card */}
          <div className={`rounded-2xl px-6 py-6 mb-2 flex flex-col justify-center ${walletError ? "border-2 border-red-400" : ""}`} style={{ background:"rgba(255,255,255,0.15)" }}>
            <div className={`flex w-full ${showTopupInput ? "flex-col gap-3" : "justify-between items-center"}`}>
              <div>
                <p className="text-white font-bold tracking-widest text-[11px] uppercase mb-1">{t("pf_total_amount_caps")}</p>
                <p className="text-white text-[34px] font-bold leading-none">${total.toLocaleString()}</p>
              </div>
              {!showTopupInput ? (
                <button
                  onClick={() => setShowTopupInput(true)}
                  className="px-5 py-2.5 rounded-lg text-[14px] font-bold text-white border border-white/50 hover:bg-white/10 transition cursor-pointer"
                  style={{ background:"rgba(255,255,255,0.15)" }}>
                  {t("pf_add_wallet_amount")}
                </button>
              ) : (
                <div className="flex flex-col gap-2 w-full">
                <div className="flex items-center gap-2">
                  <span className="text-white font-bold text-[18px]">$</span>
                  <input
                    type="number"
                    value={topupAmount}
                    onChange={(e) => setTopupAmount(e.target.value)}
                    placeholder={t("pf_custom_amount")}
                    className="flex-1 min-w-0 bg-white/10 border border-white/30 rounded-lg px-3 py-2 text-white text-[14px] outline-none"
                    autoFocus
                  />
                  <button onClick={() => setShowTopupInput(false)} className="shrink-0 px-2 py-2 rounded-lg text-white/70 hover:text-white transition">
                    <X size={18}/>
                  </button>
                </div>
                  <button
                    onClick={async () => {
                      if (!topupAmount || isNaN(topupAmount) || Number(topupAmount) <= 0) return;
                      setWalletFetching(true);
                      setWalletError("");
                      try {
                        // Save booking context so we can restore it after Stripe redirect
                        const ctx = {
                          bookingRef:      activeRef,
                          cruiseName,      destination,    nights,         travelDates,
                          duration:        duration || bookingPayload?.duration || bookingPayload?.duration_text,
                          selectedCabin,
                          // cruise-level ids needed to rebuild bookingPayload on return
                          cruise_id:       bookingPayload.cruise_id,
                          session_key:     bookingPayload.session_key,
                          departure_date:  bookingPayload.departure_date,
                          return_date:     bookingPayload.return_date,
                          taxes:           bookingPayload.taxes,
                          discount:        bookingPayload.discount,
                          discountedPrice: bookingPayload.cabin_price,
                          // traveler data — restored into BookingValidation on return
                          travelerName:     travelerData.name,
                          travelerAge:      travelerData.age,
                          travelerPassport: travelerData.passport,
                          travelerContact:  travelerData.contact,
                          travelerEmail:    travelerData.email,
                          passengers:       travelerData.passengers,
                          travelers:        bookingPayload.travelers,
                          total,
                        };
                        localStorage.setItem("stripe_booking", JSON.stringify(ctx));

                        const res = await fetch(`${BASE}/payments/stripe/create-topup-session`, {
                          method: "POST", credentials: "include",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ amount: Number(topupAmount), locale: i18n.language }),
                        });

                        if (res.status === 401) {
                          setWalletError(t("pf_session_expired_wallet"));
                          setWalletFetching(false);
                          return;
                        }

                        if (res.ok) {
                          const data = await res.json();
                          goToStripe(data);   // hosted page, or Stripe's form in Arabic
                          return;
                        }

                        const errData = await res.json().catch(() => ({}));
                        setWalletError(errData.detail || t("pf_failed_stripe_topup"));
                      } catch {
                        setWalletError(t("pf_network_error_check"));
                      }
                      setWalletFetching(false);
                    }}
                    className="w-full px-4 py-2.5 rounded-lg text-[14px] font-bold text-white cursor-pointer shadow"
                    style={{ background:"linear-gradient(to right, #4F8AFB, #2A64E1)" }}>
                    {t("pf_add")}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Validation Error Message */}
          {walletError && (
             <div className="flex items-center gap-2 mb-8 text-red-700 bg-red-100 px-4 py-2 rounded-lg border-l-4 border-red-500">
               <AlertCircle size={16} className="shrink-0"/>
               <span className="text-[13px] font-semibold">{walletError}</span>
             </div>
          )}

          {/* Pay Button */}
          <div className={`flex justify-between mb-2 ${!walletError ? "mt-12" : "mt-4"}`}>
            <button
              onClick={() => {
                setWalletError("");
                setPaymentMethod("");
                setPaymentSelected(false);
                setPhase(5);
              }}
              className="px-6 py-3 rounded-xl text-[14px] font-bold text-white border border-white/50 cursor-pointer hover:bg-white/10 transition"
              style={{ background:"rgba(255,255,255,0.15)" }}>
              {t("pf_change_payment_method")}
            </button>
            <button
              disabled={otpSending}
              onClick={() => {
                if (WALLET_BALANCE < total) {
                  setWalletError(t("pf_insufficient_funds_wallet"));
                  return;
                }
                setWalletError("");
                handlePayNowClick();
              }}
              className="px-10 py-3 rounded-xl text-[16px] font-bold text-white cursor-pointer shadow-lg hover:opacity-90 transition disabled:opacity-60"
              style={{ background:"linear-gradient(to right, #4F8AFB, #2A64E1)" }}>
              {otpSending ? t("pf_sending_otp") : t("pf_pay_now")}
            </button>
          </div>

          {showWalletOtpModal && (
            <WalletOtpModal
              bookingReference={pendingPaymentRef}
              email={travelerData.email}
              countdown={countdown}
              onVerified={() => {
                setShowWalletOtpModal(false);
                completeWalletPayment(pendingPaymentRef);
              }}
              onMaxAttemptsReached={() => {
                setShowWalletOtpModal(false);
                if (pendingPaymentRef) {
                  fetch(`${BASE}/bookings/${pendingPaymentRef}/status`, {
                    method: "PATCH", credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ status: "cancelled" }),
                  }).catch(() => {});
                }
                setWalletError("");
                setPaymentFailed(true);
              }}
              onClose={() => {
                setShowWalletOtpModal(false);
                if (pendingPaymentRef) {
                  fetch(`${BASE}/bookings/${pendingPaymentRef}/status`, {
                    method: "PATCH", credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ status: "cancelled" }),
                  }).catch(() => {});
                }
                setWalletError("");
                setPaymentCancelled(true);
              }}
            />
          )}
        </Wrap>
      );
    }

    // Stripe
    if (paymentMethod === "stripe") return (
      <Wrap onClose={onClose} countdown={countdown}>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0"><CreditCard size={20}/></div>
          <h2 className="text-[20px] font-semibold">{t("pf_stripe_title")}</h2>
        </div>
        <div className="border-t border-white/30 mb-5"/>
        <p className="text-[13px] opacity-85 mb-4">{t("pf_redirect_stripe_secure")}</p>
        <div className="bg-white/15 rounded-xl px-5 py-4 text-center">
          <p className="text-[13px] font-semibold">{t("pf_amount_to_pay")}</p>
          <p className="text-[22px] font-bold mt-1">${total.toLocaleString()}</p>
        </div>
        <div className="mt-6 flex justify-between gap-3">
          <button onClick={() => setPhase(5)} className="px-6 py-2.5 rounded-xl text-[13px] font-semibold border border-white/50 cursor-pointer" style={{ background:"rgba(255,255,255,0.15)" }}>{t("pf_back")}</button>
          <button onClick={openStripeCheckout} className="px-8 py-2.5 rounded-xl text-[14px] font-bold text-white cursor-pointer" style={{ background:"linear-gradient(to right,#7C3AED,#4F46E5)" }}>{t("pf_continue_to_stripe")}</button>
        </div>
      </Wrap>
    );
  }

  // ── PHASE 7 — Processing ──────────────────────────────────────────────────
  if (phase === 7) return (
    <Wrap onClose={onClose} countdown={countdown}>
      <div className="flex items-center gap-3 mb-4">
        <div className="w-9 h-9 shrink-0"><Spinner size={36}/></div>
        <h2 className="text-[20px] font-bold">{t("pf_processing_payment")}</h2>
      </div>
      <div className="border-t border-white/30 mb-5"/>
      <div className="flex items-center gap-2 bg-white/10 border border-yellow-300/40 rounded-xl px-4 py-3 mb-4">
        <AlertCircle size={16} className="text-yellow-300 shrink-0"/>
        <span className="text-[13px] font-medium">{t("pf_do_not_refresh")}</span>
      </div>
      <div className="bg-white/10 rounded-xl px-4 py-4 space-y-3">
        <div className="flex items-center gap-3"><CheckCircle size={16} className="text-green-300 shrink-0"/><span className="text-[13px]">{t("pf_validating_payment")}</span></div>
        <div className="flex items-center gap-3"><CheckCircle size={16} className="text-green-300 shrink-0"/><span className="text-[13px]">{t("pf_performing_otp_auth")}</span></div>
      </div>
    </Wrap>
  );

  // ── PHASE 8 — Success ─────────────────────────────────────────────────────
  if (phase === 8) return (
    <>
      {showConfirmation && (
        <BookingConfirmation
          onClose={() => { setShowConfirmation(false); closeAfterBooking(); }}
          bookingId={activeRef}
          cruiseName={cruiseName}
          cabinType={`${selectedCabin} ${t("pf_cabin_suffix")}`}
          travelDates={travelDates}
          travelerName={travelerData?.name}
          travelerEmail={travelerData?.email}
          travelerContact={travelerData?.contact}
          travelerAge={travelerData?.age}
          travelerPassport={travelerData?.passport}
          totalPaid={total}
        />
      )}
      <Wrap onClose={closeAfterBooking} countdown={countdown}>

        <div className="flex items-center justify-center mb-6 pt-2">
          <div className="w-32 h-32 rounded-full bg-white/15 flex items-center justify-center">
            <div className="w-20 h-20 rounded-full bg-white/25 flex items-center justify-center">
              <CircleCheck className="w-11 h-11 text-white" strokeWidth={2.5}/>
            </div>
          </div>
        </div>
        <h2 className="text-[28px] font-bold text-white text-center mb-2">{t("pf_payment_successful")}</h2>
        <p className="text-white/80 text-[13px] text-center mb-5">{t("pf_payment_completed")}</p>
        <div className="w-full rounded-xl px-6 py-4 mb-6 flex items-center justify-center" style={{ background:"rgba(255,255,255,0.18)" }}>
          <p className="text-white text-[14px]">{t("dt_booking_id")}: <span className="font-bold">{activeRef}</span></p>
        </div>
        <div className="flex justify-center gap-4">
          <button onClick={() => setShowConfirmation(true)} className="flex items-center gap-2 px-5 py-3 rounded-xl border border-white text-white text-[13px] font-semibold hover:bg-white/10 transition" style={{ background:"rgba(255,255,255,0.12)" }}>
            <Eye size={15}/> {t("pf_view_booking")}
          </button>
          <button onClick={() => {
            if (!ticketSnapshot) {
              setTicketSnapshot({
                bookingRef:        activeRef,
                cruiseName,
                shipName:          liveShipName,
                nights,
                duration:          duration || bookingPayload?.duration,
                travelerName:      travelerData.name,
                travelerAge:       travelerData.age,
                travelerPassport:  travelerData.passport,
                travelDates,
                cabinType:         `${selectedCabin} ${t("pf_cabin_suffix")}`,
                destination,
                ports:             livePorts,
                departurePort:     liveDeparturePort,
                returnPort:        liveReturnPort,
              });
            }
            setShowTicket(true);
          }} className="flex items-center gap-2 px-5 py-3 rounded-xl text-white text-[13px] font-semibold transition" style={{ background:"linear-gradient(to right,#2563EB,#60A5FA)" }}>
            <Download size={15}/> {t("pf_download_ticket")}
          </button>
        </div>
      </Wrap>

      {showTicket && ticketSnapshot && (
        <ETicket
          onClose={() => setShowTicket(false)}
          onResolved={(partial) => setTicketSnapshot(prev => {
            const next = { ...prev };
            Object.entries(partial).forEach(([k, v]) => { if (v !== undefined) next[k] = v; });
            return next;
          })}
          {...ticketSnapshot}
        />
      )}
    </>
  );

  return null;
}