import { requestExploreIntro } from "../../utils/exploreIntro";
import whyImg from "../../assets/why-img.png";

import checkIcon from "../../assets/tick.png";
import startIcon from "../../assets/start-icon.png";
import cruiseIcon from "../../assets/cruise-options.png";
import travellersIcon from "../../assets/happy-travelers.png";
import starIcon from "../../assets/ratings.png";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";

const API = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

// Advertises a live count as the largest round number strictly BELOW it, so the
// "+" is always truthful (20 cruises → "15+", 30 → "25+", 55 → "50+";
// 397 customers → "390+"). Counts too small to band are shown exactly.
const roundedPlus = (count, step) => {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n < step * 2) return String(n);
  return `${(Math.ceil(n / step) - 1) * step}+`;
};

export default function IcruiseSection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [liveStats, setLiveStats] = useState(null);

  // Cruise count, completed-booking customer count and the average rating all
  // come from the live tables.
  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/cruises/home-stats`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d) setLiveStats(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // const features = [
  //   "Centralized marketplace for all cruises",
  //   "Dynamic pricing with best rates guaranteed",
  //   "AI-driven personalization for every traveler",
  //   "Seamless payment & e-ticketing",
  //   "24/7 SeShat AI support",
  //   "Multi-language support (AR/EN)"
  // ];
  const features = t("features", { returnObjects: true });
  const statsIcons = [cruiseIcon, travellersIcon, starIcon];
  const statsTranslations = t("stats", { returnObjects: true });
  // Card 0 = cruise options (step 5), card 1 = travellers who completed a
  // booking (step 10), card 2 = average of travellers' ratings. Until the
  // numbers land — or if the request fails — the cards show a dash rather
  // than made-up figures.
  const averageRating = liveStats?.average_rating;
  const liveNumbers = liveStats
    ? {
        0: roundedPlus(liveStats.cruise_count, 5),
        1: roundedPlus(liveStats.customer_count, 10),
        2: averageRating != null ? Number(averageRating).toFixed(1) : "–",
      }
    : { 0: "–", 1: "–", 2: "–" };

  const stats = Array.isArray(statsTranslations)
    ? statsTranslations.slice(0, 3).map((s, i) => ({
        ...s,
        number: liveNumbers[i] ?? s.number,
        icon: statsIcons[i],
      }))
    : [];


  // const stats = [
  //   {
  //     icon: cruiseIcon,
  //     number: "50+",
  //     label: "Cruise Options"
  //   },
  //   {
  //     icon: travellersIcon,
  //     number: "10k+",
  //     label: "Happy Travelers"
  //   },
  //   {
  //     icon: starIcon,
  //     number: "4.8",
  //     label: "Average Rating"
  //   },
  //   {
  //     icon: shieldIcon,
  //     number: "50+",
  //     label: "Cruise Options"
  //   }
  // ];

  return (
    <section className="w-full bg-[#FFFFFF] py-16">

      <div className="max-w-7xl mx-auto px-4 lg:px-20">

        {/* Top Section */}
        <div className="grid lg:grid-cols-2 gap-6 items-center">

          {/* Left Content */}
          <div>

            <h2 className="text-3xl md:text-4xl lg:text-[40px] font-bold text-[#01C0E8] mb-5">
              {t("why_icruise")}
            </h2>

            <p className="text-[#7A7A7A] text-sm md:text-base max-w-md mb-6">
              {/* The first unified digital platform for Egypt's cruise tourism,
              powered by cutting-edge AI technology. */}
               {t("why_icruise_desc")}
            </p>

            {/* Features */}
            <ul className="space-y-3 mb-8">

              {features.map((item, index) => (

                <li key={index} className="flex items-start gap-3 text-[#7A7A7A] text-sm md:text-base">

                  <img
                    src={checkIcon}
                    alt=""
                    className="w-4 h-4 mt-1"
                  />

                  {item}

                </li>

              ))}

            </ul>

            {/* Button */}
            {/* Opens Explore with the cinematic intro (utils/exploreIntro.js) */}
            <button onClick={() => { requestExploreIntro(); navigate("/explore"); }} className="bg-[#0160B5] hover:bg-[#144c8f] text-[#FFFFFF] px-6 py-3 rounded-lg text-sm md:text-base flex items-center gap-2 transition">

              {t("start_exploring")}
             <img
              src={startIcon}
              alt="Start Icon"
              className="w-1 h-2 inline-block mt-1" // adjust size as needed
            />

            </button>

          </div>

          {/* Image */}
          <div className="flex justify-center lg:justify-end">

            <img
              src={whyImg}
              alt=""
              className="max-w-full w-full object-contain"
            />

          </div>

        </div>

        {/* Stats Section */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-16">

          {stats.map((item, index) => (

            <div
              key={index}
              className="bg-white border-2 border-[#F4B740] rounded-xl p-6 flex flex-col items-center text-center shadow-sm"
            >

              <img
                src={item.icon}
                alt=""
                className="w-8 h-8 mb-3"
              />

              <div className="text-xl md:text-2xl font-semibold text-[#1E3A8A]">
                {item.number}
              </div>

              <div className="text-sm text-[#2B2F38]">
                {item.label}
              </div>

            </div>

          ))}

        </div>

      </div>

    </section>
  );
}