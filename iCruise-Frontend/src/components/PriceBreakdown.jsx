import { useTranslation } from "react-i18next";
import { offerText } from "@/utils/childFares";

/**
 * The price breakdown both booking flows show — the booking page (white card)
 * and SeShat AI (blue panel) — so they always list the same lines:
 * base price per person, cabin price, price per passenger, passengers, cabins,
 * subtotal, discount, tax and total.
 *
 * price:      result of computeBookingPrice (utils/bookingPrice)
 * cabinLabel: the cabin type's display name
 * cabinCodes: the cabins picked on the seat map (optional)
 * variant:    "light" (white card) | "blue" (SeShat's blue panel)
 * total:      the total to show, when the caller already knows it (e.g. the
 *             amount kept across a payment redirect); defaults to price.total
 */
const money = (n) => `$${Number(n || 0).toLocaleString()}`;

// Amounts are set left-to-right: in Arabic a leading "−" / "+" would otherwise
// jump to the far end ("$1,900−").
// A long label (e.g. a long cabin name) wraps onto more lines and the amount
// stays on one line — it used to be squeezed to one character per line.
// longValue: the value is the long part (the list of cabins) — it wraps instead.
function Row({ label, value, tone, longValue = false }) {
  return (
    <div className={`flex justify-between gap-3 text-sm ${tone.muted}`}>
      <span className={longValue ? "shrink-0" : "min-w-0 break-words"}>{label}</span>
      <span dir="ltr" className={`font-semibold text-end ${longValue ? "min-w-0 break-words" : "shrink-0 whitespace-nowrap"} ${tone.strong}`}>{value}</span>
    </div>
  );
}

export default function PriceBreakdown({ price, cabinLabel, cabinCodes = [], variant = "light", total = price.total }) {
  const { t, i18n } = useTranslation();
  const blue = variant === "blue";
  const tone = blue
    ? { muted: "text-white/85", strong: "text-white", line: "border-white/30", discount: "text-emerald-200", rule: "border-white/40", total: "text-white" }
    : { muted: "text-gray-600", strong: "text-[#1E293B]", line: "border-gray-200", discount: "text-green-600", rule: "border-[#1E3A8A]", total: "text-[#1E3A8A]" };

  return (
    <div>
      <div className="space-y-2.5">
        <Row tone={tone} label={t("cb_base_price_pp")} value={money(price.basePrice)} />
        {price.cabinPrice > 0 && (
          <Row tone={tone} label={t("cb_cabin_upgrade", { name: cabinLabel || t("cb_default_cabin") })} value={`+${money(price.cabinPrice)}`} />
        )}
        <div className={`border-t border-dashed ${tone.line} pt-2.5 space-y-2.5`}>
          <div className={`flex justify-between text-sm font-semibold ${tone.strong}`}>
            <span>{t("cb_price_per_passenger")}</span>
            <span dir="ltr">{money(price.pricePerPerson)}</span>
          </div>
          <Row tone={tone} label={t("cb_passengers_colon")} value={`× ${price.passengers}`} />
          {cabinCodes.length > 0 && (
            <Row tone={tone} longValue label={t("cb_selected_cabins")} value={<span dir="ltr">{cabinCodes.join(", ")}</span>} />
          )}
          <Row tone={tone} label={t("cb_subtotal")} value={money(price.subtotal)} />
          {price.childDiscount > 0 && (
            // The cruise's child fares: free, or the offer (% / $ off), up to an age
            <div className={`flex justify-between gap-3 text-sm font-semibold ${tone.discount}`}>
              <span className="min-w-0">
                {t("cb_child_fares")} ({[
                  price.freeChildren > 0 && t("cb_child_free", { count: price.freeChildren }),
                  price.offerChildren > 0 && t("cb_child_offer", {
                    count: price.offerChildren, offer: offerText(price.childFares, i18n.language === "ar"),
                  }),
                ].filter(Boolean).join(" · ")})
              </span>
              <span dir="ltr" className="shrink-0">-{money(price.childDiscount)}</span>
            </div>
          )}
          {price.discount > 0 && (
            <div className={`flex justify-between text-sm font-semibold ${tone.discount}`}>
              <span>{t("cb_discount_colon")}</span>
              <span dir="ltr">-{money(price.discount)}</span>
            </div>
          )}
          <Row tone={tone} label={t("cb_tax")} value={money(price.tax)} />
        </div>
      </div>

      <div className={`mt-4 border-t-2 ${tone.rule} pt-4 flex justify-between items-center`}>
        <span className={`text-base font-bold ${tone.strong}`}>{t("cb_total_colon")}</span>
        <span dir="ltr" className={`text-2xl font-bold ${tone.total}`}>{money(total)}</span>
      </div>
    </div>
  );
}
