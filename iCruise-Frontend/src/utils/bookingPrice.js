// Booking price — ONE calculation for both booking flows (the booking page and
// SeShat AI), matching what the server charges for a booking
// (traveler_booking.create_direct_booking). Change it here and both follow.
//
//   price per passenger = base price + cabin price
//   subtotal            = price per passenger × passengers
//   child fares         = the cruise's child fares (free, or the offer — % or
//                         $ off — up to an age, utils/childFares) by each
//                         traveler's age
//   discount            = percent of (subtotal − child fares), or a fixed
//                         amount (never more than that) — only while active
//   tax                 = 8% of (subtotal − child fares − discount)
//   total               = subtotal − child fares − discount + tax

import { childReduction, hasChildFares } from "./childFares";

export const TAX_RATE = 0.08;

export function computeBookingPrice({
  basePrice = 0, cabinPrice = 0, passengers = 1, discountType = null, discountValue = 0, ages = [], childFares = null,
}) {
  const base = Number(basePrice) || 0;
  const cabin = Number(cabinPrice) || 0;
  const count = Math.max(1, Number(passengers) || 1);
  const value = Number(discountValue) || 0;

  const pricePerPerson = base + cabin;
  const subtotal = pricePerPerson * count;
  // Child fares come off before any discount (same order as the server)
  let freeChildren = 0;
  let offerChildren = 0;
  let childDiscount = 0;
  if (hasChildFares(childFares)) {
    (ages || []).slice(0, count).forEach((age) => {
      const cut = childReduction(age, pricePerPerson, childFares);
      if (!cut) return;
      childDiscount += cut;
      if (cut === pricePerPerson) freeChildren += 1;
      else offerChildren += 1;
    });
  }
  const afterChild = Math.max(0, subtotal - childDiscount);
  const rawDiscount = discountType === "percent"
    ? afterChild * (value / 100)
    : discountType === "amount"
      ? Math.min(value, afterChild)
      : 0;
  const discount = Math.round(rawDiscount);
  const taxableAmount = Math.max(0, afterChild - discount);
  const tax = Math.round(taxableAmount * TAX_RATE);
  return {
    basePrice: base,
    cabinPrice: cabin,
    pricePerPerson,
    passengers: count,
    subtotal,
    childDiscount,
    freeChildren,
    offerChildren,
    childFares,
    discount,
    taxableAmount,
    tax,
    total: taxableAmount + tax,
  };
}

// The server's rule for which discount counts: active, inside its dates (when
// set), a fixed amount before a percentage. For discount rows such as
// /discount/get_all entries; the traveler cruise API already sends
// discount_type / discount_value worked out the same way.
export function activeDiscount(entry, today = new Date().toISOString().slice(0, 10)) {
  if (!entry || entry.status !== "active") return { discountType: null, discountValue: 0 };
  if (entry.start_date && today < entry.start_date) return { discountType: null, discountValue: 0 };
  if (entry.end_date && today > entry.end_date) return { discountType: null, discountValue: 0 };
  if (Number(entry.discount_amount) > 0) return { discountType: "amount", discountValue: Number(entry.discount_amount) };
  if (Number(entry.discount) > 0) return { discountType: "percent", discountValue: Number(entry.discount) };
  return { discountType: null, discountValue: 0 };
}
