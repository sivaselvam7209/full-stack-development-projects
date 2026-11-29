import { useState, useEffect } from "react";
import { useSearchParams, useLocation } from "react-router-dom";
import Sidebar from "@/components/partner/Sidebar";
import Topbar from "@/components/Topbar";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";
import BookingInsight from "../bookings/BookingInsight";
import PartnerBookingManagement from "../bookings/PartnerBookingManagement";
import EarningsPayouts from "./EarningsPayouts";

export default function PartnerBookings() {
  const [showSmartTrip, setShowSmartTrip] = useState(false);
  const [openSidebar, setOpenSidebar] = useState(false);
  const [highlightRef, setHighlightRef] = useState(null);
  // Bumped when a live booking/payout notification arrives → tables reload
  const [liveVersion, setLiveVersion] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  useEffect(() => {
    const ref = searchParams.get("highlight");
    if (!ref) return;
    setHighlightRef(ref);
    setSearchParams({}, { replace: true });
    const t = setTimeout(() => setHighlightRef(null), 5000);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Scroll to a table when arriving from the Topbar table search
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 450);
    return () => clearTimeout(t);
  }, [location.state]);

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
          onLiveNotification={() => setLiveVersion((v) => v + 1)}
        />

        <div className="p-6">
          {showSmartTrip ? (
            <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
          ) : (
            <div className="space-y-6">
              <div id="sec-booking-management" className="scroll-mt-24">
                <PartnerBookingManagement highlightRef={highlightRef} refreshSignal={liveVersion} />
              </div>
              <div id="sec-booking-insights" className="scroll-mt-24">
                <BookingInsight highlightRef={highlightRef} />
              </div>
              <div id="sec-earnings-payouts" className="scroll-mt-24">
                <EarningsPayouts refreshSignal={liveVersion} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
