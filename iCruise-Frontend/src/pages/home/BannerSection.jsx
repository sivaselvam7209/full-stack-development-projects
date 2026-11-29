import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

import aiIcon from "../../assets/ai-icon.png";
import whatsappIcon from "../../assets/whatsapp.png";
import chatbotIcon from "../../assets/chatbot.png";
import { useTranslation } from "react-i18next";
import SeshatModal from "../seshatAI/SeshatModal";

// Served by the backend's existing /uploads static mount — resolve just the
// origin from VITE_API_BASE_URL (same pattern used for cruise images) so this
// works whether the API base includes a trailing /api or not.
const resolveOrigin = () => {
  try {
    return new URL(import.meta.env.VITE_API_BASE_URL || "").origin;
  } catch {
    return "";
  }
};
const HERO_VIDEOS = [
  `${resolveOrigin()}/uploads/video/110247-688187444.mp4`,
  `${resolveOrigin()}/uploads/video/21528-318978038.mp4`,
  `${resolveOrigin()}/uploads/video/4386-178708063.mp4`,
];

// Cruise liner that sails across the hero heading. Drawn here rather than taken
// from an icon set so the silhouette reads as a liner (raked bow, tiered decks,
// funnel) at small sizes. Every part inherits currentColor, so the colour cycle
// on the track recolours the whole ship.
function CruiseShipIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 72 40" fill="none" className={className} aria-hidden="true">
      {/* hull — raked bow at the front (right), squared stern */}
      <path d="M6 24h56l-7 10a3 3 0 0 1-2.4 1.2H14.6A3 3 0 0 1 12.2 34z" fill="currentColor" />
      {/* main deck house */}
      <path d="M17 13h30v11H17z" fill="currentColor" opacity="0.85" />
      {/* bridge / upper deck */}
      <path d="M24 6h15v7H24z" fill="currentColor" opacity="0.7" />
      {/* funnel, raked back */}
      <path d="M42 1h6l1.5 5H42z" fill="currentColor" opacity="0.9" />
      {/* window rows, punched out of the decks */}
      <g fill="#fff" opacity="0.55">
        <rect x="20" y="17" width="3" height="3" rx="0.6" />
        <rect x="26" y="17" width="3" height="3" rx="0.6" />
        <rect x="32" y="17" width="3" height="3" rx="0.6" />
        <rect x="38" y="17" width="3" height="3" rx="0.6" />
        <rect x="27" y="9" width="3" height="2.5" rx="0.6" />
        <rect x="33" y="9" width="3" height="2.5" rx="0.6" />
      </g>
    </svg>
  );
}

export default function BannerSection() {

  const location = useLocation();
  const [chatOpen, setChatOpen] = useState(false);
  const [videoIndex, setVideoIndex] = useState(0);
  const videoRef = useRef(null);

  // Cycle to the next hero video once the current one finishes, looping back
  // to the first after the last — keeps both videos rotating continuously.
  const handleVideoEnded = () => {
    setVideoIndex((i) => (i + 1) % HERO_VIDEOS.length);
  };

  // autoPlay only reliably (re)kicks in on first mount across browsers — when
  // the src swaps to the next video we explicitly reload + play it.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.load();
    v.play().catch(() => {});
  }, [videoIndex]);

  // Auto-open SeShat if there's a pending booking (user just logged in)
  useEffect(() => {
    const pending = sessionStorage.getItem("seshat_pending_booking");
    if (pending) {
      const timer = setTimeout(() => setChatOpen(true), 200);
      return () => clearTimeout(timer);
    }
  }, []);

  // Auto-open SeShat when navigated from StartExplore "Chat with SeShat" button
  useEffect(() => {
    if (location.state?.openSeShat) {
      const timer = setTimeout(() => setChatOpen(true), 300);
      return () => clearTimeout(timer);
    }
  }, [location.state]);

  // Resume an in-progress booking that was paused when the countdown
  // expired and the user had to log back in. Dispatch resume-booking
  // for all persisted phases — App.jsx handles the actual restoration.
  useEffect(() => {
    const saved = sessionStorage.getItem("active_booking");
    if (!saved) return;
    try {
      JSON.parse(saved); // validate JSON
      window.dispatchEvent(new Event("resume-booking"));
    } catch {
      sessionStorage.removeItem("active_booking");
    }
  }, []);

  const {t,i18n}=useTranslation();

  return (
    <section className="relative w-full min-h-[600px] md:min-h-[720px] flex items-center justify-center text-center text-white px-4 overflow-hidden">

      {/* Full-screen rotating hero video background */}
      <video
        ref={videoRef}
        key={HERO_VIDEOS[videoIndex]}
        autoPlay
        muted
        playsInline
        onEnded={handleVideoEnded}
        className="absolute inset-0 w-full h-full object-cover"
      >
        <source src={HERO_VIDEOS[videoIndex]} type="video/mp4" />
      </video>
      <div
        className="absolute inset-0"
        style={{ background: "linear-gradient(rgba(0,60,120,0.25), rgba(0,60,120,0.35))" }}
      />

      <div className="relative z-10 max-w-5xl mx-auto w-full">

        {/* AI Badge */}
        <div className="flex justify-center mb-4 md:mb-6">
          <div className="flex items-center gap-2 bg-[#2EC4B6] px-3 md:px-4 py-2 rounded-lg text-xs md:text-sm">
            <img src={aiIcon} alt="" className="w-4 h-4" />
            {t("ai_marketplace")}
          </div>
        </div>

        {/* Heading — a ship sails across the middle of the letters, behind the
            text so the wording stays crisp, changing colour on each crossing. */}
        {/* w-fit hugs the wording, so the ship sails only across the letters —
            in at the "D", out at the final "e" — never into the empty margins. */}
        <div className="relative w-fit mx-auto mb-4 md:mb-6">
          <h1 className="relative z-0 text-3xl md:text-5xl lg:text-6xl font-semibold leading-[1.15] text-[#FFFFFF] [text-shadow:0_2px_10px_rgba(0,0,0,0.45)]">
            {t("discover_cruise")}
          </h1>

          {/* Sails ON TOP of the wording — the drop shadow keeps the hull
              readable where it crosses the white letters. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          >
            <div className="hero-ship-track hero-ship-glow absolute top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              <span className="hero-ship-wake h-[3px] w-8 md:w-14 rounded-full opacity-80" />
              <span className="hero-ship-bob inline-flex">
                <CruiseShipIcon className="w-7 h-7 md:w-11 md:h-11" />
              </span>
            </div>
          </div>
        </div>

        {/* Subtitle — the shadow keeps it readable over the bright parts of the
            video (on phones it sits right on the ship) */}
        <p className="text-sm md:text-base font-medium sm:font-normal mb-6 md:mb-10 max-w-3xl mx-auto text-[#FFFFFF] [text-shadow:0_1px_4px_rgba(0,0,0,0.7)]">
          {/* Experience the Nile & Red Sea with AI-powered personalization,
          real-time booking, and seamless travel planning. */}
          {t("banner_subtitle")}
        </p>

        {/* WhatsApp + SeShat — right under the subtitle, so they're always in
            view with the heading (pinned to the hero's bottom edge they fell
            below the fold on shorter screens). Mouse: name in a tooltip on
            hover. Phones and tablets (no hover): name under the icon, fading in
            and out (hero-fab-label in index.css). Nudged a little below the
            subtitle (top-*: moves only the icons, not the centred heading). */}
        <div className="relative top-2.5 md:top-4 flex items-end justify-center gap-5 md:gap-6">

          {/* WhatsApp */}
          <div className="relative group flex flex-col items-center">
            <span className="hero-fab-tip pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/80 px-2.5 py-1 text-xs font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              {t("whatsapp_chat")}
            </span>
            <button
              onClick={() => window.open("https://wa.me/201143637341", "_blank")}
              aria-label={t("whatsapp_chat")}
              className="p-3.5 md:p-4 rounded-xl shadow-lg cursor-pointer"
            >
              <img src={whatsappIcon} alt="" className="w-8 md:w-12 h-8 md:h-12" />
            </button>
            <span aria-hidden="true" className="hero-fab-label mt-1 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] md:text-xs font-semibold text-white shadow">
              {t("whatsapp_chat")}
            </span>
          </div>

          {/* Chatbot / SeShat */}
          <div className="relative group flex flex-col items-center">
            <span className="hero-fab-tip pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/80 px-2.5 py-1 text-xs font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              {t("ask_seshat")}
            </span>
            <button
              onClick={() => setChatOpen((prev) => !prev)}
              aria-label={t("ask_seshat")}
              className="p-3.5 md:p-4 rounded-xl shadow-lg cursor-pointer"
            >
              <img src={chatbotIcon} alt="" className="w-7 md:w-12 h-7 md:h-12" />
            </button>
            <span aria-hidden="true" className="hero-fab-label mt-1 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] md:text-xs font-semibold text-white shadow">
              {t("chat_title")}
            </span>
          </div>

        </div>

      </div>

      {/* SeShat Modal */}
      {chatOpen && <SeshatModal onClose={() => setChatOpen(false)} />}

    </section>

  );
}