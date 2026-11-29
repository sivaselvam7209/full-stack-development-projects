import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { arDest, AR_DEST } from "../../utils/arMaps";

const FALLBACK_EN = ["Luxor", "Aswan", "Abu Simbel", "Cairo", "Alexandria"];
const LETTERS_ONLY = /^[a-zA-Z\u0600-\u06FF\s]*$/;
const MIN = 3;
const MAX = 50;

export default function Step1({ value, onChange, destinations: destProp = [] }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  // Each dest object: { name (EN), name_ar? }
  const presets = destProp.length > 0
    ? destProp
    : FALLBACK_EN.map((n) => ({ name: n, name_ar: AR_DEST[n] || n }));

  const presetsEn = presets.map((d) => d.name);

  const [selectedPreset, setSelectedPreset] = useState(
    presetsEn.includes(value) ? value : ""
  );
  const [inputError, setInputError] = useState("");
  const inputRef = useRef(null);

  // Use DB arabic name only when it actually contains Arabic script;
  // otherwise fall back to the arDest fuzzy lookup.
  const _hasArScript = (t) => /[؀-ۿ]/.test(t || "");
  const displayName = (d) => {
    if (!isAr) return d.name;
    if (_hasArScript(d.name_ar)) return d.name_ar;
    const looked = arDest(d.name);
    return looked !== d.name ? looked : d.name;
  };

  const handlePreset = (enName) => {
    setSelectedPreset(enName);
    setInputError("");
    if (inputRef.current) inputRef.current.value = "";
    onChange(enName);
  };

  const handleCustom = () => {
    const raw = inputRef.current?.value || "";
    if (raw === "") { setInputError(""); setSelectedPreset(""); onChange(""); return; }
    if (!LETTERS_ONLY.test(raw)) { setInputError(t("err_only_letters")); return; }
    if (raw.trim().length < MIN) { setInputError(t("err_min_3")); onChange(raw); return; }
    if (raw.trim().length > MAX) { setInputError(t("err_max_50")); return; }
    setInputError("");
    setSelectedPreset("");
    onChange(raw.trim());
  };

  const handleKeyDown = (e) => {
    const raw = inputRef.current?.value || "";
    const char = e.key;
    if (["Backspace","Delete","ArrowLeft","ArrowRight","Tab"," "].includes(char)) return;
    if (/[0-9]/.test(char)) { e.preventDefault(); setInputError(t("err_numbers_not_allowed")); return; }
    if (!/[a-zA-Z\u0600-\u06FF\s]/.test(char)) { e.preventDefault(); setInputError(t("err_special_not_allowed")); return; }
    if (raw.length >= MAX) { e.preventDefault(); setInputError(t("err_max_50")); return; }
    setInputError("");
  };

  const charCount = inputRef.current?.value?.length || 0;
  const isActive = !selectedPreset && inputRef.current?.value;

  return (
    <div className={`w-full bg-white rounded-b-2xl px-4 pb-4 ${isAr ? "text-right" : "text-left"}`}>
      <h2 className="text-sm font-semibold pt-3 text-[#141414]">{t("step1_heading")}</h2>
      <p className="text-[11px] text-[#7A7A7A] mt-1">{t("step1_sub")}</p>

      <div className="flex flex-wrap gap-2 mt-3">
        {presets.map((d) => (
          <button key={d.name} onClick={() => handlePreset(d.name)}
            className={`text-[11px] px-4 py-2 rounded-md border transition
              ${selectedPreset === d.name
                ? "bg-[#0160B514] text-[#2563EB] border-[#2F80ED]"
                : "bg-white text-[#141414] border-gray-300 hover:border-gray-400"}`}>
            {displayName(d)}
          </button>
        ))}
      </div>

      <div className="mt-3">
        <div className="flex justify-between items-center mb-1">
          <p className="text-[12px] font-medium text-[#030229]">{t("custom_dest_label")}</p>
          <span className={`text-[10px] ${charCount > MAX - 5 ? "text-red-400" : "text-gray-400"}`}>
            {charCount}/{MAX}
          </span>
        </div>
        <input
          ref={inputRef}
          defaultValue={presetsEn.includes(value) ? "" : (value || "")}
          onChange={handleCustom}
          onKeyDown={handleKeyDown}
          placeholder={t("dest_placeholder")}
          maxLength={MAX}
          className={`w-full border rounded-md px-3 py-2 text-[12px] text-[#141414] focus:outline-none transition
            ${inputError
              ? "border-red-400 bg-red-50 focus:border-red-500"
              : isActive
                ? "border-[#2F80ED] bg-[#EFF6FF]"
                : "border-gray-300 focus:border-[#2F80ED]"}`}
        />
        {inputError && (
          <p className="text-[11px] text-red-500 mt-1 flex items-center gap-1">
            <span>⚠</span> {inputError}
          </p>
        )}
        {!inputError && (
          <p className="text-[10px] text-gray-400 mt-1">{t("letters_only_hint")}</p>
        )}
      </div>
    </div>
  );
}
