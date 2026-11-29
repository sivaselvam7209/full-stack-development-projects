import { useTranslation } from "react-i18next";
import { arDest, arDestDisplay, arLookup, arCruiseName, AR_DUR } from "../../utils/arMaps";

// Returns true only if the text contains actual Arabic characters
const _isAr = (text) => /[؀-ۿ]/.test(text || "");

export default function Step2({ value, onChange, cruises = [] }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const isLoading = cruises.length === 0;

  const cruiseName = (cruise) =>
    isAr
      ? (_isAr(cruise.name_ar) ? cruise.name_ar : arCruiseName(cruise.name))
      : cruise.name;

  const translateSubtext = (cruise) => {
    const dest = cruise.destination
      ? (isAr
          ? arDestDisplay(
              cruise.destination,
              _isAr(cruise.destination_ar) ? cruise.destination_ar : arDest(cruise.destination)
            )
          : cruise.destination)
      : null;
    const rawDur = cruise.duration;
    let dur = null;
    if (rawDur) {
      if (isAr) {
        const mapped = arLookup(AR_DUR, String(rawDur));
        dur = mapped !== String(rawDur) ? mapped : `${rawDur} ${t("nights_lbl")}`;
      } else {
        dur = /^\d+$/.test(String(rawDur)) ? `${rawDur} Nights` : String(rawDur);
      }
    }
    return [dest, dur].filter(Boolean).join(" · ");
  };

  return (
    <div className={`w-full bg-white rounded-b-2xl px-4 pb-4 ${isAr ? "text-right" : "text-left"}`}>
      <h2 className="text-sm font-semibold pt-3 text-[#141414]">{t("step2_heading")}</h2>
      <p className="text-[11px] text-[#7A7A7A] mt-1">{t("step2_sub")}</p>

      {isLoading ? (
        <div className="mt-4 flex flex-col gap-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-md bg-gray-100 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {cruises.map((cruise) => (
            <button
              key={cruise.id}
              onClick={() => onChange({ id: cruise.id, name: cruise.name })}
              className={`w-full flex items-start gap-3 px-3 py-3 rounded-md border transition ${isAr ? "text-right" : "text-left"}
                ${value?.id === cruise.id ? "bg-[#0160B514] border-[#2F80ED]" : "bg-white border-gray-300"}`}
            >
              <div className={`w-4 h-4 mt-2 rounded-full border flex items-center justify-center shrink-0
                ${value?.id === cruise.id ? "border-[#2F80ED]" : "border-gray-400"}`}>
                {value?.id === cruise.id && <div className="w-2 h-2 bg-[#2F80ED] rounded-full" />}
              </div>
              <div>
                <p className={`text-[12px] font-medium ${value?.id === cruise.id ? "text-[#2563EB]" : "text-[#141414]"}`}>
                  {cruiseName(cruise)}
                </p>
                <p className="text-[10px] text-[#7A7A7A] mt-0.5">
                  {translateSubtext(cruise)}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
