// Child fares a cruise offers (Add/Edit Cruise form, optional) — the same rule
// as the server (app/services/child_fares.py):
//
//   free up to age    children up to this age travel free
//   offer up to age   older children up to this age get the offer:
//   offer             a percentage off their fare (1–99 %) or a fixed amount
//                     off it ($, never more than the fare)

export const CHILD_AGE_MIN = 1;
export const CHILD_AGE_MAX = 17;
export const ADULT_AGE = 18;
export const OFFER_AMOUNT_MAX = 99999;

const ageOf = (value) => (/^\d+$/.test(String(value ?? "").trim()) ? parseInt(String(value).trim(), 10) : null);
const num = (value) => (value === null || value === undefined || value === "" ? null : Number(value));

/** { free, offerAge, offerType, offerValue } from a cruise (null = not offered). */
export const childFaresOf = (cruise) => ({
  free: num(cruise?.child_free_max_age),
  offerAge: num(cruise?.child_offer_max_age),
  offerType: cruise?.child_offer_type === "amount" ? "amount" : "percent",
  offerValue: num(cruise?.child_offer_value),
});

export const hasChildFares = (fares) => fares?.free != null || (fares?.offerAge != null && fares?.offerValue != null);

/** What comes off one traveler's fare for their age (0 = full fare). */
export function childReduction(age, pricePerPerson, fares) {
  const n = ageOf(age);
  if (n === null || !hasChildFares(fares)) return 0;
  if (fares.free != null && n <= fares.free) return pricePerPerson;
  if (fares.offerAge != null && n <= fares.offerAge && fares.offerValue) {
    return fares.offerType === "amount"
      ? Math.min(fares.offerValue, pricePerPerson)
      : pricePerPerson * (fares.offerValue / 100);
  }
  return 0;
}

const money = (value) => Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** "50% off" / "$200 off" (Arabic: "خصم 50%" / "خصم 200$"). */
export function offerText(fares, isAr = false) {
  if (fares?.offerValue == null) return "";
  if (fares.offerType === "amount") return isAr ? `خصم ${money(fares.offerValue)}$` : `$${money(fares.offerValue)} off`;
  return isAr ? `خصم ${fares.offerValue}%` : `${fares.offerValue}% off`;
}

/** "Kids up to 3 sail free · ages 4–12 get 50% off" (Arabic: "الأطفال حتى سن 3
 * مجانًا · من سن 4 إلى 12 بخصم 50%" — "سن N" reads right for every N). */
export function childFareText(fares, isAr = false) {
  if (!hasChildFares(fares)) return "";
  const { free, offerAge } = fares;
  const offer = offerText(fares, isAr);
  const parts = [];
  if (isAr) {
    if (free != null) parts.push(`الأطفال حتى سن ${free} مجانًا`);
    if (offerAge != null && offer) parts.push(free != null ? `من سن ${free + 1} إلى ${offerAge} ب${offer}` : `الأطفال حتى سن ${offerAge} ب${offer}`);
  } else {
    if (free != null) parts.push(`Kids up to ${free} sail free`);
    if (offerAge != null && offer) parts.push(free != null ? `ages ${free + 1}–${offerAge} get ${offer}` : `Kids up to ${offerAge} get ${offer}`);
  }
  return parts.join(" · ");
}

/** A child fare needs at least one adult (18+) on the booking — the message, or "". */
export function childFareAdultProblem(ages, fares, isAr = false) {
  if (!hasChildFares(fares)) return "";
  const childFare = ages.some((age) => {
    const n = ageOf(age);
    return n !== null && ((fares.free != null && n <= fares.free) || (fares.offerAge != null && n <= fares.offerAge));
  });
  const adult = ages.some((age) => (ageOf(age) ?? 0) >= ADULT_AGE);
  if (!childFare || adult) return "";
  return isAr
    ? "تحتاج أسعار الأطفال إلى مسافر بالغ واحد على الأقل (18 سنة أو أكثر) في الحجز."
    : "A child fare needs at least one adult (18 or older) on the booking.";
}
