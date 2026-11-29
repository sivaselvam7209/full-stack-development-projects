import { useState } from "react";
import PartnerSidebar from "@/components/partner/Sidebar";
import Topbar from "@/components/Topbar";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";
import RatingsAndReviews from "../help and support/ratings";

export default function PartnerRatingsPage() {
  const [openSidebar, setOpenSidebar] = useState(false);
  const [showSmartTrip, setShowSmartTrip] = useState(false);

  return (
    <div className="flex min-h-screen bg-gray-50">
      <div className="hidden lg:block w-64 bg-white">
        <PartnerSidebar setShowSmartTrip={setShowSmartTrip} />
      </div>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpenSidebar(false)}
          />
          <div className="relative z-50 w-64 bg-white">
            <PartnerSidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          setOpenSidebar={setOpenSidebar}
          setShowSmartTrip={setShowSmartTrip}
        />

        <div className="p-4 md:p-6 flex-1 overflow-y-auto">
          {showSmartTrip ? (
            <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
          ) : (
            <RatingsAndReviews scope="partner" />
          )}
        </div>
      </div>
    </div>
  );
}
