import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";

import fallbackImage from "../../assets/StartExplore_viewDetails.png";
import leftArrow from "../../assets/feature-left-arrow.png";
import rightArrow from "../../assets/feature-right-arrow.png";
import ImageCarousel from "../../components/ImageCarousel";
import { formatDay, todayIso } from "../../utils/sailingDates";
import { useTranslation } from "react-i18next";

const API = import.meta.env.VITE_API_BASE_URL;
const SWIPE_PX = 40;   // a finger moved at least this far sideways = a swipe

// "Nile Majesty" → "NM" (Arabic: "ن م"): the round badge on each card —
// cruises have no logo
const monogram = (name, isAr) => String(name || "").trim().split(/\s+/).slice(0, 2)
  .map((word) => [...word][0] || "").join(isAr ? " " : "").toUpperCase() || "★";

// Featured cruises: every listed cruise with a sailing still to come (after
// today), the soonest first — each card cycles through that cruise's own photos.
// Arabic: the row runs right to left; phones and tablets can swipe it.
export default function FeatureSection() {

  const [currentIndex, setCurrentIndex] = useState(0);
  const [visibleCards, setVisibleCards] = useState(1);
  const [cruises, setCruises] = useState(null);   // null = loading
  const touchStart = useRef(null);
  const swiped = useRef(false);
  const {t,i18n}=useTranslation();
  const isAr = i18n.language?.startsWith("ar");

  // Arabic convention places the currency symbol after the number.
  const formatPrice = (amount) => {
    const formatted = new Intl.NumberFormat("en-US").format(amount);
    return isAr ? `${formatted}$` : `$${formatted}`;
  };

  useEffect(() => {
    let alive = true;
    fetch(`${API}/traveler/cruises`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (!alive) return;
        const today = todayIso();
        const upcoming = (Array.isArray(list) ? list : [])
          .filter((c) => c.booking_open && c.sailing_start_date && c.sailing_start_date > today)
          .sort((a, b) => a.sailing_start_date.localeCompare(b.sailing_start_date)
            || String(a.title || "").localeCompare(String(b.title || "")));
        setCruises(upcoming);
        setCurrentIndex(0);
      })
      .catch(() => { if (alive) setCruises([]); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
  const handleResize = () => {
    if (window.innerWidth >= 1024) {
      setVisibleCards(3.5);
    } else if (window.innerWidth >= 640) {
      setVisibleCards(2);
    } else {
      setVisibleCards(1);
    }
  };

  handleResize(); // run once on mount

  window.addEventListener("resize", handleResize);

  return () => window.removeEventListener("resize", handleResize);
}, []);

  const count = cruises ? cruises.length : 3;
  const maxIndex = Math.max(0, Math.ceil(count - visibleCards));
  // A wider screen shows more cards: keep the row inside its range
  const shownIndex = Math.min(currentIndex, maxIndex);

  // Nothing coming up: no section (rather than an empty slider)
  if (cruises !== null && cruises.length === 0) return null;

  const nextSlide = () => {
    if (shownIndex < maxIndex) {
      setCurrentIndex(shownIndex + 1);
    }
  };

  const prevSlide = () => {
    if (shownIndex > 0) {
      setCurrentIndex(shownIndex - 1);
    }
  };

  // Swipe: towards the start shows the next cards (left in English, right in Arabic)
  const onTouchStart = (e) => {
    const touch = e.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
    swiped.current = false;
  };
  const onTouchEnd = (e) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(touch.clientY - start.y)) return;
    swiped.current = true;   // a swipe, not a tap: don't open the card
    const towardsStart = isAr ? dx > 0 : dx < 0;
    if (towardsStart) nextSlide();
    else prevSlide();
  };

  // Each card sits in a slot with its own padding — the gap between cards — so a
  // step moves exactly one slot (a gap of flex's own would drift every step),
  // and tablets get a gap too
  const cardWidth = 100 / visibleCards;
  const slotClass = "min-w-full sm:min-w-[50%] lg:min-w-[28.57%] px-2 lg:px-3";
  const cardClass = "bg-white rounded-2xl overflow-hidden";

  return (

    <section className="w-full bg-[#F4F7FB] py-16">

      <div className="max-w-7xl mx-auto px-4 lg:px-20">

        {/* Header */}
        <div className="flex items-center justify-between gap-4 mb-10">

          <div>
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-[#141414]">
              {/* Our Featured Cruise Lines */}
              {t("featured_cruise_lines")}
            </h2>

            <p className="text-[#7A7A7A] text-sm md:text-base mt-2">
              {/* Handpicked voyages with exceptional value and unforgettable experiences */}
              {t("featured_cruise_lines_desc")}
            </p>
          </div>

          {/* Arrows (mirrored in Arabic: "back" points right, "more" points left) */}
          <div className="flex shrink-0 gap-6 bg-white rounded-full p-2">

            <button
              onClick={prevSlide}
              disabled={shownIndex === 0}
              aria-label={t("featured_prev")}
              className="w-4 h-4 flex items-center justify-center disabled:opacity-40"
            >
              <img src={leftArrow} alt="" className="w-3 rtl:-scale-x-100" />
            </button>

            <button
              onClick={nextSlide}
              disabled={shownIndex >= maxIndex}
              aria-label={t("featured_next")}
              className="w-4 h-4 flex items-center justify-center disabled:opacity-40"
            >
              <img src={rightArrow} alt="" className="w-3 rtl:-scale-x-100" />
            </button>

          </div>

        </div>

        {/* Slider */}

<div className="overflow-hidden -mx-2 lg:-mx-3 touch-pan-y" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>

  <div
    className="flex transition-transform duration-500"
    style={{
      // Arabic: the row starts at the right, so later cards come in from the left
      transform: `translateX(${isAr ? "" : "-"}${shownIndex * cardWidth}%)`
    }}
  >

    {cruises === null && Array.from({ length: 3 }, (_, i) => (
      // Loading: the cards' shape, until the cruises arrive
      <div key={i} className={slotClass} aria-hidden="true">
        <div className={`${cardClass} animate-pulse`}>
          <div className="h-[300px] bg-gray-200" />
          <div className="pt-12 pb-6 flex flex-col items-center gap-2">
            <div className="h-4 w-40 rounded bg-gray-200" />
            <div className="h-3 w-52 rounded bg-gray-100" />
          </div>
        </div>
      </div>
    ))}

    {(cruises || []).map((cruise) => {
      const name = (isAr && cruise.title_ar) || cruise.title;
      const amount = Number(String(cruise.price || "").replace(/[^0-9.]/g, ""));
      return (

      <div key={cruise.id} className={slotClass}>
      <Link
        to={`/explore?cruise=${cruise.id}`}
        onClick={(e) => { if (swiped.current) { e.preventDefault(); swiped.current = false; } }}
        draggable={false}
        className={`${cardClass} block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]`}
      >

        {/* Images: the cruise's own photos, a new one every 3 seconds */}
        <div className="relative">

          <ImageCarousel
            images={cruise.images}
            fallback={fallbackImage}
            title={name}
            height="h-[300px]"
            showArrows={false}
            interval={3000}
            dotsClassName="top-3 end-3"
          />

          {/* Badge: the cruise's initials */}
          <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 w-16 h-16 bg-white rounded-full shadow flex items-center justify-center">

            <span className="w-12 h-12 rounded-full bg-gradient-to-br from-[#2563EB] to-[#041F6C] text-white text-base font-bold flex items-center justify-center">
              {monogram(name, isAr && Boolean(cruise.title_ar))}
            </span>

          </div>

        </div>

        {/* Content */}
        <div className="pt-12 pb-6 px-4 text-center">

          <h3 className="text-lg font-semibold text-[#141414] truncate" title={name}>
            {name}
          </h3>

          <p className="flex items-center justify-center gap-1.5 text-xs text-[#2563EB] font-medium mt-1">
            <CalendarDays size={13} aria-hidden="true" />
            {t("featured_sails_on", { date: formatDay(cruise.sailing_start_date, isAr) })}
          </p>

          {amount > 0 && (
            <p className="text-sm text-[#7A7A7A] mt-1">
             {t("starting_from")} <span className="font-semibold">{formatPrice(amount)}</span> {t("per_person")}
            </p>
          )}

        </div>

      </Link>
      </div>

      );
    })}

  </div>

</div>

      </div>

    </section>

  );

}
