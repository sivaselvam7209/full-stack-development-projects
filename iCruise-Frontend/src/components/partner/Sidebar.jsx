import { Link, NavLink } from "react-router-dom";
import { PiListChecksBold } from "react-icons/pi";
import { BiSolidCalendar } from "react-icons/bi";
import { IoAlertCircleSharp, IoClose } from "react-icons/io5";
import { FaShip } from "react-icons/fa";
import icruiseLogo from "../../assets/icruise-logo.png";
import revenueLogo from "../../assets/revenueLogo.png";

function RevenueIcon({ className }) {
  const isActive = className.includes("#2563EB");
  return (
    <img
      src={revenueLogo}
      alt=""
      className="w-5 h-5 object-contain"
      style={{
        filter: isActive
          ? "none"
          : "brightness(0) saturate(100%) invert(16%) sepia(8%) saturate(486%) hue-rotate(169deg) brightness(95%) contrast(90%)",
      }}
    />
  );
}

function StarIcon({ className }) {
  return (
    <svg className={`w-[18px] h-[18px] ${className}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
    </svg>
  );
}

// Menu items in the partner's working order: Listings, Bookings, Cruise
// Details, Revenue & Commission, Help & Support. Support tickets are
// admin-only — partners contact iCruise via the support chat (Topbar chat icon).
const MENU = [
  { label: "Listings", to: "/partner/listing", icon: PiListChecksBold, closesPlanner: true },
  { label: "Bookings", to: "/partner/bookings", icon: BiSolidCalendar },
  { label: "Cruise Details", to: "/partner/cruise-details", icon: FaShip, closesPlanner: true },
  { label: "Revenue & Commission", to: "/partner/revenue-commission", icon: RevenueIcon },
  {
    label: "Help & Support",
    icon: IoAlertCircleSharp,
    children: [
      { label: "Ratings & Reviews", to: "/partner/ratings", icon: StarIcon, closesPlanner: true },
    ],
  },
];

const linkClass = ({ isActive }) =>
  `flex items-center gap-3 px-4 py-2 rounded-lg ${
    isActive ? "bg-[#E6F1FF] text-[#2563EB] font-semibold" : "text-[#292D32] hover:bg-gray-100"
  }`;

function MenuLink({ item, small = false, setShowSmartTrip, onClose }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      onClick={() => {
        if (item.closesPlanner) setShowSmartTrip?.(false);
        onClose?.();
      }}
      className={linkClass}
    >
      {({ isActive }) => (
        <>
          <Icon size={small ? 18 : 20} className={isActive ? "text-[#2563EB]" : "text-[#292D32]"} />
          <span className={small ? "text-sm" : undefined}>{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

// onClose: given when the sidebar is the slide-in menu on a phone/tablet — adds
// the close button, and any menu item also closes the menu. The logo goes to
// Listings (closing the Smart Trip Planner, like the Listings item).
  // Frozen: stays in view (full screen height) while the page scrolls; a menu
  // taller than the screen scrolls on its own. Same in the mobile drawer.
export default function Sidebar({ setShowSmartTrip, onClose }) {
  return (
    <div className="w-64 bg-white sticky top-0 h-dvh md:h-screen overflow-y-auto overscroll-contain p-6">
      <div className="flex items-start gap-2 mb-5">
        <Link
          to="/partner/listing"
          onClick={() => {
            setShowSmartTrip?.(false);
            onClose?.();
          }}
          aria-label="iCruiseEgypt — go to Listings"
          title="Go to Listings"
          className="flex items-center gap-2 min-w-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
        >
          <img src={icruiseLogo} alt="" className="h-8 md:h-10 w-auto" />
          <div className="flex flex-col leading-none">
            <span className="text-[16px] md:text-[18px] font-semibold text-[#141414]">iCruiseEgypt</span>
            <span className="text-[9px] md:text-[10px] bg-gray-200 text-[#3C3C3C] mt-2 px-2 py-1 rounded">
              Partner Dashboard
            </span>
          </div>
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="ml-auto -mr-2 -mt-1 p-1.5 rounded-lg text-[#292D32] hover:bg-gray-100 cursor-pointer"
          >
            <IoClose size={22} />
          </button>
        )}
      </div>

      <nav className="flex flex-col gap-2">
        {MENU.map((item) => {
          if (!item.children) return <MenuLink key={item.label} item={item} setShowSmartTrip={setShowSmartTrip} onClose={onClose} />;
          const Icon = item.icon;
          return (
            <details key={item.label} className="group" open>
              <summary className="flex items-center gap-3 px-4 py-2 rounded-lg text-[#292D32] hover:bg-gray-100 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <Icon size={20} className="text-[#292D32]" />
                <span>{item.label}</span>
                <svg className="w-4 h-4 ml-auto transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </summary>
              <div className="flex flex-col gap-1 mt-1 pl-4">
                {item.children.map((child) => (
                  <MenuLink key={child.label} item={child} small setShowSmartTrip={setShowSmartTrip} onClose={onClose} />
                ))}
              </div>
            </details>
          );
        })}
      </nav>
    </div>
  );
}
