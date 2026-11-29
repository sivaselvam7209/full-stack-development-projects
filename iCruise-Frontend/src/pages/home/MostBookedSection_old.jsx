import lakeNasserImg from "../../assets/nasser-img.png";
import dahabiyaImg from "../../assets/dahabiya-img.png";
import nileCruiseImg from "../../assets/nile-img.png";
import keralaImg from "../../assets/nebyt-img.png";

import leftArrow from "../../assets/feature-left-arrow.png";
import rightArrow from "../../assets/feature-right-arrow.png";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import ImageCarousel from "../../components/ImageCarousel";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const API  = BASE.replace(/\/+$/, "");

// A stored *_ar value is only trustworthy if it actually contains Arabic script —
// a failed translation silently writes the English text back into the _ar column.
const hasArabicText = (value) => /[؀-ۿ]/.test(String(value || ""));

export default function Mostbookedsection() {
  const { t, i18n } = useTranslation();
  const [liveCruises, setLiveCruises] = useState([]);
  const isAr = i18n.language?.startsWith("ar");

  // Slot images/titles used before the API answers, and as the per-slot fallback
  // for a cruise that was listed without any photo.
  const fallbacks = [
    { image: lakeNasserImg, titleKey: "mostBookedSection.cruises.lakeNasser" },
    { image: dahabiyaImg,   titleKey: "mostBookedSection.cruises.dahabiya" },
    { image: nileCruiseImg, titleKey: "mostBookedSection.cruises.nile" },
    { image: keralaImg,     titleKey: "mostBookedSection.cruises.dahabiya" },
  ];

  // Ranked by COMPLETED bookings on the backend (pending/cancelled never count).
  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/cruises/most-booked?limit=4`, {
      headers: { "Accept-Language": isAr ? "ar" : "en" },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && Array.isArray(d)) setLiveCruises(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isAr]);

  // Merge live data onto the four designed slots; any slot the API can't fill
  // keeps its original artwork so the showcase grid never renders half-empty.
  const cards = fallbacks.map((slot, i) => {
    const live = liveCruises[i];
    const arName = isAr && hasArabicText(live?.name_ar) ? live.name_ar : null;
    return {
      key: live?.id ?? `slot-${i}`,
      // Every photo the cruise was listed with — ImageCarousel rotates through
      // them on a 5s timer and falls back to the slot artwork when empty.
      images: live?.images?.length ? live.images : [],
      fallbackImage: slot.image,
      title: live ? (arName || live.name) : t(slot.titleKey),
      price: live ? live.price_per_person : 1800,
    };
  });

  const priceLine = (price) =>
    price == null ? null : t("mostBookedSection.price", { price });

  return (
    <section className="w-full bg-[#F4F7FB] py-16">

      <div className="max-w-7xl mx-auto px-4 lg:px-20">

        {/* Heading */}
        <div className="flex items-center justify-between mb-10">

          <div>
            <h2 className="text-3xl md:text-4xl font-bold text-[#141414]">
              {/* Most-booked Cruise Destinations */}
              {t("mostBookedSection.title")}
            </h2>

            <p className="text-[#7A7A7A] mt-2 text-sm md:text-base">
              {/* Handpicked voyages with exceptional value and unforgettable experiences */}
              {t("mostBookedSection.subtitle")}
            </p>
          </div>

           {/* Arrows */}
                    <div className="flex gap-6 bg-white rounded-full p-2">

                      <button
                        onClick={() => scroll("left")}
                        className="w-4 h-4 flex items-center justify-center"
                      >
                        <img src={leftArrow} alt="" className="w-3" />
                      </button>

                      <button
                        onClick={() => scroll("right")}
                        className="w-4 h-4 flex items-center justify-center"
                      >
                        <img src={rightArrow} alt="" className="w-3" />
                      </button>

                    </div>

        </div>


        {/* MAIN GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* LEFT LARGE CARD */}
          <div className="lg:row-span-2 lg:h-[670px] bg-[#FDFDFD] rounded-2xl overflow-hidden shadow-sm group cursor-pointer flex flex-col">

            <div className="flex-1 overflow-hidden">
              <ImageCarousel
                images={cards[0].images}
                fallback={cards[0].fallbackImage}
                title={cards[0].title}
                /* Fixed height on phones (the card has no set height there, so a
                   percentage one would collapse); fills the tall card from lg up. */
                height="h-[300px] lg:h-full"
                showArrows={false}
              />
            </div>

            <div className="p-5">
              <h3 className="font-bold text-[#141414] text-center">
                {cards[0].title}
              </h3>

              {priceLine(cards[0].price) && (
                <p className="text-sm text-[#7A7A7A] text-center">
                  {priceLine(cards[0].price)}
                </p>
              )}
            </div>

          </div>


          {/* RIGHT SIDE */}
          <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">

            {/* small card */}
            {cards.slice(1,3).map((item) => (

              <div
                key={item.key}
                className="bg-[#FDFDFD] rounded-2xl overflow-hidden shadow-sm group cursor-pointer"
              >

                <div className="overflow-hidden">
                  <ImageCarousel
                    images={item.images}
                    fallback={item.fallbackImage}
                    title={item.title}
                    height="h-[180px]"
                    showArrows={false}
                  />
                </div>

                <div className="p-4">
                  <h3 className="font-bold text-[#141414] text-center">
                    {item.title}
                  </h3>

                  {priceLine(item.price) && (
                    <p className="text-sm text-[#7A7A7A] mt-1 text-center">
                      {priceLine(item.price)}
                    </p>
                  )}
                </div>

              </div>

            ))}

            {/* WIDE CARD */}
            <div className="col-span-1 lg:col-span-2 bg-[#FDFDFD] rounded-2xl overflow-hidden shadow-sm group cursor-pointer">
              <div className="overflow-hidden">
                <ImageCarousel
                  images={cards[3].images}
                  fallback={cards[3].fallbackImage}
                  title={cards[3].title}
                  height="h-[300px]"
                  showArrows={false}
                />
              </div>

              <div className="p-4">
                <h3 className="font-bold text-[#141414] text-center">
                  {cards[3].title}
                </h3>

                {priceLine(cards[3].price) && (
                  <p className="text-sm text-[#7A7A7A] mt-1 text-center">
                    {priceLine(cards[3].price)}
                  </p>
                )}
              </div>

            </div>

          </div>

        </div>

      </div>

    </section>
  );
}
