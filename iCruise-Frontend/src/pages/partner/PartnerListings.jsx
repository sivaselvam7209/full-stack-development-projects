import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { HiMiniFunnel } from "react-icons/hi2";
import { Trash2, Plus, X, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import PartnerSidebar from "@/components/partner/Sidebar";
import Topbar from "@/components/Topbar";
import ListingSearch from "@/components/ListingSearch";
import HighlightText from "@/components/HighlightText";
import { matchesListing } from "@/utils/listingSearch";
import { formatRange } from "@/utils/sailingDates";
import CruiseModal from "../dashboard/AddEditList";
import CruiseRequestDetails from "@/components/CruiseRequestDetails";
import { FaRegEdit } from "react-icons/fa";
import DeleteModal from "../dashboard/DeleteList";
import PriceOverrideModal from "../dashboard/PriceOverrideModal";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";
import MobileCruiseCard from "@/components/mobile_screens/MobileCruiseCard";
import SailingDatesCell from "@/components/SailingDatesCell";
import PendingEditChip from "@/components/PendingEditChip";
import MobilePricingCard from "@/components/mobile_screens/MobilePricingCard";
import MobileCruiseRequestCard from "@/components/mobile_screens/MobileCruiseRequestCard";
import ThumbsUpImg from "@/assets/LoginThumbs.png";
import PoppersImg from "../../assets/congrats-login.png";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// ── Login-success card ──────────────────────────────────────────────────────
const CelebrationThumbsUp = () => (
  <div className="relative flex items-center justify-center w-44 h-44 mx-auto overflow-visible">
    <img src={PoppersImg} alt="" aria-hidden="true"
      className="absolute z-10 w-[160%] h-[160%] object-contain pointer-events-none"
      style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
    />
    <motion.img src={ThumbsUpImg} alt="Thumbs up"
      className="relative z-20 w-20 h-20 object-contain"
      initial={{ scale: 0, rotate: -20 }}
      animate={{ scale: 1, rotate: 0, y: [0, -6, 0] }}
      transition={{
        scale:  { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
        rotate: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
        y:      { duration: 1.4, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut", delay: 0.8 },
      }}
    />
  </div>
);

// ── 5-second auto-close success popup ─────────────────────────────────────
function RequestSubmittedPopup({ open, onClose }) {
  const [remaining, setRemaining] = useState(5);
  const timerRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    setRemaining(5);
    timerRef.current = setInterval(() => {
      setRemaining(r => { if (r <= 1) { clearInterval(timerRef.current); onClose(); return 0; } return r - 1; });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30 backdrop-blur-sm">
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 280, damping: 22 }}
        className="bg-white rounded-2xl shadow-2xl px-10 py-8 flex flex-col items-center gap-4 max-w-sm w-full mx-4"
      >
        <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
          <CheckCircle2 size={36} className="text-green-500" />
        </div>
        <h2 className="text-xl font-bold text-gray-800 text-center">Request Submitted Successfully!</h2>
        <p className="text-sm text-gray-500 text-center">
          Your cruise request has been sent to the admin for review. You'll be notified once it's approved.
        </p>
        <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
          <motion.div className="h-1.5 bg-green-500 rounded-full"
            initial={{ width: "100%" }} animate={{ width: "0%" }}
            transition={{ duration: 5, ease: "linear" }} />
        </div>
        <p className="text-xs text-gray-400">Closing in {remaining}s</p>
        <button onClick={onClose} className="text-sm text-blue-600 hover:underline cursor-pointer">Close now</button>
      </motion.div>
    </div>
  );
}

// ── Partner read-only request view popup ──────────────────────────────────
function PartnerRequestViewPopup({ request, onClose }) {
  const [blink, setBlink] = useState(true);

  useEffect(() => {
    if (!request) return;
    setBlink(true);
    const t = setTimeout(() => setBlink(false), 3500);
    return () => clearTimeout(t);
  }, [request]);

  if (!request) return null;

  const data = request.cruise_data || {};
  const resolveImg = (u) => {
    if (!u || u.startsWith("http") || u.startsWith("blob:")) return u;
    try { return `${new URL(BASE).origin}${u.startsWith("/") ? u : `/${u}`}`; }
    catch { return u; }
  };

  const typeLabel = { add: "Add Cruise", edit: "Edit Cruise", delete: "Delete Cruise" }[request.request_type] || request.request_type;
  const statusStyle = {
    pending:  "bg-yellow-100 text-yellow-700",
    accepted: "bg-green-100 text-green-600",
    rejected: "bg-red-100 text-red-500",
  }[request.status] || "bg-gray-100 text-gray-500";

  const typeStyle = {
    add:    "bg-blue-100 text-blue-700",
    edit:   "bg-purple-100 text-purple-700",
    delete: "bg-red-100 text-red-600",
  }[request.request_type] || "bg-gray-100 text-gray-600";
  const isEditReq  = request.request_type === "edit";
  const oldData    = request.current_cruise_data || {};
  const hasOldData = Object.keys(oldData).length > 0;

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[60] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-[700px] max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-8 shadow-xl relative my-auto">
        <button onClick={onClose} className="absolute right-6 top-6 text-gray-400 hover:text-gray-700 cursor-pointer">
          <X size={20} />
        </button>

        <div className="flex items-center gap-3 mb-1">
          <span className={`px-3 py-1 rounded-full text-xs font-bold ${typeStyle}`}>{typeLabel}</span>
          <span className={`px-3 py-1 rounded-full text-xs font-bold ${statusStyle}`}>
            {request.status.charAt(0).toUpperCase() + request.status.slice(1)}
          </span>
        </div>
        <h2 className="text-xl font-semibold mb-1">My Cruise Request</h2>
        <p className="text-xs text-gray-400 mb-5">
          Submitted {request.created_at ? new Date(request.created_at).toLocaleDateString() : ""}
          {request.reviewed_at ? ` · Reviewed ${new Date(request.reviewed_at).toLocaleDateString()}` : ""}
        </p>

        {/* Blink CSS */}
        <style>{`
          @keyframes req-field-pulse {
            0%,100% { background-color: #eff6ff; box-shadow: 0 0 0 2px #bfdbfe; }
            50%      { background-color: #dbeafe; box-shadow: 0 0 0 2px #93c5fd; }
          }
          .req-field-blink { animation: req-field-pulse 0.8s ease-in-out 4; }
          @keyframes changed-field-pulse {
            0%,100% { background-color:#fffbeb; box-shadow:0 0 0 2px #fde68a; }
            50%      { background-color:#fef3c7; box-shadow:0 0 0 2px #fbbf24; }
          }
          .changed-field-blink { animation: changed-field-pulse 0.8s ease-in-out 4; }
        `}</style>

        {request.request_type === "delete" ? (
          <div className={`rounded-xl p-6 text-center border ${blink ? "req-field-blink" : "bg-red-50 border-red-200"}`}>
            <p className="text-red-600 font-semibold text-lg mb-1">Delete Request</p>
            <p className="text-gray-500 text-sm mb-2">You requested to permanently delete:</p>
            <p className="font-bold text-gray-800 text-xl">{data.cruiseName || request.cruise_name || "—"}</p>
          </div>
        ) : (
          <CruiseRequestDetails
            data={data}
            oldData={isEditReq && hasOldData ? oldData : null}
            blink={blink}
            resolveImg={resolveImg}
          />
        )}

        {/* Rejection reason */}
        {request.status === "rejected" && request.reject_reason && (
          <div className="mt-5 bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-xs text-red-400 font-semibold mb-1">Admin Rejection Reason</p>
            <p className="text-sm text-red-600">{request.reject_reason}</p>
          </div>
        )}

        {request.status === "accepted" && (
          <div className="mt-5 bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3">
            <CheckCircle2 size={20} className="text-green-500 shrink-0" />
            <p className="text-sm text-green-700 font-medium">Your request was accepted and applied successfully.</p>
          </div>
        )}

        <div className="flex justify-end mt-6">
          <button onClick={onClose}
            className="border px-6 py-2 rounded-lg text-sm cursor-pointer hover:bg-gray-50">Close</button>
        </div>
      </div>
    </div>
  );
}

// ── My Requests table ──────────────────────────────────────────────────────
function MyRequestsTable({ requests, onView, blinkingReqId }) {
  if (requests.length === 0) return (
    <p className="text-sm text-gray-400 py-6 text-center">No requests submitted yet.</p>
  );
  const typeStyle  = { add: "bg-blue-100 text-blue-700", edit: "bg-purple-100 text-purple-700", delete: "bg-red-100 text-red-600" };
  const statusStyle = { pending: "bg-yellow-100 text-yellow-700", accepted: "bg-green-100 text-green-600", rejected: "bg-red-100 text-red-500" };
  return (
    <>
      <style>{`@keyframes row-glow {
        0%, 100% { background: transparent; box-shadow: 0 0 0 rgba(14,116,201,0); }
        50% {
          background: linear-gradient(90deg, #E0F2FE 0%, #BAE6FD 50%, #E0F2FE 100%);
          box-shadow: 0 0 0 1px rgba(14,116,201,0.45), 0 8px 18px -4px rgba(14,116,201,0.5),
                      0 2px 6px rgba(14,116,201,0.35), inset 0 0 20px rgba(56,189,248,0.55);
        }
      }`}</style>
      <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
        <table className="w-full text-sm min-w-[680px]">
          <thead className="bg-gray-50">
            <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
              <th className="px-4 py-3">Cruise</th>
              <th className="px-4 py-3">Sailing</th>
              <th className="px-4 py-3">Request Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {requests.map(req => (
              <tr key={req.id}
                id={`req-row-${req.id}`}
                className={`border-t border-gray-100 ${blinkingReqId != req.id ? "hover:bg-gray-50" : ""}`}
                style={blinkingReqId == req.id ? { animation: "row-glow 1s ease-in-out 5" } : undefined}>
                <td className="px-4 py-3 font-medium text-gray-700 max-w-[140px] truncate">
                  {req.cruise_name || "—"}
                </td>
                <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">
                  {(() => {
                    // The request's dates; an edit without new dates keeps the cruise's
                    const d = req.cruise_data || {};
                    const c = req.current_cruise_data || {};
                    const range = formatRange(d.sailing_start_date || c.sailing_start_date, d.sailing_end_date || c.sailing_end_date);
                    // …and how many next sailings follow it
                    const nextCount = (Array.isArray(d.next_sailings) ? d.next_sailings : c.next_sailings || []).length;
                    const shown = range && nextCount ? `${range} +${nextCount} next` : range;
                    return shown || <span className="text-gray-300">—</span>;
                  })()}
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${typeStyle[req.request_type] || "bg-gray-100 text-gray-600"}`}>
                    {{ add: "Add Cruise", edit: "Edit Cruise", delete: "Delete Cruise" }[req.request_type] || req.request_type}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusStyle[req.status] || "bg-gray-100 text-gray-500"}`}>
                    {req.status.charAt(0).toUpperCase() + req.status.slice(1)}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-400 text-xs">
                  {req.created_at ? new Date(req.created_at).toLocaleDateString() : "—"}
                </td>
                <td className="px-4 py-3">
                  <button onClick={() => onView(req)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 cursor-pointer transition-colors">
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards — shown only below md */}
      <div className="block md:hidden">
        {requests.map(req => (
          <MobileCruiseRequestCard
            key={req.id}
            req={req}
            onView={onView}
            highlighted={blinkingReqId == req.id}
          />
        ))}
      </div>
    </>
  );
}

// A cruise with an edit request waiting for the admin opens in the edit form
// as that request asked for it (e.g. without the next sailings it removes) —
// sending the form again updates that request
function withPendingEdit(cruise) {
  const asked = cruise?.pending_edit?.cruise_data;
  if (!asked) return cruise;
  const pick = (key) => (asked[key] !== undefined && asked[key] !== null ? { [key]: asked[key] } : {});
  const removed = new Set(String(asked.remove_image_urls || "").split(",").map((url) => url.trim()).filter(Boolean));
  return {
    ...cruise,
    ...pick("cruiseName"), ...pick("Destination"), ...pick("Duration"), ...pick("Status"), ...pick("Description"),
    ...pick("starting_point"), ...pick("itinerary"), ...pick("cabins"),
    ...pick("sailing_start_date"), ...pick("sailing_end_date"), ...pick("next_sailings"),
    ...(asked.base_price != null && asked.base_price !== "" ? { base_price: asked.base_price } : {}),
    // child fares: null in the request means "none"
    ...("child_free_max_age" in asked ? {
      child_free_max_age: asked.child_free_max_age,
      child_offer_max_age: asked.child_offer_max_age ?? asked.child_half_max_age ?? null,
      child_offer_type: asked.child_offer_type ?? (asked.child_half_max_age != null ? "percent" : null),
      child_offer_value: asked.child_offer_value ?? (asked.child_half_max_age != null ? 50 : null),
    } : {}),
    images: [
      ...(cruise.images || []).filter((url) => !removed.has(url)),
      ...(Array.isArray(asked.image_urls) ? asked.image_urls : []),
    ],
  };
}

// ── Main component ─────────────────────────────────────────────────────────
export default function PartnerListings() {
  const location = useLocation();
  const navigate  = useNavigate();

  const [listings,     setListings]     = useState([]);
  const [openModal,    setOpenModal]    = useState(false);
  const [openDelete,   setOpenDelete]   = useState(false);
  const [selectedId,   setSelectedId]   = useState(null);
  const [editData,     setEditData]     = useState(null);
  const [openSidebar,  setOpenSidebar]  = useState(false);
  const [showLoginSuccess, setShowLoginSuccess] = useState(() => location.state?.showSuccess === true);
  const [showSmartTrip,    setShowSmartTrip]    = useState(false);
  const [showRequestSuccess, setShowRequestSuccess] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [openPriceModal,      setOpenPriceModal]      = useState(false);
  const [selectedPricingItem, setSelectedPricingItem] = useState(null);
  const [pricingRows,         setPricingRows]         = useState([]);
  const [blinkingId,          setBlinkingId]          = useState(null);

  // My requests state
  const [myRequests,      setMyRequests]      = useState([]);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [blinkingReqId,   setBlinkingReqId]   = useState(null);
  const requestsRef = useRef(null);

  // Admin-controlled access. When read-only, add/edit/delete are disabled and the
  // partner can only view the dashboard and tables.
  const [readOnly, setReadOnly] = useState(false);

  // Scroll to a table when arriving from the Topbar table search
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 450);
    return () => clearTimeout(t);
  }, [location.state]);

  const fetchCruises = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/partner/cruises`, { credentials: "include" });
      if (res.status === 401) { window.location.href = "/admin-partner-login"; return; }
      const data = await res.json();
      if (!res.ok) return;
      setListings(Array.isArray(data) ? data : []);
    } catch { /* ignore */ }
  }, []);

  const fetchMyRequests = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/partner/cruise-requests`, { credentials: "include" });
      if (!res.ok) return;
      setMyRequests(await res.json());
    } catch { /* ignore */ }
  }, []);

  const handleEdit = async (id) => {
    try {
      const res = await fetch(`${BASE}/partner/cruises/${id}`, { credentials: "include" });
      const data = await res.json();
      if (!res.ok) return;
      setEditData(withPendingEdit(data));
      setOpenModal(true);
    } catch { /* ignore */ }
  };

  const handleDeleteRequest = async (id) => {
    try {
      const res = await fetch(`${BASE}/partner/cruise-requests/delete/${id}`, {
        method: "POST", credentials: "include",
      });
      if (res.ok) {
        setOpenDelete(false);
        setShowRequestSuccess(true);
        fetchMyRequests();
      }
    } catch { /* ignore */ }
  };

  const loadPricingRows = async () => {
    try {
      const res = await fetch(`${BASE}/partner/price-overrides`, { credentials: "include" });
      if (!res.ok) return;
      setPricingRows(await res.json());
    } catch { /* ignore */ }
  };

  // Shared by the desktop table row and the mobile card so status math can't
  // drift between the two views.
  const getPricingRowInfo = (row) => {
    const today    = new Date(); today.setHours(0, 0, 0, 0);
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const hasOverride = row.has_override && row.override_type && row.override_amount != null;
    const isExpired  = hasOverride && row.end_date   && String(row.end_date).slice(0, 10)   < todayStr;
    // A future-dated override isn't in effect yet — there's nothing to count
    // down from until it actually starts, so show "Upcoming" instead of a
    // day countdown (and instead of "None", which would hide it entirely).
    const isUpcoming = hasOverride && row.start_date && String(row.start_date).slice(0, 10) > todayStr;
    const isLive     = hasOverride && !isExpired; // active or upcoming — still worth showing

    let daysRemaining = "None";
    if (isUpcoming) {
      daysRemaining = "Upcoming";
    } else if (isLive && row.end_date) {
      const end  = new Date(row.end_date); end.setHours(0, 0, 0, 0);
      const diff = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
      daysRemaining = diff > 0 ? `${diff} Days` : "Expires Today";
    }

    const sign = row.override_type === "increase" ? "+" : "-";
    const overrideDisplay = isLive ? `$${Number(row.override_amount).toLocaleString()}${sign}` : "None";
    const overrideColor   = !isLive ? "text-gray-400" : row.override_type === "increase" ? "text-green-600" : "text-red-500";

    const afterAmount = isLive
      ? Math.max(0, Number(row.base_price || 0) + (row.override_type === "increase" ? Number(row.override_amount) : -Number(row.override_amount)))
      : null;
    const afterOverrideDisplay = afterAmount != null ? `$${afterAmount.toLocaleString()}` : "None";

    const daysRemainingClass = isUpcoming ? "text-blue-500" : daysRemaining === "Expires Today" ? "text-orange-400" : "text-gray-600";

    return { isLive, isUpcoming, daysRemaining, daysRemainingClass, overrideDisplay, overrideColor, afterOverrideDisplay };
  };

  const loadAccessStatus = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/partner/access-status`, { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      setReadOnly(!!data.read_only);
    } catch { /* ignore */ }
  }, []);

  // Real-time refresh: when a notification arrives (WebSocket ping via Topbar)
  const handleLiveNotification = useCallback(() => {
    fetchMyRequests();
    fetchCruises();  // in case a cruise was accepted/added
  }, [fetchMyRequests, fetchCruises]);

  useEffect(() => {
    fetchCruises();
    loadPricingRows();
    fetchMyRequests();
    loadAccessStatus();
  }, [fetchCruises, fetchMyRequests, loadAccessStatus]);

  // Blink the request row when navigating from a notification click
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const highlight = params.get("highlight");
    const addedCruise = Number(params.get("cruise"));
    if (addedCruise) {
      // A cruise the admin put in this partner's listings: reload and blink its row
      navigate(location.pathname, { replace: true });
      fetch(`${BASE}/partner/cruises`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => { if (Array.isArray(data)) setListings(data); })
        .catch(() => {});
      setBlinkingId(addedCruise);
      setTimeout(() => setBlinkingId(null), 5000);
      return;
    }
    if (!highlight) return;
    // Clear URL immediately so refresh never re-triggers this
    navigate(location.pathname, { replace: true });
    const id = Number(highlight);
    if (!isNaN(id)) {
      setBlinkingReqId(id);
      // Refresh both tables so the latest status is visible, then scroll to the row
      (async () => {
        try {
          const [reqRes, cruiseRes] = await Promise.all([
            fetch(`${BASE}/partner/cruise-requests`, { credentials: "include" }),
            fetch(`${BASE}/partner/cruises`,          { credentials: "include" }),
          ]);
          if (reqRes.ok)    setMyRequests(await reqRes.json());
          if (cruiseRes.ok) setListings(await cruiseRes.json());
        } catch {}
        // Small delay so React flushes the state update before we scroll
        setTimeout(() => {
          document.getElementById(`req-row-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 100);
      })();
      setTimeout(() => setBlinkingReqId(null), 5000);
    } else {
      setBlinkingId(highlight);
      setTimeout(() => setBlinkingId(null), 5000);
    }
  }, [location.search]);

  const filteredListings = listings.filter((item) => matchesListing(item, searchQuery));

  return (
    <div className="flex min-h-screen bg-gray-50">
      <div className="hidden lg:block">
        <PartnerSidebar setShowSmartTrip={setShowSmartTrip} />
      </div>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50">
            <PartnerSidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0">
        <Topbar
          setOpenSidebar={setOpenSidebar}
          setShowSmartTrip={setShowSmartTrip}
          onLiveNotification={handleLiveNotification}
        />

        {showSmartTrip ? (
          <div className="p-6">
            <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {showLoginSuccess && (location.pathname === "/partner/dashboard" || location.pathname === "/partner/listing") ? (
              <motion.div key="success-card"
                initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className="relative bg-white rounded-2xl shadow-sm p-8 text-center max-w-2xl mx-auto mt-10"
              >
                <button onClick={() => setShowLoginSuccess(false)}
                  className="absolute top-4 right-4 flex items-center justify-center w-8 h-8 rounded-full bg-red-100 hover:bg-red-200 transition-colors">
                  <X size={15} className="text-red-500" />
                </button>
                <h2 className="text-2xl font-extrabold text-gray-900 mb-1">Congratulations!</h2>
                <p className="text-sm text-gray-500 mb-6">You have Successfully Logged in.</p>
                <CelebrationThumbsUp />
                <p className="text-sm font-medium text-gray-700 mt-6">Welcome to your Partner Dashboard!</p>
              </motion.div>
            ) : (
              <motion.div key="listings-table"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}
                className="bg-white rounded-lg p-4 md:p-6 space-y-6"
              >
                {/* Header */}
                <div>
                  <h1 className="text-2xl font-semibold">My Cruise Listings</h1>
                  <p className="text-[#8B8B8B]">Manage and view all your cruise packages</p>
                </div>

                {/* Search + Filter bar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 bg-[#F8F8F8] p-4 rounded-lg">
                  <ListingSearch items={listings} value={searchQuery} onChange={setSearchQuery} />
                  <button className="flex text-[#4B4B4B] items-center gap-2 px-4 py-2 rounded-lg shrink-0 self-start sm:self-auto">
                    <HiMiniFunnel className="text-[#2563EB]" size={18} />Filters
                  </button>
                </div>

                {/* Listings table */}
                <div id="sec-all-listings" className="scroll-mt-24">
                  {readOnly && (
                    <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                      <span className="text-base">🔒</span>
                      <span>Your account is in <strong>read-only mode</strong>. You can view the dashboard and all tables, but adding, editing, and deleting cruises is disabled. Contact the admin to enable access.</span>
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4">
                    <h3 className="font-semibold text-lg">Add / Modify Cruise</h3>
                    <button
                      onClick={() => { if (readOnly) return; setEditData(null); setOpenModal(true); }}
                      disabled={readOnly}
                      title={readOnly ? "Read-only: contact admin to enable access" : "Add New Cruise"}
                      className={`flex items-center justify-center gap-2 text-white text-xs sm:text-sm px-4 py-2 rounded-lg ${readOnly ? "bg-gray-300 cursor-not-allowed" : "bg-[#2563EB] cursor-pointer"}`}>
                      <Plus size={16} />Add New Cruise
                    </button>
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm min-w-[650px]">
                      <thead className="text-xs font-semibold bg-gray-50">
                        <tr>
                          {["Cruise Name","Starting Point","Destination","Sailing","Base Price","Status","Actions"].map(h => (
                            <th key={h} className="text-left px-4 py-3">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredListings.length === 0 ? (
                          <tr><td colSpan={7} className="text-center py-10 text-gray-400 text-sm">No cruises found.</td></tr>
                        ) : filteredListings.map(item => (
                          <tr key={item.id}
                            className={`border-t border-gray-100 transition-colors text-xs md:text-sm ${blinkingId == item.id ? "animate-pulse bg-blue-50" : "hover:bg-gray-50"}`}>
                            <td className="px-4 py-3 font-medium">
                              <HighlightText text={item.cruiseName} query={searchQuery} />
                              {item.pending_edit && <div className="mt-1"><PendingEditChip pending={item.pending_edit} /></div>}
                            </td>
                            <td className="px-4 py-3 text-gray-600">{item.starting_point ? <HighlightText text={item.starting_point} query={searchQuery} /> : "—"}</td>
                            <td className="px-4 py-3 text-gray-600"><HighlightText text={item.Destination} query={searchQuery} /></td>
                            <td className="px-4 py-3 text-gray-600"><SailingDatesCell item={item} /></td>
                            <td className="px-4 py-3 text-gray-600">
                              {item.base_price ? `$${Number(item.base_price).toLocaleString()}` : "—"}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-3 py-1 rounded-md text-xs font-semibold ${
                                String(item.Status).toLowerCase() === "active"
                                  ? "bg-[#2563EB] text-white" : "bg-[#E8E8E8] text-[#3C3C3C]"
                              }`}>
                                {String(item.Status).toLowerCase() === "active" ? "Active" : "In active"}
                              </span>
                            </td>
                            <td className="px-4 py-3 flex gap-3">
                              <button
                                onClick={() => { if (!readOnly) handleEdit(item.id); }}
                                disabled={readOnly}
                                title={readOnly ? "Read-only: contact admin to enable access" : "Request Edit"}
                                className={`rounded p-1 focus:outline-none focus:ring-2 focus:ring-blue-500 ${readOnly ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}>
                                <FaRegEdit size={16} className="text-[#0F172A]" />
                              </button>
                              <button
                                onClick={() => { if (!readOnly) { setSelectedId(item.id); setOpenDelete(true); } }}
                                disabled={readOnly}
                                title={readOnly ? "Read-only: contact admin to enable access" : "Request Delete"}
                                className={`rounded p-1 focus:outline-none focus:ring-2 focus:ring-red-400 ${readOnly ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}>
                                <Trash2 size={16} className="text-red-500" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="block md:hidden">
                    {filteredListings.length === 0 ? (
                      <p className="text-center py-10 text-gray-400 text-sm">No cruises found.</p>
                    ) : (
                      filteredListings.map(item => (
                        <MobileCruiseCard
                          key={item.id}
                          item={item}
                          readOnly={readOnly}
                          onEdit={handleEdit}
                          highlight={searchQuery}
                          onDelete={(id) => { setSelectedId(id); setOpenDelete(true); }}
                        />
                      ))
                    )}
                  </div>
                </div>

                {/* Cruise Pricing Management */}
                <div id="sec-pricing" className="bg-white rounded-xl p-6 border border-gray-100 scroll-mt-24">
                  <h3 className="font-semibold text-lg mb-4">Cruise Pricing Management</h3>
                  <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
                    <table className="w-full text-sm min-w-[650px]">
                      <thead className="bg-gray-50">
                        <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
                          {["Cruise Name","Base Price","Override","Total Price","Days Remaining","Actions"].map(h => (
                            <th key={h} className="px-4 py-3">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {pricingRows.length === 0 ? (
                          <tr><td colSpan={6} className="py-8 text-center text-gray-400 text-sm">
                            No pricing data. Cruises need a base price set first.
                          </td></tr>
                        ) : pricingRows.map(row => {
                          const info = getPricingRowInfo(row);
                          return (
                          <tr key={row.cruise_id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3 font-medium">{row.cruise_name}</td>
                            <td className="px-4 py-3 text-gray-600">
                              {row.base_price ? `$${Number(row.base_price).toLocaleString()}` : "—"}
                            </td>
                            <td className="px-4 py-3 font-semibold">
                              {info.isLive
                                ? <span className={info.overrideColor}>{info.overrideDisplay}</span>
                                : <span className="text-gray-400">None</span>}
                            </td>
                            <td className="px-4 py-3 font-semibold">
                              {info.isLive
                                ? <span className={info.overrideColor}>{info.afterOverrideDisplay}</span>
                                : <span className="text-gray-400">None</span>}
                            </td>
                            <td className={`px-4 py-3 ${info.daysRemainingClass}`}>{info.daysRemaining}</td>
                            <td className="px-4 py-3 flex items-center gap-3">
                              <button
                                disabled={readOnly}
                                title={readOnly ? "Read-only: contact admin to enable access" : "Edit pricing"}
                                onClick={() => {
                                  if (readOnly) return;
                                  setSelectedPricingItem({ id: row.cruise_id, cruiseName: row.cruise_name,
                                    basePrice: row.base_price ? `$${Number(row.base_price).toLocaleString()}` : "—",
                                    overrideType: row.override_type, overrideAmount: row.override_amount,
                                    startDate: row.start_date, endDate: row.end_date });
                                  setOpenPriceModal(true);
                                }}
                                className={`text-[#0F172A] transition ${readOnly ? "opacity-40 cursor-not-allowed" : "hover:text-[#2563EB] cursor-pointer"}`}>
                                <FaRegEdit size={16} />
                              </button>
                              {row.has_override && (
                                <button
                                  disabled={readOnly}
                                  title={readOnly ? "Read-only: contact admin to enable access" : "Remove override"}
                                  onClick={async () => {
                                    if (readOnly) return;
                                    await fetch(`${BASE}/partner/price-overrides/${row.cruise_id}`, { method: "DELETE", credentials: "include" });
                                    loadPricingRows();
                                  }}
                                  className={`text-red-500 transition ${readOnly ? "opacity-40 cursor-not-allowed" : "hover:text-red-700"}`}>
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="block md:hidden">
                    {pricingRows.length === 0 ? (
                      <p className="text-center py-8 text-gray-400 text-sm">No pricing data. Cruises need a base price set first.</p>
                    ) : (
                      pricingRows.map(row => {
                        const info = getPricingRowInfo(row);
                        return (
                        <MobilePricingCard
                          key={row.cruise_id}
                          row={row}
                          overrideDisplay={info.overrideDisplay}
                          overrideColor={info.overrideColor}
                          afterOverrideDisplay={info.afterOverrideDisplay}
                          daysRemainingLabel={info.daysRemaining}
                          daysRemainingClass={info.daysRemainingClass}
                          isLive={info.isLive}
                          readOnly={readOnly}
                          onEdit={(r) => {
                            setSelectedPricingItem({ id: r.cruise_id, cruiseName: r.cruise_name,
                              basePrice: r.base_price ? `$${Number(r.base_price).toLocaleString()}` : "—",
                              overrideType: r.override_type, overrideAmount: r.override_amount,
                              startDate: r.start_date, endDate: r.end_date });
                            setOpenPriceModal(true);
                          }}
                          onDeleteOverride={async (cruiseId) => {
                            await fetch(`${BASE}/partner/price-overrides/${cruiseId}`, { method: "DELETE", credentials: "include" });
                            loadPricingRows();
                          }}
                        />
                        );
                      })
                    )}
                  </div>
                </div>

                {/* My Cruise Requests */}
                <div ref={requestsRef} id="sec-requests" className="bg-white rounded-xl p-6 border border-gray-100 scroll-mt-24">
                  <h3 className="font-semibold text-lg mb-1">My Cruise Requests</h3>
                  <p className="text-xs text-gray-400 mb-4">Track the status of your submitted cruise requests</p>
                  <MyRequestsTable
                    requests={myRequests}
                    onView={setSelectedRequest}
                    blinkingReqId={blinkingReqId}
                  />
                </div>

                {/* Modals */}
                <DeleteModal open={openDelete} setOpen={setOpenDelete}
                  onDelete={() => handleDeleteRequest(selectedId)} />

                <CruiseModal mode="partner" open={openModal} setOpen={setOpenModal} editData={editData}
                  onRequestSubmitted={() => { setShowRequestSuccess(true); fetchMyRequests(); fetchCruises(); }} />

                <PriceOverrideModal open={openPriceModal} setOpen={setOpenPriceModal}
                  item={selectedPricingItem} onSaved={loadPricingRows}
                  overrideEndpoint={item => `${BASE}/partner/price-overrides/${item.id}`} />
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {/* 5-second auto-close success popup */}
      <AnimatePresence>
        {showRequestSuccess && (
          <RequestSubmittedPopup open={showRequestSuccess} onClose={() => setShowRequestSuccess(false)} />
        )}
      </AnimatePresence>

      {/* Read-only request detail popup */}
      {selectedRequest && (
        <PartnerRequestViewPopup request={selectedRequest} onClose={() => setSelectedRequest(null)} />
      )}
    </div>
  );
}
