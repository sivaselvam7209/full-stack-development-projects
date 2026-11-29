import { useTranslation } from "react-i18next";
import { arLookup, AR_DUR } from "../../utils/arMaps";

const FALLBACK_DURATIONS = [
  { id: "__short",  category_name: "Short",  min_nights: 2, max_nights: 3 },
  { id: "__medium", category_name: "Medium", min_nights: 4, max_nights: 6 },
  { id: "__long",   category_name: "Long",   min_nights: 7, max_nights: 14 },
];

export default function Step4({ value, onChange, durations = [] }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const source = durations.length > 0 ? durations : FALLBACK_DURATIONS;

  const options = source.map((d) => ({
    id:    d.id,
    label: isAr ? (d.category_name_ar || arLookup(AR_DUR, d.category_name)) : d.category_name,
    desc:  `${d.min_nights}–${d.max_nights} ${t("nights_lbl")}`,
  }));

  return (
    <div className={`w-full bg-white rounded-b-2xl px-4 pb-4 ${isAr ? "text-right" : "text-left"}`}>
      <h2 className="text-sm font-semibold pt-3 text-[#141414]">{t("step4_heading")}</h2>
      <p className="text-[11px] text-[#7A7A7A] mt-1">{t("step4_sub")}</p>

      <div className="mt-3 space-y-2">
        {options.map((opt) => (
          <button
            key={opt.id ?? opt.label}
            onClick={() => onChange({ id: opt.id, label: opt.label })}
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
              <p className="text-[10px] text-[#7A7A7A] mt-0.5">{opt.desc}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
