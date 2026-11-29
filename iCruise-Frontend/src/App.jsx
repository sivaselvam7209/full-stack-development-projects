import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import MainLayout from "./layouts/MainLayout";
import ScrollToTop from "./components/ScrollTop";
import SessionExpiredModal from "./components/SessionExpiredModal";
import StripeEmbeddedCheckout from "./components/StripeEmbeddedCheckout";
import SessionWarningModal from "./components/SessionWarningModal";
import BookingValidation from "./components/generateItenarary/BookingValidation";
import { useSessionGuard } from "./hooks/useSessionGuard";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// A booking's own countdown only ever runs 10 minutes — a saved snapshot
// older than that is an abandoned session (the tab was left open, or the
// flow never explicitly closed to clear it), not one worth resuming. Without
// this check, an old booking's totals/traveler info can resurface and
// silently overwrite whatever the traveler is doing right now.
const ACTIVE_BOOKING_MAX_AGE_MS = 15 * 60 * 1000; // 10-min countdown + buffer

function loadActiveBooking() {
  const saved = sessionStorage.getItem("active_booking");
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved);
    if (!parsed.savedAt || Date.now() - parsed.savedAt > ACTIVE_BOOKING_MAX_AGE_MS) {
      sessionStorage.removeItem("active_booking");
      sessionStorage.removeItem("booking_deadline");
      return null;
    }
    return parsed;
  } catch {
    sessionStorage.removeItem("active_booking");
    return null;
  }
}

// Pages — public
import Home from "./pages/Home";
import About from "./pages/About";
import BecomePartner from "./pages/WantPartner";
import NotFound from "./pages/NotFound";

// Auth
import AdminPartnerLogin from "./pages/Login";
import LoginPage from "./pages/travellerLogin/LoginPage";
import MaintenanceGate from "./components/MaintenanceGate";
import ForgotPassword from "./pages/travellerLogin/ForgotPasswordPage";
import DashboardTraveller from "./pages/travellerLogin/DashboardTraveller";
import CreateAccount from "./pages/travellerSignUp/CreateAccount";
import CreateAccountVerification from "./pages/travellerSignUp/CreateAccountVerification";

// Dashboard
import Listings from "./pages/dashboard/Listing";
import SmartTripPlanner from "./pages/dashboard/SmartTripPlanner";
import BudgetList from "./pages/dashboard/BudgetList";
import CruiseList from "./pages/dashboard/CruiseList";
import CruiseMapping from "./pages/dashboard/CruiseMapping";
import DestinationList from "./pages/dashboard/DestinationList";
import DurationList from "./pages/dashboard/DurationList";
import TravelList from "./pages/dashboard/TravelList";
import PartnerManagement from "./pages/dashboard/PartnerManagement";
import AgencyManagement from "./pages/dashboard/AgencyManagement";
import AdminHelpSupport from "./pages/dashboard/AdminHelpSupport";
import AdminRatingsPage from "./pages/dashboard/AdminRatingsPage";
import HelpSupport from "./pages/dashboard/HelpSupport";

// Traveler booking (no AI)
import StartExplore from "./pages/home/StartExplore";

// Sprint 5
import BookingList from "./pages/bookings/BookingList";
import Revenue from "./pages/revenue/Revenue";
import PartnerListings from "./pages/partner/PartnerListings";
import PartnerBookings from "./pages/partner/PartnerBookings";
import PartnerRevenue from "./pages/partner/PartnerRevenue";
import PartnerRatingsPage from "./pages/partner/PartnerRatingsPage";
import PartnerCruiseDetails from "./pages/partner/CruiseDetails";

const SESSION_API = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

function ProtectedRoute({ children, allowedRoles }) {
  const location = useLocation();
  const [role, setRole] = useState(() => sessionStorage.getItem("icruise_role"));
  // No role in this tab (e.g. a newly opened tab): ask the server whether the
  // session is still alive before sending the user to the login page —
  // opening a new tab must not log anyone out.
  const [checking, setChecking] = useState(() => !sessionStorage.getItem("icruise_role"));

  useEffect(() => {
    if (!checking) return undefined;
    let cancelled = false;
    (async () => {
      let restored = null;
      try {
        const alive = await fetch(`${SESSION_API}/auth/session-check`, { credentials: "include" });
        if (alive.ok) {
          const me = await fetch(`${SESSION_API}/auth/me`, { credentials: "include" });
          if (me.ok) {
            const data = await me.json();
            restored = String(data?.role || "").toLowerCase() || null;
          }
        }
      } catch { /* treat as signed out */ }
      if (cancelled) return;
      if (restored) {
        sessionStorage.setItem("icruise_role", restored);
        setRole(restored);
      }
      setChecking(false);
    })();
    return () => { cancelled = true; };
  }, [checking]);

  if (checking) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-gray-400">Loading…</div>;
  }

  if (!role) {
    const isAdminPath = [
      "/dashboard", "/listing", "/bookings", "/smarttrip",
      "/revenue-commission", "/partner-management", "/agency-management", "/partner"
    ].some((p) => location.pathname === p || location.pathname.startsWith(p + "/"));

    const loginPath = isAdminPath ? "/admin-partner-login" : "/login";
    return <Navigate to={loginPath} replace state={{ sessionExpired: true, from: location.pathname }} />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    if (role === "admin") return <Navigate to="/dashboard" replace />;
    if (role === "partner") return <Navigate to="/partner/dashboard" replace />;
    return <Navigate to="/" replace />;
  }

  return children;
}

// Inner component — must be inside BrowserRouter to use useNavigate/useLocation
// /cruises/<id> (older cruise push notifications) → that cruise on the explore page
function CruiseLinkRedirect() {
  const { id } = useParams();
  return <Navigate to={`/explore?cruise=${encodeURIComponent(id)}`} replace />;
}

function AppInner() {
  const { warningActive, warningSeconds, extendSession } = useSessionGuard();
  const navigate = useNavigate();

  // sw.js (the Web Push service worker — see public/sw.js) posts this message
  // when a push notification is clicked while an iCruise tab is ALREADY open:
  // clients.openWindow() would open a redundant second tab in that case, so
  // the service worker instead focuses this tab and leaves the actual
  // navigation to us, since only the page (not the worker) holds a router.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const handler = (event) => {
      if (event.data?.type === "push-notification-click" && event.data.url) {
        navigate(event.data.url);
      }
    };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, [navigate]);
  const [stripePopup,      setStripePopup]      = useState(null); // null | "processing" | "success" | "cancelled" | "failed"
  const [stripeBooking,    setStripeBooking]    = useState(null); // saved booking context
  const [stripeResult,     setStripeResult]     = useState(null); // "success" | "failed" — shown after processing
  const [persistentBooking, setPersistentBooking] = useState(null);

  // Hard Refresh Recovery for Booking Flow
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("stripe_status") && localStorage.getItem("stripe_booking")) {
      sessionStorage.removeItem("active_booking");
      sessionStorage.removeItem("booking_deadline"); // prevent stale countdown from firing on return
      return;
    }
    const saved = loadActiveBooking();
    if (saved) setPersistentBooking(saved);
  }, []);

  // Resume an in-progress booking after the user logs back in (10-min countdown expiry)
  useEffect(() => {
    const handler = () => {
      const saved = loadActiveBooking();
      if (saved) setPersistentBooking(saved);
    };
    window.addEventListener("resume-booking", handler);
    return () => window.removeEventListener("resume-booking", handler);
  }, []);

  // Handle Stripe return redirect
  useEffect(() => {
    const params    = new URLSearchParams(window.location.search);
    const status    = params.get("stripe_status");
    // Hosted page: ?session_id=cs_…; Arabic (embedded form): ?payment_intent=pi_…
    const sessionId = params.get("session_id") || params.get("payment_intent");
    const ref       = params.get("ref");
    if (!status) return;

    window.history.replaceState({}, "", window.location.pathname);

    // Restore saved booking context from localStorage
    const saved = localStorage.getItem("stripe_booking");
    if (!saved) return; // Skip if this is a refresh
    const ctx   = JSON.parse(saved);
    localStorage.removeItem("stripe_booking");

    // For topup returns, `ref` is the TOPUP-XXXXXXXX reference — do NOT override
    // the booking reference with it.  For regular Stripe payment, `ref` IS the
    // booking reference and should take precedence over ctx.bookingRef.
    const isTopupReturn = status === "topup_success" || status === "topup_cancelled";
    const isWalletDashboardTopup = ctx.source === "wallet_dashboard";
    setStripeBooking({
      ...ctx,
      bookingRef: isTopupReturn ? (ctx.bookingRef || null) : (ref || ctx.bookingRef),
    });

    if (status === "success" && sessionId && ref) {
      // Show Processing screen first
      setStripePopup("processing");
      fetch(`${BASE}/payments/stripe/verify`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, booking_reference: ref }),
      })
        .then(r => r.json())
        .then(d => {
          const result = d.success ? "success" : "failed";
          setStripeResult(result);
          // Show processing for at least 2.5s then transition
          setTimeout(() => setStripePopup(result), 2500);
        })
        .catch(() => {
          setStripeResult("failed");
          setTimeout(() => setStripePopup("failed"), 2500);
        });
    } else if (status === "topup_success" && sessionId && ref) {
      // Top-up wallet, show processing, then reopen wallet
      if (!isWalletDashboardTopup) setStripePopup("topup_processing");
      fetch(`${BASE}/payments/stripe/verify-topup`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, topup_reference: ref }),
      })
        .then(async r => {
          if (r.status === 401) {
            // JWT expired during Stripe checkout — send to login; payment is
            // already captured and the topup record is PENDING in the DB.
            // After re-login, the user can complete the flow or contact support.
            setStripePopup(null);
            window.location.href = `/login?reason=session_expired&topup_ref=${encodeURIComponent(ref)}`;
            return null;
          }
          const data = await r.json();
          if (!r.ok) {
            throw new Error(data.detail || "Wallet top-up verification failed.");
          }
          return data;
        })
        .then(d => {
          if (!d) return; // redirect already in progress
          if (isWalletDashboardTopup) {
            navigate("/dashboardTraveller?tab=wallet&topup=success", { replace: true });
          } else {
            // Booking-flow top-ups: show processing for 1.5s then drop them
            // back into the existing wallet payment screen.
            setTimeout(() => setStripePopup("topup_success"), 1500);
          }
        })
        .catch(err => {
          console.error("verify-topup error:", err);
          alert(
            `Wallet top-up verification failed: ${err.message}\n\n` +
            `Your Stripe payment may have been captured. Please contact support with reference: ${ref}`
          );
          setStripePopup(null);
          if (isWalletDashboardTopup) {
            navigate("/dashboardTraveller?tab=wallet", { replace: true });
          }
        });
    } else if (status === "topup_cancelled") {
      if (isWalletDashboardTopup) {
        navigate("/dashboardTraveller?tab=wallet", { replace: true });
      } else {
        // User backed out of a booking-flow top-up, reopen its wallet screen.
        setStripePopup("topup_success");
      }
    } else {
      // Payment cancelled — mark booking as cancelled in DB
      const cancelRef = ref || ctx.bookingRef;
      if (cancelRef) {
        fetch(`${BASE}/bookings/${cancelRef}/status`, {
          method: "PATCH", credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "cancelled" }),
        }).catch(() => {});
      }
      setStripePopup("cancelled");
    }
  }, [navigate]);

  return (
    <>
      <ScrollToTop />
      <SessionExpiredModal />
      {/* Stripe's payment form in Arabic (the hosted page has no Arabic) */}
      <StripeEmbeddedCheckout />

      {/* ── Persistent Booking (Hard Refresh Recovery) ── */}
      {persistentBooking && (
        <BookingValidation
          open={true}
          onClose={() => {
            sessionStorage.removeItem("active_booking");
            setPersistentBooking(null);
          }}
          initialPhase={persistentBooking.phase}
          cruiseData={{
            ...persistentBooking.cruiseData,
            selectedCabin: persistentBooking.selectedCabin,
            realBookingRef: persistentBooking.realBookingRef,
          }}
          travelerDataInitial={persistentBooking.travelerInfo}
          initialShowConfirmation={persistentBooking.showConfirmation}
        />
      )}

      {/* ── Stripe Processing / Success — reuse existing BookingValidation ── */}
      {(stripePopup === "processing" || stripePopup === "success" || stripePopup === "topup_processing" || stripePopup === "topup_success") && stripeBooking && (
        <BookingValidation
          key={stripePopup}
          open={true}
          onClose={() => setStripePopup(null)}
          initialPhase={
            stripePopup === "processing" ? 7 :
            stripePopup === "success" ? 8 :
            stripePopup === "topup_processing" ? 7 :
            6 // topup_success -> Phase 6 (Wallet)
          }
          cruiseData={{
            bookingId:    stripeBooking.bookingRef,
            cruiseName:   stripeBooking.cruiseName,
            image:        stripeBooking.image,
            destination:  stripeBooking.destination,
            nights:       stripeBooking.nights,
            duration:     stripeBooking.duration,
            travelDates:  stripeBooking.travelDates,
            selectedCabin:stripeBooking.selectedCabin,
            cruise_id:    stripeBooking.cruise_id,
            sessionKey:   stripeBooking.session_key,
            originalTotal: stripeBooking.total,
          }}
          travelerDataInitial={{
            name:       stripeBooking.travelerName,
            age:        stripeBooking.travelerAge,
            passport:   stripeBooking.travelerPassport,
            contact:    stripeBooking.travelerContact,
            email:      stripeBooking.travelerEmail,
            passengers: stripeBooking.passengers,
            travelers:  stripeBooking.travelers,
          }}
          stripeStatus={stripePopup === "processing" || stripePopup === "topup_processing" ? "processing" : stripeResult}
        />
      )}

      {/* ── Stripe Cancelled / Failed — show PaymentFlow failed popup ── */}
      {(stripePopup === "cancelled" || stripePopup === "failed") && stripeBooking && (
        <BookingValidation
          open={true}
          onClose={() => setStripePopup(null)}
          initialPhase={5}
          initialFailed={true}
          cruiseData={{
            cruiseName:    stripeBooking.cruiseName,
            image:         stripeBooking.image,
            destination:   stripeBooking.destination,
            nights:        stripeBooking.nights,
            duration:      stripeBooking.duration,
            travelDates:   stripeBooking.travelDates,
            selectedCabin: stripeBooking.selectedCabin,
            // Keep the multi-traveler total/travelers when the user retries payment
            originalTotal: stripeBooking.total,
          }}
          travelerDataInitial={{
            name:      stripeBooking.travelerName,
            age:       stripeBooking.travelerAge,
            passport:  stripeBooking.travelerPassport,
            contact:   stripeBooking.travelerContact,
            email:     stripeBooking.travelerEmail,
            travelers: stripeBooking.travelers,
          }}
        />
      )}
      {warningActive && (
        <SessionWarningModal
          secondsLeft={warningSeconds}
          onExtend={extendSession}
        />
      )}
      <div className="font-poppins">
        <Routes>
          {/* Routes WITH Header & Footer */}
          <Route path="/" element={<MainLayout><Home /></MainLayout>} />
          <Route path="/about" element={<MainLayout><About /></MainLayout>} />
          <Route path="/become-partner" element={<MainLayout><BecomePartner /></MainLayout>} />
          <Route path="/partner-login" element={<MainLayout><BecomePartner /></MainLayout>} />

          {/* Auth — no Header/Footer */}
          <Route path="/admin-partner-login" element={<AdminPartnerLogin />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/dashboardTraveller" element={<ProtectedRoute allowedRoles={["traveler"]}><DashboardTraveller /></ProtectedRoute>} />
          <Route path="/signup" element={<CreateAccount />} />
          <Route path="/create-account-verification" element={<CreateAccountVerification />} />

          {/* Dashboard */}
          <Route path="/dashboard" element={<ProtectedRoute allowedRoles={["admin"]}><Listings /></ProtectedRoute>} />
          <Route path="/listing" element={<ProtectedRoute allowedRoles={["admin"]}><Listings /></ProtectedRoute>} />
          <Route path="/smarttrip" element={<ProtectedRoute allowedRoles={["admin"]}><SmartTripPlanner /></ProtectedRoute>} />
          <Route path="/dashboard/budgets" element={<ProtectedRoute allowedRoles={["admin"]}><BudgetList /></ProtectedRoute>} />
          <Route path="/dashboard/cruises" element={<ProtectedRoute allowedRoles={["admin"]}><CruiseList /></ProtectedRoute>} />
          <Route path="/dashboard/cruise-mapping" element={<ProtectedRoute allowedRoles={["admin"]}><CruiseMapping /></ProtectedRoute>} />
          <Route path="/dashboard/destinations" element={<ProtectedRoute allowedRoles={["admin"]}><DestinationList /></ProtectedRoute>} />
          <Route path="/dashboard/durations" element={<ProtectedRoute allowedRoles={["admin"]}><DurationList /></ProtectedRoute>} />
          <Route path="/dashboard/travel-styles" element={<ProtectedRoute allowedRoles={["admin"]}><TravelList /></ProtectedRoute>} />

          {/* Sprint 5 — Booking Dashboard */}
          <Route path="/bookings" element={<ProtectedRoute allowedRoles={["admin"]}><BookingList /></ProtectedRoute>} />
          <Route path="/revenue-commission" element={<ProtectedRoute allowedRoles={["admin"]}><Revenue /></ProtectedRoute>} />
          <Route path="/partner-management" element={<ProtectedRoute allowedRoles={["admin"]}><PartnerManagement /></ProtectedRoute>} />
          <Route path="/agency-management" element={<ProtectedRoute allowedRoles={["admin"]}><AgencyManagement /></ProtectedRoute>} />
          <Route path="/help" element={<ProtectedRoute allowedRoles={["admin"]}><AdminHelpSupport /></ProtectedRoute>} />
          <Route path="/dashboard/ratings" element={<ProtectedRoute allowedRoles={["admin"]}><AdminRatingsPage /></ProtectedRoute>} />
          <Route path="/traveler-activity" element={<ProtectedRoute allowedRoles={["admin"]}><HelpSupport /></ProtectedRoute>} />
          {/* Cabins are managed inside the cruise listing form now (Listings → Add / Edit Cruise) */}
          <Route path="/dashboard/cabins" element={<Navigate to="/listing" replace />} />

          {/* Partner Portal */}
          <Route path="/partner/dashboard" element={<ProtectedRoute allowedRoles={["partner"]}><PartnerListings /></ProtectedRoute>} />
          <Route path="/partner/listing" element={<ProtectedRoute allowedRoles={["partner"]}><PartnerListings /></ProtectedRoute>} />
          <Route path="/partner/smarttrip" element={<ProtectedRoute allowedRoles={["partner"]}><SmartTripPlanner /></ProtectedRoute>} />
          <Route path="/partner/cruise-details" element={<ProtectedRoute allowedRoles={["partner"]}><PartnerCruiseDetails /></ProtectedRoute>} />
          <Route path="/partner/CruiseDetails" element={<Navigate to="/partner/cruise-details" replace />} />
          <Route path="/partner/bookings" element={<ProtectedRoute allowedRoles={["partner"]}><PartnerBookings /></ProtectedRoute>} />
          <Route path="/partner/revenue-commission" element={<ProtectedRoute allowedRoles={["partner"]}><PartnerRevenue /></ProtectedRoute>} />
          <Route path="/partner/ratings" element={<ProtectedRoute allowedRoles={["partner"]}><PartnerRatingsPage /></ProtectedRoute>} />
          {/* Support tickets are admin-only — old partner links land on Ratings & Reviews */}
          <Route path="/partner/help" element={<Navigate to="/partner/ratings" replace />} />
          {/* Traveler booking (no AI) */}
          <Route path="/explore" element={<MainLayout><StartExplore /></MainLayout>} />
          {/* Cruise push notifications sent before they linked to /explore?cruise= */}
          <Route path="/cruises/:id" element={<CruiseLinkRedirect />} />

          {/* 404 */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
      {/* Global maintenance/announcement gate (all pages; admins exempt) */}
      <MaintenanceGate />
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppInner />
    </BrowserRouter>
  );
}

export default App;
