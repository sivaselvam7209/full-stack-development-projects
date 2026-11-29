import { useTranslation } from "react-i18next";
import { arLookup, AR_STYLE } from "../../utils/arMaps";
import familyImg from "../../assets/happy-travelers.png";
import luxuryImg from "../../assets/curiseImageHD.png";
import adventureImg from "../../assets/journey-img.png";
import relaxationImg from "../../assets/nile-img.png";

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

// Keyed by English name (lowercase) — used when no uploaded icon exists
const IMG_MAP = {
  family:     familyImg,
  luxury:     luxuryImg,
  adventure:  adventureImg,
  relaxation: relaxationImg,
};

const FALLBACK_EN_KEYS = ["Family", "Luxury", "Adventure", "Relaxation"];

export default function Step6({ value, onChange, travelStyles = [] }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const FALLBACK = FALLBACK_EN_KEYS.map((key) => ({
    id:     null,
    label:  isAr ? (AR_STYLE[key] || key) : key,
    imgKey: key.toLowerCase(),
    icon:   null,
  }));

  const options =
    travelStyles.length > 0
      ? travelStyles.map((s) => ({
          id:     s.id,
          label:  isAr ? (s.name_ar || arLookup(AR_STYLE, s.name) || s.name) : s.name,
          imgKey: s.name.toLowerCase(),
          icon:   s.icon || null,
        }))
      : FALLBACK;

  const resolveImg = (opt) => {
    // Use uploaded icon if available
    if (opt.icon && opt.icon.startsWith("/uploads/")) {
      return `${BASE_URL}${opt.icon}`;
    }
    // Fall back to static IMG_MAP by name keyword
    const key = Object.keys(IMG_MAP).find((k) => opt.imgKey.includes(k));
    return key ? IMG_MAP[key] : familyImg;
  };

  return (
    <div className={`w-full bg-white rounded-b-2xl px-4 pb-4 ${isAr ? "text-right" : "text-left"}`}>
      <h2 className="text-sm font-semibold pt-3 text-[#141414]">{t("step6_heading")}</h2>
      <p className="text-[11px] text-[#7A7A7A] mt-1">{t("step6_sub")}</p>

      <div className="grid grid-cols-2 gap-3 mt-4">
        {options.map((opt) => (
          <button
            key={opt.id ?? opt.label}
            onClick={() => onChange({ id: opt.id, label: opt.label })}
            className={`flex flex-col items-center overflow-hidden rounded-xl border transition
              ${value?.label === opt.label ? "border-[#2F80ED] bg-[#0160B514]" : "border-gray-200 bg-white"}`}
          >
            <div className="w-full h-24 overflow-hidden">
              <img
                src={resolveImg(opt)}
                alt={opt.label}
                className="w-full h-full object-cover"
                onError={(e) => { e.currentTarget.src = familyImg; }}
              />
            </div>
            <p className={`py-2 text-[12px] font-medium ${value?.label === opt.label ? "text-[#2563EB]" : "text-[#141414]"}`}>
              {opt.label}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

