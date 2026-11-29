import { useState } from "react";
import { useTranslation } from "react-i18next";
import seshatSettings from "../../assets/seshat-settings.png";

export default function Step0({ onNext }) {
  const { t } = useTranslation();
  const [selectedOption, setSelectedOption] = useState("trip");

  return (
    <div className="text-[#333333]">

      {/* Message Row */}
      <div className="flex items-start gap-3.5">

        {/* Left Icon */}
        <img src={seshatSettings} className="w-5 h-5 mt-1" />

        {/* Message Card */}
        <div className="bg-white rounded-xl p-3 text-sm shadow-sm text-start max-w-[85%] break-words">

          <p>{t("st0_greeting")}</p>

          <p className="mt-2">{t("st0_help")}</p>

          <p className="mt-3">
            {t("st0_explore_prompt")}
          </p>

        </div>

      </div>

      {/* Buttons */}
      <div className="flex flex-wrap gap-3 mt-4 justify-center">

        {/* Button 1 */}
      <button
        onClick={() => {
          setSelectedOption("trip");
          onNext && onNext();
        }}
        className={`text-xs px-2 py-2 rounded-full border transition whitespace-nowrap
          ${
            selectedOption === "trip"
              ? "bg-[#01C0E8] text-white border-[#01C0E8]"
              : "bg-white text-[#01C0E8] border-[#01C0E8]"
          }
        `}
      >
        {t("st0_start_trip")}
      </button>

      {/* Button 2 */}
      <button
        onClick={() => setSelectedOption("cruise")}
        className={`text-xs px-2 py-2 rounded-full border transition whitespace-nowrap
          ${
            selectedOption === "cruise"
              ? "bg-[#01C0E8] text-white border-[#01C0E8]"
              : "bg-white text-[#01C0E8] border-[#01C0E8]"
          }
        `}
      >
        {t("st0_show_cruises")}
      </button>

    </div>


    </div>
  );
}