import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { X } from "lucide-react";
import Sidebar from "../../components/Sidebar";
import PartnerSidebar from "../../components/partner/Sidebar";
import Topbar from "../../components/Topbar";
import DestinationList from "./DestinationList";
import DurationList from "./DurationList";
import BudgetList from "./BudgetList";
import TravelList from "./TravelList";
import CruiseMapping from "./CruiseMapping";

export default function SmartTripPlanner() {
  const navigate = useNavigate();
  const location = useLocation();
  const [currentStep, setCurrentStep] = useState(null);
  const [openSidebar, setOpenSidebar] = useState(false);
  const isPartner = sessionStorage.getItem("icruise_role") === "partner";

  // Reset to menu whenever the "Smart Trip Planner Setup" button is clicked
  useEffect(() => {
    if (location.state?.reset) {
      setCurrentStep(null);
      const resetPath = isPartner ? "/partner/smarttrip" : "/smarttrip";
      navigate(resetPath, { replace: true, state: {} });
    }
  }, [location.state]);

  const steps = [
    { label: "Destinations",   component: DestinationList },
    { label: "Durations",      component: DurationList },
    { label: "Budget",         component: BudgetList },
    { label: "Travel Styles",  component: TravelList },
    { label: "Cruise Mapping", component: CruiseMapping },
  ];

  const handleNext = () => {
    if (currentStep < steps.length - 1) setCurrentStep((prev) => prev + 1);
  };

  const handleBack = () => {
    if (currentStep > 0) setCurrentStep((prev) => prev - 1);
    else setCurrentStep(null);
  };

  const handleClose = () => navigate(isPartner ? "/partner/listing" : "/listing");

  const ActiveComponent = currentStep !== null ? steps[currentStep].component : null;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <div className="hidden lg:block">
        {isPartner ? <PartnerSidebar /> : <Sidebar />}
      </div>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50">
            {isPartner ? <PartnerSidebar onClose={() => setOpenSidebar(false)} /> : <Sidebar onClose={() => setOpenSidebar(false)} />}
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col overflow-x-clip min-w-0">
        {/* Topbar — same as Listings */}
        <Topbar setOpenSidebar={setOpenSidebar} />

        {/* Page content */}
        <div className="flex-1 p-4 md:p-6 overflow-y-auto">
          <div className="bg-white rounded-xl p-6 relative">

            {/* Menu state */}
            {currentStep === null && (
              <>
                <button
                  onClick={handleClose}
                  className="absolute top-4 right-4 bg-red-100 hover:bg-red-200 text-red-600 w-8 h-8 flex items-center justify-center rounded-full"
                >
                  <X size={18} />
                </button>
                <h2 className="text-2xl font-bold mb-6">Smart Trip Planner Configuration</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {steps.map((item, index) => (
                    <button
                      key={index}
                      onClick={() => setCurrentStep(index)}
                      className="px-4 py-3 rounded-lg border border-blue-500 text-blue-600"
                    >
                      + {item.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* Step state */}
            {currentStep !== null && ActiveComponent && (
              <ActiveComponent
                onClose={handleClose}
                onNext={handleNext}
                onBack={handleBack}
                isFirst={currentStep === 0}
                isLast={currentStep === steps.length - 1}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
