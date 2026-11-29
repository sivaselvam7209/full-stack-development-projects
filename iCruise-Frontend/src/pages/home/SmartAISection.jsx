import seshatIcon from "../../assets/seshat-icon.png";
import speaker from "../../assets/speaker.png";
import { useTranslation } from "react-i18next";

export default function SmartAISection() {
  const {t,i18n}=useTranslation();

  const cards = [
    {
      title: t("conversation_ai"),
      desc: t("conversation_ai_desc"),
      highlight: false,
    },
    {
      title: t("smart_recommendations"),
      desc: t("smart_recommendations_desc"),
      highlight: true,
    },
    {
      title: t("real_time_booking"),
      desc: t("real_time_booking_desc"),
      highlight: false,
    },
    {
      title: t("lead_scoring"),
      desc: t("lead_scoring_desc"),
      highlight: false,
    },
  ];

  return (
    <section className="w-full py-14 md:py-16 bg-[#FFFFFF] px-4">

      <div className="max-w-7xl mx-auto text-center">

        {/* Badge */}
        <div className="flex justify-center mb-4">
          <div className="flex items-center gap-2 bg-[#0160B514] text-[#141414] px-4 py-1.5 rounded-lg text-xs md:text-sm text-bold">
            <img src={seshatIcon} alt="" className="w-4 h-4" />
            {/* Powered by SeShat AI */}
            {t("powered_by_seshat")}
          </div>
        </div>

        {/* Title */}
        <h2 className="text-2xl md:text-4xl lg:text-[42px] font-semibold text-[#03BF72] mb-3">
          {/* Smart AI Travel Assistant */}
          {t("smart_ai_travel_assistant")}
        </h2>

        {/* Subtitle */}
        <p className="text-sm md:text-base text-[#868686] max-w-2xl mx-auto mb-12">
          {/* Meet SeShat – Your AI-powered travel companion that understands your
          preferences and creates perfect itineraries */}
          {t("meet_seshat_subtitle")}
        </p>

        {/* Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 px-8">

          {cards.map((card, index) => (
            <div
              key={index}
              className="bg-white rounded-xl border border-gray-100 p-6 flex flex-col items-center text-center justify-between shadow-[0_0_20px_rgba(0,0,0,0.08)] hover:shadow-[0_0_20px_rgba(3,191,114,0.25)] transition"            >

              {/* Icon */}
                <div className="group w-12 h-12 md:w-14 md:h-14 flex items-center justify-center mb-5 rounded-lg border border-[#03BF72] bg-[#EAF8F6] hover:bg-[#03BF72] transition">

                  <img
                    src={speaker}
                    alt=""
                    className="w-5 h-5 transition group-hover:invert group-hover:brightness-0"
                  />

                </div>

              {/* Title */}
              <h3 className="text-[15px] md:text-[16px] font-semibold text-[#000000] mb-2">
                {card.title}
              </h3>

              {/* Description */}
              <p className="text-xs md:text-sm text-[#868686] leading-relaxed">
                {card.desc}
              </p>

            </div>
          ))}

        </div>

      </div>

    </section>
  );
}