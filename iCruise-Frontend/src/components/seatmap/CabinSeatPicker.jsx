import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, Maximize2, Minimize2 } from "lucide-react";
import ShipSeatMap from "./ShipSeatMap";
import { deckLabel, seatState } from "./seatMapData";

// three.js is large — only downloaded when a cruise actually has a seat map
const ShipSeatMap3D = lazy(() => import("./ShipSeatMap3D"));

const LABELS = {
  en: {
    view3d: "3D Ship View",
    view2d: "Deck Plan",
    loading: "Loading 3D ship view…",
    fullScreen: "Full screen",
    exitFullScreen: "Exit full screen",
    fullTitle: "Choose your cabins",
    openedFull: "The ship map is open in full screen.",
    showHere: "Show it here",
    progress: (selected, total) => `${selected} of ${total} cabins selected`,
    switchTitle: "This seat is in a different cabin",
    yourCabin: "Your cabin",
    thisSeat: "This seat",
    perPerson: "per person",
    switchQuestion: (type) => `Continue with the ${type} cabin? Your booking and its price will change to ${type}.`,
    switchContinue: (type) => `Continue with ${type}`,
    switchBack: (type) => `Back to ${type}`,
  },
  ar: {
    view3d: "عرض ثلاثي الأبعاد",
    view2d: "مخطط السطح",
    loading: "جارٍ تحميل العرض ثلاثي الأبعاد…",
    fullScreen: "ملء الشاشة",
    exitFullScreen: "الخروج من ملء الشاشة",
    fullTitle: "اختر كبائنك",
    openedFull: "خريطة السفينة مفتوحة في وضع ملء الشاشة.",
    showHere: "اعرضها هنا",
    progress: (selected, total) => `تم اختيار ${selected} من ${total} كبائن`,
    switchTitle: "هذا المقعد في كابينة مختلفة",
    yourCabin: "كابينتك",
    thisSeat: "هذا المقعد",
    perPerson: "للشخص",
    switchQuestion: (type) => `هل تريد المتابعة بكابينة ${type}؟ سيتغير حجزك وسعره إلى ${type}.`,
    switchContinue: (type) => `المتابعة مع ${type}`,
    switchBack: (type) => `العودة إلى ${type}`,
  },
};

function webglAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
  } catch {
    return false;
  }
}

// If the 3D scene can't start (WebGL blocked, context lost, chunk failed to
// load) the traveler still gets the flat deck plan instead of a broken page.
class SceneBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Cabin seat picker for the booking flows: the 3D ship view with a switch to
 * the flat deck plan. Renders nothing for cruises that have no seat inventory.
 *
 * The map can be opened full page and closed again at any time; both views
 * work on the same `inventory`, so cabins picked in one are picked in the
 * other. Only one map is drawn at a time (one WebGL context).
 *
 * Cabins are picked deck by deck; the chosen deck is kept here, so it stays
 * the same between the 3D view, the deck plan and the full-page view.
 *
 * A seat in another cabin type than the one chosen earlier asks first: carry
 * on with that cabin (the booking and its price follow) or go back to the
 * chosen cabin's deck.
 *
 * inventory: the object returned by useMultiInventoryHold
 * onSelected(cabin, result): called after a cabin was picked or un-picked
 * preferredCabinType: the cabin type chosen earlier (Cabins tab / SeShat step
 *   1) — the map opens on that type's deck
 * onCabinTypeChange(type, cabin): the traveler chose to continue with another
 *   cabin type
 */
export default function CabinSeatPicker({
  inventory, isAr = false, theme = "light", onSelected, preferredCabinType, onCabinTypeChange,
}) {
  const [can3d] = useState(webglAvailable);
  const [view, setView] = useState(can3d ? "3d" : "2d");
  const [fullPage, setFullPage] = useState(false);
  // undefined = not chosen yet (the maps open on a sensible deck), null = all decks (3D)
  const [deck, setDeck] = useState(undefined);
  const openButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const backButtonRef = useRef(null);
  // A seat of another cabin type waiting for the traveler's answer: { cabin, resolve }
  const [switchAsk, setSwitchAsk] = useState(null);
  const text = LABELS[isAr ? "ar" : "en"];
  const dark = theme === "dark";
  const showFullPage = fullPage && Boolean(inventory?.hasInventory);

  const closeFullPage = useCallback(() => {
    setFullPage(false);
    // Back on the inline map's toggle, where the traveler left off
    requestAnimationFrame(() => openButtonRef.current?.focus());
  }, []);

  // While full page: Esc closes it and the page underneath does not scroll
  useEffect(() => {
    if (!showFullPage) return undefined;
    const onKey = (event) => {
      // Esc answers the cabin question first (see below), not the full page
      if (event.key !== "Escape" || document.querySelector("[data-cabin-switch]")) return;
      event.stopPropagation();
      closeFullPage();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey, true);
    closeButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [showFullPage, closeFullPage]);

  // Esc on the cabin question = keep the chosen cabin
  useEffect(() => {
    if (!switchAsk) return undefined;
    backButtonRef.current?.focus();
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      backButtonRef.current?.click();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [switchAsk]);

  if (!inventory?.hasInventory) return null;

  const isMulti = Array.isArray(inventory.holds);
  const cabins = inventory.availability?.cabins || [];
  const sameType = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  const typeInfo = (type) => cabins.find((c) => sameType(c.cabin_type, type)) || null;
  // Only a cabin type this cruise actually has counts as "chosen earlier"
  const chosen = preferredCabinType && typeInfo(preferredCabinType) ? typeInfo(preferredCabinType) : null;

  // The maps pick seats through this: a seat of another cabin type than the
  // chosen one waits for the traveler's answer (un-picking never asks)
  const guardedInventory = {
    ...inventory,
    select: (cabin) => {
      if (!chosen || seatState(cabin) === "selected" || sameType(cabin.cabin_type, chosen.cabin_type)) {
        return inventory.select(cabin);
      }
      return new Promise((resolve) => setSwitchAsk({ cabin, resolve }));
    },
  };
  const continueWithSeat = () => {
    const { cabin, resolve } = switchAsk;
    setSwitchAsk(null);
    onCabinTypeChange?.(cabin.cabin_type, cabin);
    resolve(inventory.select(cabin));
  };
  const backToChosen = () => {
    switchAsk?.resolve(null);
    setSwitchAsk(null);
    if (chosen?.deck) setDeck(chosen.deck);
  };
  const money = (value) => `$${Number(value || 0).toLocaleString()}`;

  const deckProps = { deck, onDeckChange: setDeck, preferredCabinType };
  const flat = <ShipSeatMap inventory={guardedInventory} isAr={isAr} theme={theme} onSelected={onSelected} {...deckProps} />;

  const tabs = can3d && (
    <div
      className={`inline-flex rounded-lg p-0.5 text-xs font-semibold ${dark ? "bg-white/15" : "bg-slate-100"}`}
      role="tablist"
    >
      {[["3d", text.view3d], ["2d", text.view2d]].map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={view === key}
          onClick={() => setView(key)}
          className={`px-3 py-1.5 rounded-md transition ${
            view === key
              ? dark ? "bg-white text-[#1E3A8A] shadow-sm" : "bg-white text-[#2563EB] shadow-sm"
              : dark ? "text-white/80 hover:text-white" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const map = view === "3d" && can3d ? (
    <SceneBoundary fallback={flat}>
      <Suspense
        fallback={
          <div
            className={`rounded-xl border p-5 text-sm ${
              dark ? "border-white/20 bg-white/10 text-white/80" : "border-blue-100 bg-white text-slate-500"
            }`}
            role="status"
          >
            {text.loading}
          </div>
        }
      >
        <ShipSeatMap3D inventory={guardedInventory} isAr={isAr} theme={theme} onSelected={onSelected} fullPage={showFullPage} {...deckProps} />
      </Suspense>
    </SceneBoundary>
  ) : flat;

  const progress = isMulti ? text.progress(inventory.selectedCount, inventory.requiredCount) : null;

  // Above the inline map, the full-page map and the SeShat popups
  const switchDialog = switchAsk && chosen && createPortal(
    <div
      data-cabin-switch=""
      className="fixed inset-0 z-[1080] flex items-center justify-center bg-black/50 px-4 font-sans"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="cabin-switch-title"
      dir={isAr ? "rtl" : "ltr"}
    >
      <div className="bg-white text-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6">
        <span className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mb-3">
          <ArrowLeftRight size={20} className="text-amber-600" aria-hidden="true" />
        </span>
        <h2 id="cabin-switch-title" className="text-lg font-bold mb-3">{text.switchTitle}</h2>
        <dl className="rounded-xl border border-slate-200 divide-y divide-slate-200 text-sm">
          <div className="flex gap-3 px-4 py-3">
            <dt className="w-24 shrink-0 text-slate-500">{text.yourCabin}</dt>
            <dd className="min-w-0">
              <span className="font-semibold">{chosen.cabin_type}</span>
              <span className="block text-xs text-slate-500">
                {money(chosen.price)} {text.perPerson} · {deckLabel(chosen.deck_name, isAr)}
              </span>
            </dd>
          </div>
          <div className="flex gap-3 px-4 py-3 bg-amber-50/60">
            <dt className="w-24 shrink-0 text-slate-500">{text.thisSeat}</dt>
            <dd className="min-w-0">
              <span className="font-semibold">{switchAsk.cabin.cabin_type}</span>
              <span className="text-slate-500"> · {switchAsk.cabin.cabin_code}</span>
              <span className="block text-xs text-slate-500">
                {money(switchAsk.cabin.price)} {text.perPerson} · {deckLabel(switchAsk.cabin.deck_name, isAr)}
              </span>
            </dd>
          </div>
        </dl>
        <p className="text-sm text-slate-600 mt-3">{text.switchQuestion(switchAsk.cabin.cabin_type)}</p>
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            ref={backButtonRef}
            type="button"
            onClick={backToChosen}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {text.switchBack(chosen.cabin_type)}
          </button>
          <button
            type="button"
            onClick={continueWithSeat}
            className="rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white"
          >
            {text.switchContinue(switchAsk.cabin.cabin_type)}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );

  if (showFullPage) {
    return (
      <div dir={isAr ? "rtl" : "ltr"}>
        {/* Stand-in where the map was, so the page doesn't jump */}
        <div
          className={`rounded-xl border p-4 text-sm flex flex-wrap items-center justify-between gap-3 ${
            dark ? "border-white/20 bg-white/10 text-white/85" : "border-blue-100 bg-white text-slate-600"
          }`}
        >
          <span>
            {text.openedFull}
            {progress && <span className="font-semibold"> {progress}</span>}
          </span>
          <button
            type="button"
            onClick={closeFullPage}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              dark ? "border-white/30 text-white hover:bg-white/10" : "border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Minimize2 size={14} aria-hidden="true" /> {text.showHere}
          </button>
        </div>

        {createPortal(
          <div
            className="fixed inset-0 z-[1050] flex flex-col font-sans"
            style={{ background: dark ? "linear-gradient(to bottom, #0b1220, #142033)" : "#F7F9FC" }}
            role="dialog"
            aria-modal="true"
            aria-label={text.fullTitle}
            dir={isAr ? "rtl" : "ltr"}
          >
            <div
              className={`shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b shadow-sm ${
                dark ? "border-white/15 text-white" : "border-slate-200 bg-white text-slate-800"
              }`}
            >
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold">{text.fullTitle}</h2>
                {progress && (
                  <p
                    className={`text-xs font-semibold ${
                      inventory.isComplete
                        ? dark ? "text-emerald-300" : "text-emerald-600"
                        : dark ? "text-cyan-100" : "text-blue-700"
                    }`}
                    aria-live="polite"
                  >
                    {progress}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {tabs}
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeFullPage}
                  className="inline-flex items-center gap-1.5 min-h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white shadow-sm"
                >
                  <Minimize2 size={14} aria-hidden="true" /> {text.exitFullScreen}
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              <div className="max-w-7xl mx-auto">{map}</div>
            </div>
          </div>,
          document.body
        )}
        {switchDialog}
      </div>
    );
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-center justify-end gap-2 mb-2">
        {tabs}
        <button
          ref={openButtonRef}
          type="button"
          onClick={() => setFullPage(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            dark ? "bg-white/15 text-white hover:bg-white/25" : "bg-slate-100 text-slate-600 hover:text-slate-800 hover:bg-slate-200"
          }`}
        >
          <Maximize2 size={14} aria-hidden="true" /> {text.fullScreen}
        </button>
      </div>
      {map}
      {switchDialog}
    </div>
  );
}
