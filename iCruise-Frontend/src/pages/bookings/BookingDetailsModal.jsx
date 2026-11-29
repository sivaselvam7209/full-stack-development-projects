import { useEffect } from "react";
import { X, Check } from "lucide-react";
import cruiseIcon from "@/assets/bv_cruise.png";
import RefundBreakdown from "./RefundBreakdown";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// Backend-relative image paths ("/uploads/x.png") → absolute; http(s) URLs pass through.
const resolveImageUrl = (path) =>
  !path ? null : /^https?:\/\//i.test(path) ? path : `${BASE.replace(/\/api\/?$/, "")}${path}`;

const STATUS_LABEL = {
  confirmed: "Confirmed",
  pending: "Pending",
  pending_payment: "Pending",
  cancelled: "Cancelled",
};

const statusLabel = (s) => {
  if (!s) return "—";
  return STATUS_LABEL[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
};

const statusStyle = (s) => {
  switch ((s || "").toLowerCase()) {
    case "confirmed":       return "bg-[#DFFFF4] text-[#10B981] border-[#A6F4C5]";
    case "pending":
    case "pending_payment": return "bg-[#FFF5CA] text-[#B78A00] border-[#FDE68A]";
    case "cancelled":       return "bg-[#FDE4E4] text-[#EF4444] border-[#FCA5A5]";
    default:                return "bg-gray-50 text-gray-500 border-gray-200";
  }
};

const money = (n) => (n == null || n === "" ? "—" : `$${Number(n).toLocaleString()}`);

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-gray-500 shrink-0">{label}</span>
      <span className="text-gray-800 font-medium text-right break-words min-w-0">{value || "—"}</span>
    </div>
  );
}

/**
 * Read-only booking details popup.
 * booking: a row from GET /booking-summary/* (see booking_summary_api._fmt).
 */
export default function BookingDetailsModal({ booking, onClose }) {
  // Close on Escape
  useEffect(() => {
    if (!booking) return;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [booking, onClose]);

  if (!booking) return null;

  const b = booking;
  const image = resolveImageUrl(b.cruise_image);
  const paid = (b.payment_status || "").toLowerCase() === "paid";

  // `guests` lists every stored passenger (including the primary one). A single
  // row is just the primary traveler, so only list the others as extra guests.
  const allGuests = Array.isArray(b.guests) ? b.guests : [];
  const extraGuests = allGuests.length > 1 ? allGuests.filter((g) => !g.is_primary) : [];
  // The heading counts these extra guests only — the primary traveler has their own card above
  const ports = Array.isArray(b.ports_of_call) ? b.ports_of_call : [];
  // Cabins blocked for this booking on the ship seat map (empty for cruises
  // without seat inventory) — each guest row carries its own in `seat`.
  const cabinCodes = Array.isArray(b.cabin_codes) ? b.cabin_codes : [];
  const primarySeat = allGuests.find((g) => g.is_primary)?.seat || cabinCodes[0];

  const tripLine = [
    [b.departure_date, b.return_date].filter(Boolean).join(" – "),
    b.cruise_duration || b.duration,
    b.cabin_type ? `${b.cabin_type} Cabin` : null,
  ].filter(Boolean).join(" • ");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-md shadow-lg overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="bg-[#4D8AF0] p-5 sm:p-6 text-white relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 w-7 h-7 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/30 transition-colors"
          >
            <X size={15} />
          </button>
          <div className="flex items-center gap-3 pr-8">
            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <Check size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-lg leading-tight">Booking {b.booking_reference || ""}</h3>
              <p className="text-blue-100 text-sm">Booked on {b.booking_date || "—"}</p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto bg-gray-50/50 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-4 rounded-lg shadow-sm border border-gray-100">
            <span className={`px-3 py-1 rounded-md text-xs font-semibold border ${statusStyle(b.booking_status)}`}>
              {statusLabel(b.booking_status)}
            </span>
            <span className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
              paid ? "bg-[#E8F8EE] text-[#12B76A] border-[#A6F4C5]" : "bg-[#FFF5CA] text-[#B78A00] border-[#FDE68A]"
            }`}>
              {paid && <Check size={13} strokeWidth={3} />} Payment {b.payment_status || "Pending"}
            </span>
          </div>

          {/* Cancelled with a refund: amount, status, % and the policy rule used */}
          {b.refund && (
            <div className="bg-white rounded-lg p-4 border border-gray-100">
              <RefundBreakdown refund={b.refund} showMethod />
            </div>
          )}

          {/* Cruise */}
          <div className="bg-[#5C9DFF] rounded-[14px] p-3 text-white flex items-center gap-4 shadow-sm">
            <div className="w-12 h-12 rounded-[10px] bg-[#DDE9FF] flex items-center justify-center shrink-0 overflow-hidden border-2 border-white/40">
              <img
                src={image || cruiseIcon}
                alt=""
                className="w-full h-full object-cover"
                onError={(e) => { e.currentTarget.src = cruiseIcon; }}
              />
            </div>
            <div className="min-w-0">
              <h4 className="text-base sm:text-lg font-bold leading-tight break-words">{b.cruise_name || "Cruise"}</h4>
              {tripLine && <p className="text-white/90 text-[13px] font-medium mt-0.5">{tripLine}</p>}
            </div>
          </div>

          {/* Primary traveler */}
          <div className="bg-white rounded-lg p-4 border border-gray-100 space-y-2">
            <h4 className="font-bold text-gray-900">Primary Traveler</h4>
            <Row label="Name" value={b.traveler_name} />
            <Row label="Age" value={b.traveler_age} />
            <Row label="Passport / ID" value={b.traveler_passport} />
            <Row label="Email" value={b.traveler_email} />
            <Row label="Contact" value={b.traveler_contact} />
            {cabinCodes.length > 0 && <Row label="Cabin No" value={primarySeat} />}
          </div>

          {/* Additional guests */}
          <div className="bg-white rounded-lg p-4 border border-gray-100">
            <h4 className="font-bold text-gray-900 mb-2">
              Guests ({allGuests.length ? extraGuests.length : Math.max(0, (b.number_of_guests || 1) - 1)})
            </h4>
            {extraGuests.length > 0 ? (
              <div className="space-y-2">
                {extraGuests.map((g, i) => (
                  <div key={i} className="border-b last:border-none border-gray-100 pb-2 last:pb-0">
                    <p className="font-semibold text-gray-800 text-sm">{g.name || "—"}</p>
                    <p className="text-gray-500 text-xs">
                      Age {g.age || "—"} • {g.passenger_type || "Adult"} • {g.passport_number || "—"}
                      {g.seat ? ` • Cabin ${g.seat}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-sm">No additional guests.</p>
            )}
          </div>

          {/* Ports of call */}
          <div className="bg-white rounded-lg p-4 border border-gray-100">
            <h4 className="font-bold text-gray-900 mb-2">Ports of Call</h4>
            {ports.length > 0 ? (
              <div className="flex items-center flex-wrap gap-x-1.5 gap-y-2 text-sm font-medium text-[#4D8AF0]">
                {ports.map((port, idx) => (
                  <span key={idx} className="flex items-center gap-1.5">
                    <span className="bg-[#EBF3FF] px-2.5 py-1 rounded-md border border-[#D0E2FF]">{port}</span>
                    {idx < ports.length - 1 && <span>→</span>}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-sm">No port information available.</p>
            )}
          </div>

          {/* Amount */}
          <div className="bg-white rounded-lg p-4 border border-gray-100 space-y-2">
            {cabinCodes.length > 0 && <Row label="Cabins" value={cabinCodes.join(", ")} />}
            <Row label="Cabin Price (per person)" value={money(b.cabin_price)} />
            <div className="flex items-center justify-between border-t border-gray-100 pt-2 text-sm">
              <span className="font-bold text-gray-900">Total Amount</span>
              <span className="font-bold text-gray-900">{money(b.total_amount)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
