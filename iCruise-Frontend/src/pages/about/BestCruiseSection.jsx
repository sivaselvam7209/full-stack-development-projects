import weatherImg from "../../assets/weather-icon.png";
import cruiseImg from "../../assets/cruise-icon.png";
import eventImg from "../../assets/event-icon.png";
import customizeImg from "../../assets/customize-icon.png";
import { useTranslation } from "react-i18next";

export default function BestCruiseSection() {
  const { t } = useTranslation();

  const features = [
    {
      img: weatherImg,
      titleKey: "feature_weather_title",
      descKey: "feature_weather_desc",
    },
    {
      img: cruiseImg,
      titleKey: "feature_best_cruise_title",
      descKey: "feature_best_cruise_desc",
      highlight: true,
    },
    {
      img: eventImg,
      titleKey: "feature_events_title",
      descKey: "feature_events_desc",
    },
    {
      img: customizeImg,
      titleKey: "feature_customize_title",
      descKey: "feature_customize_desc",
    },
  ];

  return (
    <section className="py-20 bg-[#FFFFFF]">
      <div className="max-w-7xl mx-auto px-6 lg:px-20">

        {/* Heading */}
        <h2 className="text-center text-2xl md:text-3xl lg:text-4xl font-bold text-[#14183E] mb-16">
          {t("best_cruise_title")}
        </h2>

        {/* Feature Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 text-center">

          {features.map((item, index) => (
            <div
              key={index}
              className="flex flex-col items-center px-6 py-8 rounded-2xl transition-all duration-300 hover:bg-white shadow-md md:shadow-none hover:shadow-xl hover:-translate-y-2"
            >

              {/* Icon */}
              <div className="mb-6 relative">
                <img
                  src={item.img}
                  alt={t(item.titleKey)}
                  className="w-14 h-14 object-contain"
                />
              </div>

              {/* Title */}
              <h3 className="text-lg font-semibold text-[#1E1D4C] mb-3">
                {t(item.titleKey)}
              </h3>

              {/* Description */}
              <p className="text-sm text-[#5E6282] leading-relaxed">
                {t(item.descKey)}
              </p>

            </div>
          ))}

        </div>
      </div>
    </section>
  );
}
