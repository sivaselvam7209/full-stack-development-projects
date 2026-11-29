import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./ExploreIntro.css";

/**
 * The cinematic way into Explore: dawn breaks over the sea, an iCruise ship
 * glides into frame, "Explore Cruise Holidays" rises — then the whole scene
 * drops away, the page settles into place and the title lands on the page's
 * own heading ([data-explore-title]).
 *
 * Played when the landing page's Start Exploring button opens Explore
 * (utils/exploreIntro.js, StartExplore.jsx). Skippable — click, Esc, Enter
 * or Space jump straight to the drop. Everything that moves is transform /
 * opacity only (CSS keyframes, ExploreIntro.css), so it stays smooth while
 * the page loads underneath.
 *
 * onDrop: the scene starts dropping (the page plays its arrival)
 * onDone: finished — unmount it
 */
const PLAY_MS = 2800;   // the scene, before it drops by itself
const DROP_MS = 950;    // the drop — matches the CSS (xi-drop, title flight)

// The same sky every time: a seeded sequence, not Math.random
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const STARS = (() => {
  const rand = seeded(11);
  return Array.from({ length: 44 }, () => ({
    left: rand() * 100,
    top: rand() * 46,
    size: 1 + rand() * 1.7,
    delay: -rand() * 4,
    duration: 2.2 + rand() * 2.8,
  }));
})();

// A seamless crest over 2 × 1440 units: the layer is 200 % wide and slides by
// half its width, so the loop never shows a seam
const WAVE_WIDTH = 2880;
function wave(wavelength, amplitude, baseline, height) {
  let crest = `M0 ${baseline}`;
  for (let x = 0; x < WAVE_WIDTH; x += wavelength) {
    crest += ` Q${x + wavelength / 4} ${baseline - amplitude} ${x + wavelength / 2} ${baseline}`;
    crest += ` Q${x + (3 * wavelength) / 4} ${baseline + amplitude} ${x + wavelength} ${baseline}`;
  }
  return { crest, body: `${crest} L${WAVE_WIDTH} ${height} L0 ${height} Z`, height };
}

const WAVES = {
  far: wave(160, 5, 10, 60),
  mid: wave(240, 9, 16, 80),
  near: wave(360, 10, 20, 120),
  front: wave(480, 18, 24, 100),
};

function Wave({ layer }) {
  const { crest, body, height } = WAVES[layer];
  return (
    <div className={`xi-wave xi-wave--${layer}`}>
      <svg viewBox={`0 0 ${WAVE_WIDTH} ${height}`} preserveAspectRatio="none" focusable="false">
        <path className="xi-wave-body" d={body} />
        <path className="xi-wave-foam" d={crest} />
      </svg>
    </div>
  );
}

// ── The ship ────────────────────────────────────────────────────────────────
// Superstructure decks, stern to bow (viewBox 0 0 640 220, waterline ≈ 190)
const DECKS = [
  "M58 124 V100 H560 Q576 100 584 110 L594 124 Z",
  "M82 100 V79 H528 Q543 79 550 88 L558 100 Z",
  "M112 79 V60 H488 Q501 60 507 68 L514 79 Z",
  "M160 60 V44 H436 Q447 44 452 51 L458 60 Z",
  "M362 44 V31 H420 Q430 31 434 37 L438 44 Z",
];

// Cabin windows along each deck's glass band — a few flicker
const WINDOW_ROWS = [
  { y: 106.5, h: 6, from: 74, to: 560 },
  { y: 85.5, h: 5.5, from: 98, to: 524 },
  { y: 66, h: 5, from: 128, to: 484 },
  { y: 49.5, h: 4, from: 176, to: 428 },
];
const WINDOWS = (() => {
  const rand = seeded(29);
  return WINDOW_ROWS.flatMap(({ y, h, from, to }) => {
    const out = [];
    for (let x = from; x <= to - 7; x += 12) {
      const lit = rand();
      out.push({ x, y, h, opacity: lit < 0.18 ? 0.25 : 0.62 + lit * 0.38, flicker: lit > 0.93, delay: -rand() * 3 });
    }
    return out;
  });
})();

const LIFEBOATS = [122, 177, 232, 287, 342, 397, 452, 507];
const PORTHOLES = Array.from({ length: 30 }, (_, i) => 60 + i * 18);

function Ship() {
  return (
    <svg className="xi-ship" viewBox="0 0 640 220" focusable="false">
      <defs>
        <linearGradient id="xi-hull" x1="0" y1="124" x2="0" y2="196" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.42" stopColor="#E9EEF5" />
          <stop offset="0.42" stopColor="#F4B740" />
          <stop offset="0.47" stopColor="#F4B740" />
          <stop offset="0.47" stopColor="#0160B5" />
          <stop offset="0.6" stopColor="#0160B5" />
          <stop offset="0.6" stopColor="#0D2550" />
          <stop offset="1" stopColor="#06132C" />
        </linearGradient>
        <linearGradient id="xi-deck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#D9E1EB" />
        </linearGradient>
        {/* Dawn light from the sun, ahead of the bow */}
        <linearGradient id="xi-rim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFB878" stopOpacity="0" />
          <stop offset="0.62" stopColor="#FFB878" stopOpacity="0" />
          <stop offset="1" stopColor="#FFB878" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id="xi-funnel" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0B74D6" />
          <stop offset="1" stopColor="#023F7D" />
        </linearGradient>
        <radialGradient id="xi-puff">
          <stop offset="0" stopColor="#EEF2F7" stopOpacity="0.75" />
          <stop offset="1" stopColor="#EEF2F7" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="xi-glass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1B3A66" />
          <stop offset="1" stopColor="#0B1D3B" />
        </linearGradient>
      </defs>

      {/* Funnel smoke, drifting aft */}
      <g className="xi-smoke">
        {[0, 1, 2, 3, 4].map((i) => (
          <circle key={i} cx="232" cy="14" r={7 + i * 1.4} fill="url(#xi-puff)" style={{ "--xi-delay": `${-i * 0.52}s` }} />
        ))}
      </g>

      {/* Stern flag */}
      <line x1="26" y1="124" x2="26" y2="99" stroke="#94A3B8" strokeWidth="1.4" />
      <g transform="translate(26 99)">
        <g className="xi-flag">
          <rect width="17" height="3.6" fill="#CE1126" />
          <rect y="3.6" width="17" height="3.6" fill="#FFFFFF" />
          <rect y="7.2" width="17" height="3.6" fill="#111111" />
        </g>
      </g>

      {/* Hull: white topsides, gold line, iCruise blue stripe, navy below */}
      <path d="M20 124 H614 Q624 124 621 132 L598 192 Q596 196 590 196 H40 Q32 196 30 190 L20 132 Q19 124 20 124 Z" fill="url(#xi-hull)" />
      <path d="M20 124 H614 Q624 124 621 132 L598 192 Q596 196 590 196 H40 Q32 196 30 190 L20 132 Q19 124 20 124 Z" fill="url(#xi-rim)" />
      {PORTHOLES.map((x, i) => (
        <circle key={x} cx={x} cy="137" r="2.1" fill={i % 4 === 1 ? "#FFD889" : "#9AAEC6"} />
      ))}
      <text x="472" y="150" className="xi-ship-name">iCRUISE EGYPT</text>

      {/* Superstructure */}
      {DECKS.map((d) => <path key={d} d={d} fill="url(#xi-deck)" />)}
      {DECKS.map((d) => <path key={`rim-${d}`} d={d} fill="url(#xi-rim)" />)}
      <rect x="58" y="99" width="526" height="1.6" fill="#B7C3D3" />
      <rect x="82" y="78" width="470" height="1.4" fill="#B7C3D3" />
      <rect x="112" y="59" width="398" height="1.3" fill="#B7C3D3" />
      <rect x="160" y="43" width="294" height="1.2" fill="#B7C3D3" />

      {/* Glass bands with lit cabins */}
      <rect x="70" y="105" width="500" height="9" rx="2" fill="url(#xi-glass)" />
      <rect x="94" y="84" width="440" height="8" rx="2" fill="url(#xi-glass)" />
      <rect x="124" y="64.5" width="370" height="7.5" rx="2" fill="url(#xi-glass)" />
      <rect x="172" y="48" width="262" height="6.5" rx="1.5" fill="url(#xi-glass)" />
      {WINDOWS.map((w) => (
        <rect
          key={`${w.x}-${w.y}`}
          x={w.x}
          y={w.y}
          width="7"
          height={w.h - 1.5}
          rx="1"
          fill="#FFD889"
          opacity={w.opacity}
          className={w.flicker ? "xi-win-flicker" : undefined}
          style={w.flicker ? { "--xi-delay": `${w.delay}s` } : undefined}
        />
      ))}
      {/* Bridge windows */}
      <path d="M368 34.5 H424 L428.5 40.5 H368 Z" fill="#0E1F3D" />

      {/* Lifeboats */}
      {LIFEBOATS.map((x) => (
        <g key={x}>
          <rect x={x} y="115.5" width="25" height="7" rx="3.5" fill="#F97316" />
          <rect x={x} y="119.5" width="25" height="3" rx="1.5" fill="#C2410C" />
        </g>
      ))}

      {/* Funnel — iCruise blue with the gold band */}
      <path d="M196 60 L204 24 Q205 18 211 18 H251 Q257 18 258 24 L262 60 Z" fill="url(#xi-funnel)" />
      <path d="M200.5 37 H259.5 L260.8 43 H199.2 Z" fill="#F4B740" />
      <path d="M204 24 Q205 18 211 18 H251 Q257 18 258 24 Z" fill="#0B1220" />
      <circle cx="231" cy="51" r="4.2" fill="#FFFFFF" opacity="0.92" />
      <path d="M227.6 51.6 Q229.3 49.4 231 51.6 T234.4 51.6" stroke="#0160B5" strokeWidth="1.1" fill="none" />

      {/* Mast, radar and the masthead light */}
      <line x1="398" y1="31" x2="398" y2="8" stroke="#CBD5E1" strokeWidth="1.6" />
      <line x1="390" y1="14" x2="406" y2="14" stroke="#CBD5E1" strokeWidth="1.3" />
      <circle cx="414" cy="27" r="4.6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="0.8" />
      <circle className="xi-masthead" cx="398" cy="7" r="1.9" fill="#FDE68A" />

      {/* Bow wave */}
      <path className="xi-bow-foam" d="M582 183 Q598 179 609 170 Q606 180 599 187 Q590 189 582 187 Z" fill="#FFFFFF" />
    </svg>
  );
}

function Wake() {
  return (
    <svg className="xi-wake" viewBox="0 0 600 40" preserveAspectRatio="none" focusable="false">
      <defs>
        <linearGradient id="xi-wake-fade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.38" />
        </linearGradient>
      </defs>
      <path d="M600 14 Q320 15 0 22 L0 24 Q320 30 600 30 Z" fill="url(#xi-wake-fade)" />
      <path className="xi-wake-line" d="M600 16 Q330 15 20 23" />
      <path className="xi-wake-line xi-wake-line--slow" d="M600 27 Q330 29 40 25" />
    </svg>
  );
}

// ── The intro ───────────────────────────────────────────────────────────────
export default function ExploreIntro({ onDrop, onDone }) {
  const { t, i18n } = useTranslation();
  const [phase, setPhase] = useState("play");   // play → drop
  const [flight, setFlight] = useState(null);   // the title's landing on the page heading
  const titleRef = useRef(null);
  const skipRef = useRef(null);
  const landingRef = useRef(null);              // the page heading, hidden while the title flies in
  const timers = useRef([]);
  const dropped = useRef(false);
  // The latest callbacks, for the timers (they outlive a render)
  const callbacks = useRef({ onDrop, onDone });
  useLayoutEffect(() => {
    callbacks.current = { onDrop, onDone };
  });

  const later = useCallback((fn, ms) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  const finish = useCallback(() => {
    if (landingRef.current) landingRef.current.style.visibility = "";
    landingRef.current = null;
    callbacks.current.onDone?.();
  }, []);

  // The drop: the scene falls away, the title flies onto the page heading
  const drop = useCallback(() => {
    if (dropped.current) return;
    dropped.current = true;
    timers.current.forEach(clearTimeout);
    timers.current = [];

    const title = titleRef.current;
    const landing = document.querySelector("[data-explore-title]");
    if (title && landing) {
      const from = title.getBoundingClientRect();
      const to = landing.getBoundingClientRect();
      const toStyle = getComputedStyle(landing);
      const toSize = parseFloat(toStyle.fontSize);
      const fromSize = parseFloat(getComputedStyle(title).fontSize);
      // Land only on a one-line heading that's on screen (else just fade out)
      const oneLine = to.height > 0 && to.height < toSize * 1.9;
      if (from.width > 0 && to.width > 0 && oneLine && to.top >= 0 && to.bottom <= window.innerHeight) {
        const dx = to.left + to.width / 2 - (from.left + from.width / 2);
        const dy = to.top + to.height / 2 - (from.top + from.height / 2);
        setFlight({ transform: `translate3d(${dx}px, ${dy}px, 0) scale(${toSize / fromSize})`, color: toStyle.color });
        landing.style.visibility = "hidden";
        landingRef.current = landing;
      }
    }
    setPhase("drop");
    callbacks.current.onDrop?.();
    later(finish, DROP_MS + 40);
  }, [finish, later]);

  // Open on the top of the page, hold the page still, and run the timeline
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    window.scrollTo(0, 0);

    // One line, whatever the language and screen: shrink the title to fit
    const title = titleRef.current;
    if (title) {
      const room = window.innerWidth - 40;
      if (title.scrollWidth > room) {
        title.style.fontSize = `${(parseFloat(getComputedStyle(title).fontSize) * room) / title.scrollWidth}px`;
      }
    }
    skipRef.current?.focus({ preventScroll: true });

    // A background tab doesn't run the animations — don't make it wait
    if (document.visibilityState === "hidden") later(drop, 0);
    else later(drop, PLAY_MS);

    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      root.style.overflow = previousOverflow;
      if (landingRef.current) landingRef.current.style.visibility = "";
    };
  }, [drop, later]);

  // Esc, Enter or Space: straight to the drop
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        drop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drop]);

  const words = String(t("se_holiday_title")).split(/\s+/).filter(Boolean);

  return (
    <div
      className={`xi-root ${phase === "drop" ? "is-dropping" : ""}`}
      dir={i18n.language === "ar" ? "rtl" : "ltr"}
      onClick={drop}
    >
      <div className="xi-world" aria-hidden="true">
        <div className="xi-camera">
          <div className="xi-sky" />
          <div className="xi-stars">
            {STARS.map((s, i) => (
              <span
                key={i}
                style={{
                  left: `${s.left}%`,
                  top: `${s.top}%`,
                  width: s.size,
                  height: s.size,
                  animationDelay: `${s.delay}s`,
                  animationDuration: `${s.duration}s`,
                }}
              />
            ))}
          </div>
          <div className="xi-night" />
          <div className="xi-rays" />
          <div className="xi-sun-anchor">
            <div className="xi-sun" />
          </div>
          <div className="xi-cloud xi-cloud--1" />
          <div className="xi-cloud xi-cloud--2" />
          <div className="xi-cloud xi-cloud--3" />
          <div className="xi-birds">
            {[0, 1, 2].map((i) => (
              <div key={i} className={`xi-bird xi-bird--${i + 1}`}>
                <svg viewBox="0 0 24 10" focusable="false">
                  <path d="M1 7 Q6 1 12 6 Q18 1 23 7" />
                </svg>
              </div>
            ))}
          </div>

          <div className="xi-sea">
            <div className="xi-sea-warmth" />
            <div className="xi-glitter" />
            <Wave layer="far" />
            <Wave layer="mid" />
          </div>

          <div className="xi-ship-lane">
            <div className="xi-ship-track">
              <Wake />
              <div className="xi-ship-bob">
                <Ship />
              </div>
            </div>
          </div>

          <Wave layer="near" />
          <Wave layer="front" />
        </div>
        <div className="xi-vignette" />
        <div className="xi-grain" />
        <div className="xi-flash" />
      </div>

      <div className="xi-titles">
        <p className="xi-kicker" aria-hidden="true">
          <span className="xi-kicker-line" />
          iCruise Egypt
          <span className="xi-kicker-line" />
        </p>
        <h2
          ref={titleRef}
          className={`xi-title font-poppins ${flight ? "is-flying" : ""}`}
          style={flight || undefined}
        >
          {words.map((word, i) => (
            <Fragment key={`${word}-${i}`}>
              {i > 0 && " "}
              <span className="xi-word">
                <span style={{ "--xi-i": i }}>{word}</span>
              </span>
            </Fragment>
          ))}
        </h2>
        <span className="xi-line" aria-hidden="true" />
        <p className="xi-tagline">{t("xi_tagline")}</p>
      </div>

      <div className="xi-bar xi-bar--top" aria-hidden="true" />
      <div className="xi-bar xi-bar--bottom" aria-hidden="true" />

      <button
        ref={skipRef}
        type="button"
        className="xi-skip"
        onClick={(event) => {
          event.stopPropagation();
          drop();
        }}
      >
        {t("xi_skip")}
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M5 3l5 5-5 5" />
        </svg>
      </button>
    </div>
  );
}
