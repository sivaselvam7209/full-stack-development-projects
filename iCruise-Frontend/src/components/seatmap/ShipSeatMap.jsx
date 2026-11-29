import { useMemo, useState } from "react";
import { DECK_COPY, buildDecks, deckBlockReason, deckLabel, defaultDeck, seatState } from "./seatMapData";

/**
 * ShipSeatMap — a real spatial seat picker: cabins are laid out inside a
 * ship-hull shape, one tab per deck of this ship (as many as its cabin types
 * name), grouped into zones by cabin type (sized by how many seats that type
 * has) — like a lower/upper-deck bus layout or a cinema seat map, just shaped
 * like a ship.
 *
 * Same `inventory` contract as ShipSeatMap3D (see useMultiInventoryHold) and
 * the same `onSelected(cabin, result)` callback. This is also the fallback
 * when the browser can't run WebGL.
 *
 * deck / onDeckChange: the chosen deck, shared with the 3D view (optional).
 * preferredCabinType: the cabin type chosen earlier — opens on its deck.
 */

const COPY = {
  en: {
    title: "Select your cabin",
    loading: "Loading live seat map…",
    empty: "No cabins are available for this departure.",
    available: "Available",
    selected: "Selected",
    held: "On Hold",
    booked: "Booked",
    reserved: "Reserved for",
    release: "Release selection",
    releaseAll: "Release all selections",
    legend: "Seat status legend",
    progress: "selected",
    complete: "All cabins selected",
    bow: "BOW",
    stern: "STERN",
    deck: "Deck",
    tooMany: (n) => `deselect ${n} to match your passenger count`,
  },
  ar: {
    title: "اختر كابينتك",
    loading: "جارٍ تحميل خريطة المقاعد المباشرة…",
    empty: "لا توجد كابينات متاحة لهذه الرحلة.",
    available: "متاحة",
    selected: "محددة",
    held: "محجوزة مؤقتًا",
    booked: "محجوزة",
    reserved: "محجوزة لك لمدة",
    release: "إلغاء الاختيار",
    releaseAll: "إلغاء كل الاختيارات",
    legend: "دليل حالة المقاعد",
    progress: "تم اختيارها",
    complete: "تم اختيار جميع الكابينات",
    bow: "المقدمة",
    stern: "المؤخرة",
    deck: "السطح",
    tooMany: (n) => `ألغِ اختيار ${n} لتطابق عدد المسافرين`,
  },
};

function formatRemaining(ms) {
  const seconds = Math.max(0, Math.ceil((ms || 0) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ShipSeatMap({ inventory, isAr = false, theme = "light", onSelected, deck, onDeckChange, preferredCabinType }) {
  const text = COPY[isAr ? "ar" : "en"];
  const deckText = DECK_COPY[isAr ? "ar" : "en"];
  const dark = theme === "dark";
  const isMulti = Array.isArray(inventory.holds);
  const allCabins = inventory.availability?.cabins;
  const { decks } = useMemo(() => buildDecks(allCabins), [allCabins]);
  const holds = isMulti ? inventory.holds : inventory.hold ? [inventory.hold] : [];

  // The chosen deck lives in the parent when it passes one (shared with the 3D view)
  const [localDeck, setLocalDeck] = useState(undefined);
  const chosen = onDeckChange ? deck : localDeck;
  const setDeck = onDeckChange || setLocalDeck;
  const [problem, setProblem] = useState(null);

  // One deck is always on show here (no all-decks view): the chosen one, else
  // the deck of the traveler's cabins / chosen cabin type, else the lowest.
  const preferred = chosen && decks.some((d) => d.key === chosen) ? chosen : defaultDeck(decks, holds, preferredCabinType);
  const current = decks.find((d) => d.key === preferred) || decks[0] || null;
  const zones = current?.zones || [];

  const showDeck = (key) => {
    setProblem(null);
    setDeck(key);
  };

  const labelOf = (state) => ({
    available: text.available, selected: text.selected, held: text.held, booked: text.booked,
  })[state];

  const seatClass = (state) => {
    if (state === "selected") return dark
      ? "border-cyan-300 bg-cyan-300 text-slate-950 ring-2 ring-cyan-100"
      : "border-blue-600 bg-blue-600 text-white ring-2 ring-blue-200";
    if (state === "held") return "border-amber-400 bg-amber-100 text-amber-800 opacity-80";
    if (state === "booked") return dark
      ? "border-white/15 bg-white/5 text-white/40"
      : "border-slate-300 bg-slate-200 text-slate-400";
    return dark
      ? "border-white/40 bg-white/10 text-white hover:bg-white/20"
      : "border-slate-300 bg-white text-slate-700 hover:border-blue-500 hover:shadow";
  };

  const pick = async (cabin) => {
    const reason = deckBlockReason(cabin, { activeDeck: current?.key, holds, decks, isAr });
    if (reason) {
      setProblem(reason);
      return;
    }
    setProblem(null);
    try {
      const result = await inventory.select(cabin);
      if (result) onSelected?.(cabin, result);
    } catch (error) {
      if (error?.status === 401) window.location.assign(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
    }
  };

  if (inventory.loading && !inventory.availability) {
    return <div className={`rounded-xl border p-5 text-sm ${dark ? "border-white/20 bg-white/10 text-white/80" : "border-blue-100 bg-white text-slate-500"}`} role="status">{text.loading}</div>;
  }

  return (
    <section className={`rounded-2xl border p-4 sm:p-5 ${dark ? "border-white/20 bg-slate-950/30 text-white" : "border-blue-100 bg-white text-slate-800"}`} dir={isAr ? "rtl" : "ltr"} aria-labelledby="ship-seat-map-title">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 id="ship-seat-map-title" className="text-base sm:text-lg font-bold">{text.title}</h2>
          {isMulti && (
            <p className={`text-xs mt-1 font-semibold ${
              inventory.selectedCount > inventory.requiredCount ? (dark ? "text-amber-300" : "text-amber-600")
              : inventory.isComplete ? (dark ? "text-emerald-300" : "text-emerald-600")
              : (dark ? "text-cyan-100" : "text-blue-700")
            }`}>
              {inventory.selectedCount > inventory.requiredCount
                ? `${inventory.selectedCount}/${inventory.requiredCount} — ${text.tooMany(inventory.selectedCount - inventory.requiredCount)}`
                : inventory.isComplete ? text.complete : `${inventory.selectedCount}/${inventory.requiredCount} ${text.progress}`}
            </p>
          )}
          {((isMulti && inventory.holds.length > 0) || (!isMulti && inventory.hold)) && inventory.remaining !== null && (
            <p className={`text-xs mt-1 ${dark ? "text-cyan-100" : "text-blue-700"}`} role="timer">
              {text.reserved}: <span className="font-mono font-bold">{formatRemaining(inventory.remaining)}</span>
            </p>
          )}
        </div>
        {isMulti ? (
          inventory.holds.length > 0 && (
            <button type="button" onClick={() => { setProblem(null); inventory.releaseAll().catch(() => {}); }}
              className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-semibold ${dark ? "border-white/30 text-white hover:bg-white/10" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
              {text.releaseAll}
            </button>
          )
        ) : (
          inventory.hold && (
            <button type="button" onClick={() => inventory.release().catch(() => {})}
              className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-semibold ${dark ? "border-white/30 text-white hover:bg-white/10" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
              {text.release}
            </button>
          )
        )}
      </div>

      {/* One tab per deck of this ship, lowest first */}
      {decks.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label={text.deck}>
          {decks.map((d) => (
            <button key={d.key} type="button" role="tab" aria-selected={current?.key === d.key}
              onClick={() => showDeck(d.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                current?.key === d.key
                  ? (dark ? "bg-cyan-300 text-slate-950 border-cyan-300" : "bg-blue-600 text-white border-blue-600")
                  : (dark ? "border-white/30 text-white/80 hover:bg-white/10" : "border-slate-300 text-slate-600 hover:bg-slate-50")
              }`}>
              {deckLabel(d.name, isAr)}
            </button>
          ))}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-2 mb-4 text-[11px] sm:text-xs" aria-label={text.legend}>
        {[
          ["available", text.available, dark ? "bg-white border-white/60" : "bg-white border-slate-400"],
          ["selected", text.selected, dark ? "bg-cyan-300 border-cyan-300" : "bg-blue-600 border-blue-600"],
          ["held", text.held, "bg-amber-100 border-amber-400"],
          ["booked", text.booked, "bg-slate-200 border-slate-400"],
        ].map(([key, label, color]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded border ${color}`} />{label}
          </span>
        ))}
      </div>

      {problem && (
        <div className={`mb-4 rounded-lg border px-3 py-2 text-sm flex flex-wrap items-center justify-between gap-2 ${
          dark ? "border-amber-300/40 bg-amber-400/15 text-amber-100" : "border-amber-300 bg-amber-50 text-amber-800"
        }`} role="alert">
          <span>{problem.message}</span>
          <span className="flex flex-wrap gap-2">
            {problem.goTo && problem.goTo !== current?.key && (
              <button type="button" onClick={() => showDeck(problem.goTo)}
                className="rounded-md border border-current px-2.5 py-1 text-xs font-semibold hover:opacity-80">
                {deckText.goTo(deckLabel(decks.find((d) => d.key === problem.goTo)?.name, isAr))}
              </button>
            )}
            {problem.release && (
              <button type="button" onClick={() => { setProblem(null); inventory.releaseAll?.().catch(() => {}); }}
                className="rounded-md border border-current px-2.5 py-1 text-xs font-semibold hover:opacity-80">
                {text.releaseAll}
              </button>
            )}
          </span>
        </div>
      )}
      {inventory.error && <div className={`mb-4 rounded-lg border px-3 py-2 text-sm ${dark ? "border-red-300/40 bg-red-500/20 text-red-100" : "border-red-200 bg-red-50 text-red-700"}`} role="alert">{inventory.error}</div>}
      {!zones.length && !inventory.loading && <p className={dark ? "text-white/70" : "text-slate-500"}>{text.empty}</p>}

      {/* Ship hull — the chosen deck */}
      {zones.length > 0 && (
        <div className="flex items-stretch gap-2">
          <span className={`hidden sm:flex items-center text-[10px] font-bold tracking-wide ${dark ? "text-white/50" : "text-slate-400"}`}
            style={{ writingMode: "vertical-rl" }}>{text.bow}</span>

          <div className={`flex-1 overflow-x-auto rounded-[999px] border-2 ${dark ? "border-white/30" : "border-slate-300"}`}>
            <div className="flex min-w-max">
              {zones.map((zone, zi) => {
                const amenities = zone.amenities || [];
                const availableCount = zone.units.filter((u) => seatState(u) === "available").length;
                return (
                  <div key={zone.type}
                    className={`flex flex-col gap-2 px-4 py-4 ${zi > 0 ? "border-s-2" : ""}`}
                    style={{
                      minWidth: Math.max(180, zone.units.length * 26),
                      backgroundColor: `${zone.color.tint}${dark ? "33" : "59"}`,
                      borderColor: zone.color.tint,
                    }}>
                    <div className="text-center">
                      <div className="text-xs sm:text-sm font-bold" style={{ color: dark ? "#ffffff" : zone.color.text }}>
                        {zone.type}
                      </div>
                      <div className={`text-[11px] ${dark ? "text-white/70" : "text-slate-500"}`}>
                        ${Number(zone.price || 0).toLocaleString()} · {availableCount}/{zone.units.length} {isAr ? text.available : text.available.toLowerCase()}
                      </div>
                      {amenities.length > 0 && (
                        <div className={`text-[10px] mt-0.5 ${dark ? "text-white/50" : "text-slate-400"}`}>{amenities.slice(0, 3).join(" · ")}</div>
                      )}
                    </div>
                    <div
                      className="grid gap-1.5 justify-center"
                      style={{ gridTemplateRows: "repeat(2, minmax(0, 1fr))", gridAutoFlow: "column", gridAutoColumns: "42px" }}
                    >
                      {zone.units.map((cabin) => {
                        const state = seatState(cabin);
                        const canToggleOff = isMulti && state === "selected";
                        const disabled = (state !== "available" && !canToggleOff) || inventory.busyUnitId !== null;
                        const accessible = `${cabin.cabin_code}, ${zone.type}, ${deckLabel(current.name, isAr)}, ${labelOf(state)}`;
                        return (
                          <button key={cabin.inventory_unit_id} type="button" disabled={disabled}
                            aria-label={accessible} aria-pressed={state === "selected"}
                            title={`${cabin.cabin_code}${amenities.length ? " — " + amenities.join(", ") : ""}`}
                            onClick={() => pick(cabin)}
                            className={`h-10 w-[42px] rounded-md border-2 text-[9px] font-bold leading-tight transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed ${seatClass(state)}`}>
                            {inventory.busyUnitId === cabin.inventory_unit_id ? "…" : cabin.cabin_code.replace(/^[A-Z0-9]+-/, "")}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <span className={`hidden sm:flex items-center text-[10px] font-bold tracking-wide ${dark ? "text-white/50" : "text-slate-400"}`}
            style={{ writingMode: "vertical-rl" }}>{text.stern}</span>
        </div>
      )}
    </section>
  );
}
