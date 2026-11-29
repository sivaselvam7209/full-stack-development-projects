import { useState, useEffect } from "react";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";
import PaymentList from "./PaymentDashboard";
import BookingInsight from "./BookingInsight";
import PartnerListingsTable from "./PartnerListingsTable";
import BookingManagementTable from "./PartnerBookingManagement";
import RefundCancellationManagement from "./RefundCancellationManagement";
import RefundView from "./RefundView";
import NotEligibleNotice from "./NotEligibleNotice";
import RefundReviewModal from "./RefundReviewModal";
import ProcessRefund from "./ProcessRefund";
import RefundStatus from "./RefundStatus";
import RefundSuccess from "./RefundSuccess";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

export default function BookingList() {
  const navigate = useNavigate();
  const location = useLocation();

  // Partners must not reach this admin-only page — redirect immediately so no
  // admin-only API calls fire (they would 403 for a partner session).
  useEffect(() => {
    if (sessionStorage.getItem("icruise_role") === "partner") {
      navigate("/partner/bookings", { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [showSmartTrip, setShowSmartTrip] = useState(false);
  const [openSidebar, setOpenSidebar] = useState(false);
  // Bumped when a live booking/refund notification arrives → tables reload
  const [bookingListVersion, setBookingListVersion] = useState(0);

  // Refund / booking detail chain — triggered from the row Actions button
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [refundRecord, setRefundRecord] = useState(null);
  const [refundLoading, setRefundLoading] = useState(false);
  const [refundError, setRefundError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [refundViewOpen, setRefundViewOpen] = useState(false);
  const [notEligibleNoticeOpen, setNotEligibleNoticeOpen] = useState(false);
  const [refundReviewOpen, setRefundReviewOpen] = useState(false);
  const [processRefundOpen, setProcessRefundOpen] = useState(false);
  const [refundStatusOpen, setRefundStatusOpen] = useState(false);
  const [refundSuccessOpen, setRefundSuccessOpen] = useState(false);
  const [refundListVersion, setRefundListVersion] = useState(0);

  // Notification click-through — highlights the row the notification was about.
  // Captured once into a stable object: re-reading section from searchParams on
  // every render breaks once the URL is cleared below (it'd silently fall back
  // to "bookings", scrolling/glowing the wrong table for a refund notification).
  const [searchParams, setSearchParams] = useSearchParams();
  const [highlightTarget, setHighlightTarget] = useState(null); // { ref, section }

  useEffect(() => {
    const ref = searchParams.get("highlight") || searchParams.get("id") || searchParams.get("bookingId");
    if (!ref) return;
    const section = searchParams.get("section") || "bookings";
    setHighlightTarget({ ref, section });
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    if (location.state?.scrollTo) {
      setTimeout(() => {
        const el = document.getElementById(location.state.scrollTo);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 300);
    }
  }, [location.state]);

  // Each table scrolls to its own highlighted row (it owns its loading state);
  // this timer just clears the glow after 5s.
  useEffect(() => {
    if (!highlightTarget) return;
    const t = setTimeout(() => setHighlightTarget(null), 5000);
    return () => clearTimeout(t);
  }, [highlightTarget]);

  const openRefundFlow = async (item) => {
    const booking = {
      id: item.booking_reference,
      name: item.traveler_name,
      cruise: item.cruise_name,
      status: statusLabel(item.booking_status),
      email: item.traveler_email,
      amount: item.total_amount,
      departure_date: item.departure_date,
      return_date: item.return_date,
    };
    setSelectedBooking(booking);
    setRefundRecord(null);
    setRefundError("");
    setRefundLoading(true);
    let record = null;
    try {
      const res = await fetch(`${BASE}/booking-refunds/${booking.id}`, { credentials: "include" });
      if (res.ok) record = await res.json();
    } catch {
      /* no existing refund — treated as a fresh request */
    } finally {
      setRefundLoading(false);
    }
    setRefundRecord(record);
    // Already-finalized refunds (Completed/Rejected) go straight to the
    // read-only Refund Request Details view — there's no decision left to
    // surface a heads-up popup for. Only an still-open, no-refund-eligible
    // request gets the extra heads-up popup; every other open case opens the
    // usual Refund Request Details screen exactly as before.
    const isFinalized = record && ["Completed", "Rejected"].includes(record.refund_status);
    if (record && !isFinalized && Number(record.refund_amount) === 0) {
      setNotEligibleNoticeOpen(true);
    } else {
      setRefundViewOpen(true);
    }
  };

  const handleApproveRefund = async (reason, eligibility) => {
    if (refundRecord) {
      // Already have a real refund (policy amount/eligibility already computed
      // at cancellation time) — review it before jumping into Process Refund.
      setRefundViewOpen(false);
      setRefundReviewOpen(true);
      return;
    }
    setRefundError("");
    setRefundLoading(true);
    try {
      const res = await fetch(`${BASE}/booking-refunds`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_reference: selectedBooking.id, reason, eligibility }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to create refund request");
      }
      setRefundRecord(await res.json());
      setRefundViewOpen(false);
      setProcessRefundOpen(true);
      setRefundListVersion((v) => v + 1);
    } catch (e) {
      setRefundError(e.message);
    } finally {
      setRefundLoading(false);
    }
  };

  const handleRejectRefund = async () => {
    if (!refundRecord) {
      // Nothing was ever created — "Reject" here just means decline to open one.
      setRefundViewOpen(false);
      return;
    }
    setRefundError("");
    setRefundLoading(true);
    try {
      const res = await fetch(`${BASE}/booking-refunds/${selectedBooking.id}/reject`, {
        method: "PUT",
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to reject refund request");
      }
      setRefundViewOpen(false);
      setRefundReviewOpen(false);
      setRefundListVersion((v) => v + 1);
    } catch (e) {
      setRefundError(e.message);
    } finally {
      setRefundLoading(false);
    }
  };

  const handleProcessRefund = async (method, manualAmount) => {
    setRefundError("");
    setProcessing(true);
    try {
      const originalAmount = refundRecord?.original_amount || 0;
      let cancellationFee;
      if (manualAmount != null) {
        // Admin explicitly overrode the amount via Manual Refund.
        cancellationFee = Math.max(originalAmount - Number(manualAmount), 0);
      } else {
        // Preserve the cancellation fee already computed by the refund-policy tier
        // at cancellation time — sending a hardcoded 0 here would silently pay out
        // a full refund regardless of eligibility, overwriting a correctly
        // partial/zero refund.
        cancellationFee = refundRecord
          ? Math.max(originalAmount - (refundRecord.refund_amount ?? originalAmount), 0)
          : 0;
      }
      const res = await fetch(`${BASE}/booking-refunds/${selectedBooking.id}`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refund_method: method, cancellation_fee: cancellationFee }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to process refund");
      }
      setRefundRecord(await res.json());
      setProcessRefundOpen(false);
      setRefundStatusOpen(true);
      setRefundListVersion((v) => v + 1);
    } catch (e) {
      setRefundError(e.message);
    } finally {
      setProcessing(false);
    }
  };

  // A booking/refund event arrived over the live notification websocket — keep
  // both tables in sync without the admin having to manually reload the page.
  const handleLiveNotification = () => {
    setBookingListVersion((v) => v + 1);
    setRefundListVersion((v) => v + 1);
  };

  const statusLabel = (s) => {
    if (!s) return "—";
    const labels = {
      confirmed:       "Confirmed",
      pending:         "Pending",
      pending_payment: "Pending",
      cancelled:       "Cancelled",
    };
    return labels[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
  };

  return (
    <div className="flex min-h-screen bg-gray-100">


      <div className="hidden lg:block w-64 bg-white">
        <Sidebar setShowSmartTrip={setShowSmartTrip} />
      </div>


      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpenSidebar(false)}
          />
          <div className="relative z-50 w-64 bg-white">
            <Sidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">


        <Topbar
          setOpenSidebar={setOpenSidebar}
          setShowSmartTrip={setShowSmartTrip}
          onLiveNotification={handleLiveNotification}
        />


        <div className="p-6">

          {showSmartTrip ? (
            <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
          ) : (
            <>

              {/* Same table as the partner side: View opens the booking details */}
              <div id="bookings" className="mb-6">
                <BookingManagementTable
                  rowIdPrefix="booking-row-"
                  scrollToHighlight
                  refreshSignal={bookingListVersion}
                  highlightRef={highlightTarget && highlightTarget.section !== "refunds" ? highlightTarget.ref : null}
                />
              </div>
<div id="payment"><PaymentList /></div>
<div id="insights"><BookingInsight /></div>
<div id="partner-listings" className="mt-6 scroll-mt-24"><PartnerListingsTable /></div>
<div id="refunds">
  <RefundCancellationManagement
    onView={openRefundFlow}
    refreshSignal={refundListVersion}
    highlightRef={highlightTarget?.section === "refunds" ? highlightTarget.ref : null}
  />
</div>
            </>
          )}
        </div>
      </div>

      {/* Booking detail / refund chain */}
      <NotEligibleNotice
        isOpen={notEligibleNoticeOpen}
        onClose={() => setNotEligibleNoticeOpen(false)}
        onContinue={() => {
          setNotEligibleNoticeOpen(false);
          setRefundViewOpen(true);
        }}
        data={selectedBooking}
        refund={refundRecord}
      />
      <RefundView
        isOpen={refundViewOpen}
        onClose={() => setRefundViewOpen(false)}
        data={selectedBooking}
        refund={refundRecord}
        loading={refundLoading}
        error={refundError}
        onReject={handleRejectRefund}
        onApprove={handleApproveRefund}
      />
      <RefundReviewModal
        isOpen={refundReviewOpen}
        onClose={() => setRefundReviewOpen(false)}
        data={selectedBooking}
        refund={refundRecord}
        processing={refundLoading}
        onReject={handleRejectRefund}
        onContinue={() => {
          setRefundReviewOpen(false);
          setProcessRefundOpen(true);
        }}
      />
      <ProcessRefund
        isOpen={processRefundOpen}
        onClose={() => setProcessRefundOpen(false)}
        data={selectedBooking}
        refund={refundRecord}
        error={refundError}
        processing={processing}
        onBack={() => {
          setProcessRefundOpen(false);
          setRefundViewOpen(true);
        }}
        onProcess={handleProcessRefund}
      />
      <RefundStatus
        isOpen={refundStatusOpen}
        onClose={() => setRefundStatusOpen(false)}
        openSuccessModal={() => setRefundSuccessOpen(true)}
      />
      <RefundSuccess
        isOpen={refundSuccessOpen}
        onClose={() => {
          setRefundSuccessOpen(false);
          setSelectedBooking(null);
          setRefundRecord(null);
        }}
        refund={refundRecord}
      />
    </div>
  );
}
