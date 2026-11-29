import { useTranslation } from "react-i18next";
import { arLookup, AR_BUD } from "../../utils/arMaps";

const FALLBACK_BUDGETS = [
  { id: "__budget",  category_name: "Budget",       range_price: "$500 - $1,000"  },
  { id: "__mid",     category_name: "Mid Range",    range_price: "$1,000 - $2,000" },
  { id: "__luxury",  category_name: "Luxury",       range_price: "$2,000 - $5,000" },
];

export default function Step5({ value, onChange, budgets = [] }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const source = budgets.length > 0 ? budgets : FALLBACK_BUDGETS;

  const options = source.map((b) => ({
    id:         b.id,
    label:      isAr ? (b.category_name_ar || arLookup(AR_BUD, b.category_name)) : b.category_name,
    range_price: b.range_price || (
      b.min_price && b.max_price
        ? `$${Number(b.min_price).toLocaleString()} – $${Number(b.max_price).toLocaleString()}`
        : null
    ),
    desc:  b.range_price
      ? (isAr ? `نطاق السعر: ${b.range_price}` : `Price range: ${b.range_price}`)
      : b.min_price && b.max_price
        ? `$${Number(b.min_price).toLocaleString()} – $${Number(b.max_price).toLocaleString()}`
        : "",
  }));

  return (
    <div className={`w-full bg-white rounded-b-2xl px-4 pb-4 ${isAr ? "text-right" : "text-left"}`}>
      <h2 className="text-sm font-semibold pt-3 text-[#141414]">{t("step5_heading")}</h2>
      <p className="text-[11px] text-[#7A7A7A] mt-1">{t("step5_sub")}</p>

      <div className="mt-3 space-y-2">
        {options.map((opt) => (
          <button
            key={opt.id ?? opt.label}
            onClick={() => onChange({ id: opt.id, label: opt.label, range_price: opt.range_price })}
            className={`w-full flex items-start gap-3 px-3 py-3 rounded-md border transition ${isAr ? "text-right" : "text-left"}
              ${value?.label === opt.label ? "bg-[#0160B514] border-[#2F80ED]" : "bg-white border-gray-300"}`}
          >
            <div className={`w-4 h-4 mt-2 rounded-full border flex items-center justify-center shrink-0
              ${value?.label === opt.label ? "border-[#2F80ED]" : "border-gray-400"}`}>
              {value?.label === opt.label && <div className="w-2 h-2 bg-[#2F80ED] rounded-full" />}
            </div>
            <div>
              <p className={`text-[12px] font-medium ${value?.label === opt.label ? "text-[#2563EB]" : "text-[#141414]"}`}>
                {opt.label}
              </p>
              {opt.desc && <p className="text-[10px] text-[#7A7A7A] mt-0.5">{opt.desc}</p>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

