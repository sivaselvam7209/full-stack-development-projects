import { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, Billboard } from "@react-three/drei";
import { CanvasTexture, LinearFilter, MOUSE, SRGBColorSpace, TOUCH } from "three";
import { RoundedBoxGeometry } from "three-stdlib";
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus } from "lucide-react";
import { DECK_COPY, buildDecks, deckBlockReason, deckLabel, defaultDeck, seatState } from "./seatMapData";

/**
 * ShipSeatMap3D — orbitable 3D cruise ship with every deck of this cruise
 * stacked bottom → top: as many decks as its cabin types name (3, 4, 10…),
 * the upper ones a little shorter like a real ship's superstructure. Cabins
 * are seat pads on their deck, coloured by cabin type and live status.
 * Same `inventory` contract as ShipSeatMap (2D).
 *
 * Cabins are picked deck by deck: choose a deck (the buttons above the ship
 * or its sign beside the hull) and only that deck is shown and selectable.
 * Clicking a cabin in the all-decks view — or on another deck than the cabins
 * already selected — explains why it can't be picked.
 *
 * deck / onDeckChange: the chosen deck, shared with the 2D plan (optional;
 *   null = all decks). preferredCabinType opens on that cabin type's deck.
 *
 * Big ships stay readable: every deck gets as much length (and as many rows,
 * up to 12) as its cabins need, so a pad never shrinks below a tappable size
 * — 40 cabins or 2,000. A chosen deck opens in a close view of one section:
 * drag along the deck (swipe on phones), pinch / scroll to zoom, or use the
 * zoom, section and whole-deck buttons and the strip under the ship. Cabin
 * codes are drawn only for the pads on screen.
 */

const COPY = {
  en: {
    title: "Select your cabin — 3D Ship View",
    loading: "Loading live seat map…",
    empty: "No cabins are available for this departure.",
    available: "Available", selected: "Selected", held: "On Hold", booked: "Booked",
    reserved: "Reserved for", release: "Release selection", releaseAll: "Release all selections",
    progress: "selected", complete: "All cabins selected",
    hint: "Drag to move along the deck · Pinch or scroll to zoom · Tap a cabin to select · Right-drag to tilt",
    overviewHint: "Drag to rotate · Scroll to zoom · Choose a deck to select its cabins",
    allDecks: "All Decks", viewDeck: "Deck",
    seats: "seats",
    tooMany: (n) => `deselect ${n} to match your passenger count`,
    zoomIn: "Zoom in", zoomOut: "Zoom out", prev: "Previous section", next: "Next section",
    wholeDeck: "Whole deck", section: (n, m) => `Section ${n} of ${m}`, strip: "Move along the deck",
  },
  ar: {
    title: "اختر كابينتك — عرض السفينة ثلاثي الأبعاد",
    loading: "جارٍ تحميل خريطة المقاعد المباشرة…",
    empty: "لا توجد كابينات متاحة لهذه الرحلة.",
    available: "متاحة", selected: "محددة", held: "محجوزة مؤقتًا", booked: "محجوزة",
    reserved: "محجوزة لك لمدة", release: "إلغاء الاختيار", releaseAll: "إلغاء كل الاختيارات",
    progress: "تم اختيارها", complete: "تم اختيار جميع الكابينات",
    hint: "اسحب للتنقل على السطح · قرّب بإصبعين أو بالعجلة · انقر على الكابينة للاختيار",
    overviewHint: "اسحب للتدوير · مرر للتكبير · اختر سطحًا لاختيار كبائنه",
    allDecks: "كل الأسطح", viewDeck: "السطح",
    seats: "مقعدًا",
    tooMany: (n) => `ألغِ اختيار ${n} لتطابق عدد المسافرين`,
    zoomIn: "تكبير", zoomOut: "تصغير", prev: "القسم السابق", next: "القسم التالي",
    wholeDeck: "السطح كاملًا", section: (n, m) => `القسم ${n} من ${m}`, strip: "التنقل على السطح",
  },
};

const STATUS_OVERRIDE = {
  selected: "#2563eb",
  held: "#f59e0b",
  booked: "#64748b",
};

const HULL_COLOR = "#f4f6f9";
const HULL_SIDE = "#dde4ec";

const PLATE_LEN = 26;          // shortest a ship gets; each deck above is a little shorter
const PLATE_WID = 6.4;
const AISLE_W = 0.55;
const DECK_GAP = 3;
// Every pad keeps this size however many cabins a deck has — the deck grows
// instead. The pitch leaves a clear gap round every pad (about a third of a pad
// along the ship, half a pad across), so even a 2,000-cabin deck reads cabin
// by cabin when you zoom in.
const PITCH_X = 1.75;          // one column of pads along the ship
const ROW_PITCH = 1.5;         // one row of pads across it
const PAD_D = 0.95;

// Rows of pads either side of the aisle: more cabins, more rows (2 → 16 in
// all — a cabin type can hold 2,000 seats, so a deck can hold several thousand)
const rowsPerSideFor = (total) =>
  total <= 40 ? 1 : total <= 160 ? 2 : total <= 480 ? 3 : total <= 960 ? 4 : total <= 1500 ? 5
    : total <= 2500 ? 6 : total <= 4000 ? 7 : 8;

/** The room a deck's cabins need at full pad size. */
function deckNeeds(deck) {
  const rowsPerSide = rowsPerSideFor(deck.total);
  const rows = rowsPerSide * 2;
  const cols = deck.zones.reduce((sum, zone) => sum + Math.ceil(zone.units.length / rows), 0) || 1;
  return { rowsPerSide, rows, cols, len: cols * PITCH_X + 2.4, wid: rows * ROW_PITCH + AISLE_W + 0.9 };
}

/** The ship's length and width: long and wide enough for its fullest deck. */
function shipDims(decks) {
  const count = decks.length;
  const taper = Math.min(1, 6 / Math.max(count - 1, 1));
  let len = PLATE_LEN;
  let wid = PLATE_WID;
  decks.forEach((deck, i) => {
    const need = deckNeeds(deck);
    len = Math.max(len, need.len + i * taper);
    wid = Math.max(wid, need.wid);
  });
  return { len, wid, taper };
}

// Deck i of n, centred on the origin so any number of decks frames the same way
const deckY = (index, count) => (index - (count - 1) / 2) * DECK_GAP;
const plateLength = (index, dims) => dims.len - index * dims.taper;
// A lowish side-on view, so every deck of the stack reads as its own level
const overviewCamera = (count) => [24 + count * 1.5, 9 + count * 2.4, 26 + count * 1.6];
// One deck, close: straight on from the near side and fairly high, so the
// deck runs across the screen and pads aren't foreshortened
const CLOSE_CAMERA = [0, 13, 8];
// One deck on a tall, narrow canvas (phones): from high above the stern, so
// the deck runs up the screen and its cabins get the screen's height
const PHONE_SOLO_CAMERA = [-9, 25, 0.8];
const PORTRAIT = 0.8; // canvas width / height below this counts as a phone
const FOV = 38;

/**
 * How much of a deck the close view shows at once: `span` along the ship and
 * `zHalf` either side of the aisle — the whole deck when it's small; on a big
 * deck about 12 / 8 / 6 columns (desktop / tablet / phone) and the rows
 * nearest the aisle, so every pad is large enough to read and tap. The rest
 * is a drag away.
 */
function closeWindow(aspect, plateLen, wid) {
  const phone = aspect < PORTRAIT;
  const tablet = aspect < 1.25;
  const cols = phone ? 6 : tablet ? 8 : 12;
  const span = cols * PITCH_X + 1;
  return {
    // a deck only a little longer than that is shown whole
    span: plateLen <= span * 1.35 ? plateLen : span,
    zHalf: Math.min(wid / 2, phone ? 4 : tablet ? 5 : 5.8),
  };
}

// Where the camera goes: the usual angle and distance, moved further back when
// the canvas is too narrow for it (phones, tablets) — just far enough that the
// whole ship, or the stretch of the chosen deck on show (`span`), fits on screen.
function frameView(count, soloIndex, aspect, dims, span, zHalf = dims.wid / 2) {
  const solo = soloIndex >= 0;
  const phone = solo && aspect < PORTRAIT;
  const targetY = solo ? deckY(soloIndex, count) : 0;
  const offset = phone ? PHONE_SOLO_CAMERA : solo ? CLOSE_CAMERA : overviewCamera(count);
  const base = Math.hypot(...offset);
  // What has to fit, relative to the orbit target: that stretch of the deck,
  // or the whole stack from stern sign to bow tip and hull to funnel
  const len = solo ? span : dims.len;
  const box = solo
    ? [[-len / 2 + 0.3, len / 2 - 0.3], [0, 0.5], [-zHalf, zHalf]]
    : [
        [-len / 2 - 4, len / 2 + 2.9],
        [deckY(0, count) - 0.5, deckY(count - 1, count) + 1.9],
        [-dims.wid / 2 - 0.7, dims.wid / 2 + 0.7],
      ];
  // Camera axes: back (target → camera), and right / up on screen
  const back = offset.map((c) => c / base);
  const flat = Math.hypot(back[0], back[2]);
  const right = [back[2] / flat, 0, -back[0] / flat];
  const up = [right[2] * back[1], right[0] * back[2] - right[2] * back[0], -right[0] * back[1]];
  const tanV = Math.tan((FOV / 2) * (Math.PI / 180));
  const tanH = tanV * aspect;
  let fit = 0;
  for (const x of box[0]) for (const y of box[1]) for (const z of box[2]) {
    const dot = (axis) => axis[0] * x + axis[1] * y + axis[2] * z;
    const depth = dot(back);
    fit = Math.max(fit, depth + Math.abs(dot(right)) / tanH, depth + Math.abs(dot(up)) / tanV);
  }
  // The close view may come nearer than the usual angle; the overview never does
  const distance = Math.max(solo ? 4 : base, fit * 1.04);
  return {
    position: back.map((c, i) => c * distance + (i === 1 ? targetY : 0)),
    back,
    distance,
    targetY,
    zoom: Math.max(1, distance / base), // how much further back than the usual view
    // Cabin codes turned to read level on screen from the phone angle
    labelTurn: phone ? Math.atan2(back[0], back[2]) : 0,
  };
}

function formatRemaining(ms) {
  const s = Math.max(0, Math.ceil((ms || 0) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

// Simple status glyph rendered on top of each pad
function statusGlyph(state) {
  if (state === "selected") return "✓";
  if (state === "held") return "⏱";
  if (state === "booked") return "✕";
  return ""; // available → no glyph, keeps pad clean
}

// ── Pad labels ───────────────────────────────────────────────────────────────
// Drawn with the browser's own font onto a small canvas and used as a texture.
// (drei's <Text> downloads its font — and every glyph the font lacks, like the
// status marks — from a public CDN at runtime; when that CDN is slow or blocked
// the whole scene stays suspended and the map is blank. This needs no network.)
const LABEL_FONT = "Poppins, 'Segoe UI', 'Segoe UI Symbol', Arial, sans-serif";
const LABEL_PX = 64;
const labelCache = new Map();

function labelTexture(lines, color) {
  const key = `${lines.join("/")}|${color}`;
  let entry = labelCache.get(key);
  if (!entry) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const font = `700 ${LABEL_PX}px ${LABEL_FONT}`;
    ctx.font = font;
    const pad = 10;
    const lineH = Math.round(LABEL_PX * 1.12);
    const width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + pad * 2;
    canvas.width = Math.max(8, width);
    canvas.height = lineH * lines.length + pad * 2;
    ctx.font = font;                       // resizing the canvas resets its state
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#ffffff";           // thin white outline keeps it readable on any pad colour
    ctx.fillStyle = color;
    lines.forEach((line, i) => {
      const y = pad + lineH * i + lineH / 2;
      ctx.strokeText(line, canvas.width / 2, y);
      ctx.fillText(line, canvas.width / 2, y);
    });
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
    entry = { texture, aspect: canvas.width / canvas.height, lines: lines.length };
    labelCache.set(key, entry);
  }
  return entry;
}

/**
 * Flat text lying on top of a pad. `size` is the height of one line of text;
 * `turn` rotates it on the pad (radians, 0 = reading along the ship).
 */
function PadLabel({ lines, size, color, maxWidth, position, turn = 0 }) {
  // One texture per line ("SUI-" / "001"): a 2,000-cabin deck reuses a few
  // hundred small textures instead of making one per cabin
  const entries = lines.map((line) => labelTexture([line], color));
  const widest = Math.max(...entries.map((entry) => entry.aspect)) * size * 1.12;
  const height = size * 1.12 * (maxWidth && widest > maxWidth ? maxWidth / widest : 1);
  // Lines stack along the label's own "up" on the pad
  const upX = -Math.sin(turn);
  const upZ = -Math.cos(turn);
  return entries.map((entry, i) => {
    const offset = ((entries.length - 1) / 2 - i) * height;
    return (
      <mesh key={i} position={[position[0] + upX * offset, position[1], position[2] + upZ * offset]}
        rotation={[-Math.PI / 2, 0, turn]} raycast={() => null} renderOrder={2}>
        <planeGeometry args={[height * entry.aspect, height]} />
        <meshBasicMaterial map={entry.texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    );
  });
}

// Pads of one size share one rounded-box geometry (a deck may have 2,000)
const padGeometries = new Map();
function padGeometry(w, d) {
  const key = `${w.toFixed(3)}x${d.toFixed(3)}`;
  if (!padGeometries.has(key)) padGeometries.set(key, new RoundedBoxGeometry(w, 0.16, d, 3, 0.06));
  return padGeometries.get(key);
}

// ── Signs (deck buttons, zone labels, hover tooltip) ─────────────────────────
// Rounded boxes with text, drawn on a canvas and shown on a plane that always
// faces the camera. drei's <Html> was used before, but it mounts real DOM
// nodes onto the canvas; when the map left the page (e.g. going on to the
// review step) those nodes were removed after their container was already
// gone, which threw a DOM "removeChild" error.
const SIGN_PX = 40;
const signCache = new Map();

function signTexture(lines, { fg, bg, border }) {
  const key = `${lines.join("/")}|${fg}|${bg}|${border || ""}`;
  let entry = signCache.get(key);
  if (!entry) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const fonts = lines.map((_, i) => `${i === 0 ? 700 : 500} ${SIGN_PX}px ${LABEL_FONT}`);
    const widths = lines.map((line, i) => { ctx.font = fonts[i]; return ctx.measureText(line).width; });
    const padX = 22;
    const padY = 14;
    const lineH = Math.round(SIGN_PX * 1.25);
    canvas.width = Math.ceil(Math.max(...widths)) + padX * 2;
    canvas.height = lineH * lines.length + padY * 2;
    const r = 16;
    ctx.beginPath();
    ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 4, r);
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = border;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, i) => {
      ctx.font = fonts[i];
      ctx.fillText(line, canvas.width / 2, padY + lineH * i + lineH / 2);
    });
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
    entry = { texture, aspect: canvas.width / canvas.height };
    signCache.set(key, entry);
  }
  return entry;
}

/** Camera-facing label. `height` is in scene units; clickable when onClick is given. */
function Sign({ lines, position, height = 0.55, fg = "#ffffff", bg = "rgba(15,23,42,0.95)", border, onClick }) {
  const [hovered, setHovered] = useState(false);
  const { texture, aspect } = signTexture(lines, { fg, bg, border });
  return (
    <Billboard position={position}>
      <mesh
        renderOrder={5}
        scale={hovered ? 1.06 : 1}
        raycast={onClick ? undefined : () => null}
        onClick={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}
        onPointerOver={onClick ? (e) => { e.stopPropagation(); setHovered(true); document.body.style.cursor = "pointer"; } : undefined}
        onPointerOut={onClick ? () => { setHovered(false); document.body.style.cursor = "auto"; } : undefined}
      >
        <planeGeometry args={[height * aspect, height]} />
        <meshBasicMaterial map={texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </Billboard>
  );
}

// "SUI-001" → ["SUI-", "001"]: the code reads on two lines across the narrow pad
function codeLines(code) {
  const cut = String(code || "").lastIndexOf("-");
  return cut > 0 && cut < code.length - 1 ? [code.slice(0, cut + 1), code.slice(cut + 1)] : [String(code || "")];
}

/**
 * A single clickable cabin "seat pad" on the deck surface.
 * showLabel: draw its code / status (only pads on screen do on a big deck);
 * shadows: off on very big decks, where they'd only cost frame rate.
 */
const CabinPad = memo(function CabinPad({
  cabin, tint, deckName, x, z, w, d, disabled, soloed, onActivate, isAr, text, labelTurn = 0, showLabel = true, shadows = true,
}) {
  const [hovered, setHovered] = useState(false);
  const state = seatState(cabin);
  const color = STATUS_OVERRIDE[state] || tint;
  // The deck plate is a 0.22-tall box centred on the deck's origin (top
  // surface at +0.11): rest the 0.16-tall pad on it, lift it on hover.
  const restY = 0.11 + 0.08;
  const lift = restY + (hovered && !disabled ? 0.16 : 0);
  const scale = hovered && !disabled ? 1.06 : 1;
  const fontSize = soloed ? 0.32 : 0.22;
  const glyphSize = soloed ? 0.42 : 0.3;
  const glyph = statusGlyph(state);
  // The labels' own "up" on the pad (−z unless turned), how far the pad
  // reaches that way, and how wide it is across the text
  const upX = -Math.sin(labelTurn);
  const upZ = -Math.cos(labelTurn);
  const cos = Math.abs(Math.cos(labelTurn));
  const sin = Math.abs(Math.sin(labelTurn));
  const along = cos * d + sin * w;
  const across = cos * w + sin * d;

  return (
    <group position={[x, lift, z]} scale={[scale, 1, scale]}>
      <mesh
        geometry={padGeometry(w, d)}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (!disabled) {
            setHovered(true);
            document.body.style.cursor = "pointer";
          }
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onActivate(cabin);
        }}
        castShadow={shadows}
        receiveShadow={shadows}
      >
        <meshStandardMaterial
          color={color}
          emissive={state === "selected" ? "#1d4ed8" : state === "held" ? "#b45309" : "#000000"}
          emissiveIntensity={state === "selected" || state === "held" ? 0.55 : 0}
          roughness={0.55}
          metalness={0.05}
          transparent={state === "booked"}
          opacity={state === "booked" ? 0.55 : 1}
        />
      </mesh>

      {/* Cabin code on top */}
      {showLabel && (
        <PadLabel
          lines={codeLines(cabin.cabin_code)}
          size={fontSize}
          color="#0f172a"
          maxWidth={across * 0.94}
          position={glyph ? [upX * along * 0.12, 0.1, upZ * along * 0.12] : [0, 0.1, 0]}
          turn={labelTurn}
        />
      )}

      {/* Status glyph — only when there's a state to show */}
      {showLabel && glyph && (
        <PadLabel
          lines={[glyph]}
          size={glyphSize}
          color={state === "booked" ? "#b91c1c" : state === "held" ? "#78350f" : "#1e3a8a"}
          position={[-upX * along * 0.3, 0.115, -upZ * along * 0.3]}
          turn={labelTurn}
        />
      )}

      {hovered && !disabled && (
        <Sign
          position={[0, 1.25, 0]}
          height={soloed ? 1.3 : 1.05}
          lines={[
            cabin.cabin_code,
            cabin.cabin_type || "",
            deckName,
            `$${Number(cabin.price || 0).toLocaleString()}`,
            (isAr ? text[state] : String(text[state] || state).toUpperCase()) || state,
          ]}
        />
      )}
    </group>
  );
});

/**
 * Where every cabin of a deck goes: one zone per cabin type along the ship
 * (wide in proportion to its cabins), cabins in rows either side of the aisle
 * — 1 row per side for a small deck, up to 6 for a 2,000-cabin one. The deck
 * is long enough (shipDims) that a pad never gets narrower than its pitch.
 */
function deckLayout(deck, plateLen) {
  const { rowsPerSide, rows, cols: totalCols } = deckNeeds(deck);
  const padD = rowsPerSide === 1 ? 1.05 : PAD_D;
  // Row centres: outward from the aisle on both sides
  const rowZ = [];
  for (let r = rowsPerSide - 1; r >= 0; r--) rowZ.push(-(AISLE_W / 2 + 0.15 + padD / 2 + r * ROW_PITCH));
  for (let r = 0; r < rowsPerSide; r++) rowZ.push(AISLE_W / 2 + 0.15 + padD / 2 + r * ROW_PITCH);
  const usable = plateLen - 2.4;

  let cursorX = -plateLen / 2 + 1.2;
  const pads = [];
  const strips = [];
  deck.zones.forEach((zone) => {
    const cols = Math.ceil(zone.units.length / rows);
    const width = usable * (cols / totalCols);
    const colW = width / Math.max(cols, 1);
    const padW = Math.min(colW * 0.68, 1.15);
    zone.units.forEach((cabin, idx) => {
      pads.push({
        cabin,
        tint: zone.color.tint,
        x: cursorX + Math.floor(idx / rows) * colW + colW / 2,
        z: rowZ[idx % rows],
        w: padW,
        d: padD,
        // How much bigger a pad may get when its deck is shown on its own —
        // never so big that the gap between pads closes
        soloW: Math.min(1.35, (colW * 0.8) / padW),
        soloD: rowsPerSide === 1 ? 1.35 : Math.min(1.2, (ROW_PITCH * 0.78) / padD),
      });
    });
    strips.push({ startX: cursorX, width, zone });
    cursorX += width;
  });
  return { pads, strips };
}

// Pads drawn with their codes in the overview (every deck at once): beyond
// this they're too small to read there and would only cost frame rate
const OVERVIEW_LABELS_UP_TO = 160;
// Above this many cabins on screen, pads skip shadows
const SHADOWS_UP_TO = 400;
// In the close view a long zone repeats its "type · price" sign this often
const ZONE_SIGN_EVERY = 22;

function DeckHull({
  deck, index, count, y, dims, isAr, text, visible, soloed, showZoneLabels, busyUnitId, onActivate, onToggleSolo,
  labelTurn, labelWindow, overviewLabels,
}) {
  const plateLen = plateLength(index, dims);
  const plateWid = dims.wid;
  const { pads, strips } = useMemo(() => deckLayout(deck, plateLen), [deck, plateLen]);
  const isTop = index === count - 1;
  const hasBoats = count === 1 || index === count - 2;
  const name = deckLabel(deck.name, isAr);

  return (
    <group position={[0, y, 0]} visible={visible}>
      {/* Deck name sign beside the stern (click = show only this deck). Only
          for decks on screen — a hidden deck's sign must not catch clicks. */}
      {visible && (
        <Sign
          position={[-plateLen / 2 - 2.2, 0.4, 0]}
          height={0.7}
          lines={[name]}
          bg={soloed ? "#2563eb" : "rgba(30,41,59,0.95)"}
          border={soloed ? "#93c5fd" : undefined}
          onClick={() => onToggleSolo(deck.key)}
        />
      )}

      {/* Deck plate */}
      <mesh receiveShadow>
        <boxGeometry args={[plateLen, 0.22, plateWid]} />
        <meshStandardMaterial color="#eef2f7" roughness={0.85} metalness={0.02} />
      </mesh>

      {/* Aisle */}
      <mesh position={[0, 0.115, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[plateLen - 0.8, AISLE_W]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.9} />
      </mesh>

      {/* Cabin-type zones on the floor */}
      {strips.map((s) => (
        <mesh key={s.zone.type} position={[s.startX + s.width / 2, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[Math.max(0.1, s.width - 0.05), plateWid - 0.3]} />
          <meshStandardMaterial color={s.zone.color.tint} transparent opacity={0.22} />
        </mesh>
      ))}

      {/* Zone labels: cabin type · price — repeated along a long zone in the
          close view, so one is always near the section on screen */}
      {visible && showZoneLabels && strips.flatMap((s) => {
        const repeats = soloed ? Math.max(1, Math.round(s.width / ZONE_SIGN_EVERY)) : 1;
        return Array.from({ length: repeats }, (_, k) => (
          <Sign
            key={`lbl-${s.zone.type}-${k}`}
            position={[s.startX + (s.width * (k + 0.5)) / repeats, 1.5, 0]}
            height={0.55}
            lines={[`${s.zone.type} · $${Number(s.zone.price || 0).toLocaleString()}`]}
            fg={s.zone.color.text}
            bg="rgba(255,255,255,0.96)"
            border="#e2e8f0"
          />
        ));
      })}

      {/* Hull side skirt */}
      <mesh position={[0, -0.22, 0]}>
        <boxGeometry args={[plateLen + 0.4, 0.24, plateWid + 0.4]} />
        <meshStandardMaterial color={HULL_SIDE} roughness={0.7} metalness={0.05} />
      </mesh>

      {/* Bow taper */}
      <mesh position={[plateLen / 2 + 1.4, -0.1, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[plateWid / 2 + 0.2, 3.0, 4]} />
        <meshStandardMaterial color={HULL_COLOR} roughness={0.6} />
      </mesh>

      {/* Stern taper */}
      <mesh position={[-plateLen / 2 - 1.0, -0.1, 0]} rotation={[0, 0, Math.PI / 2]}>
        <coneGeometry args={[plateWid / 2 + 0.2, 2.0, 4]} />
        <meshStandardMaterial color={HULL_COLOR} roughness={0.6} />
      </mesh>

      {/* Lifeboats along the deck below the top one */}
      {hasBoats && (
        <group>
          {[-1, 1].map((side) => (
            <group key={side} position={[0, 0.05, side * (plateWid / 2 + 0.5)]}>
              {Array.from({ length: 7 }).map((_, i) => (
                <mesh key={i} position={[-plateLen * 0.31 + i * (plateLen * 0.1), 0, 0]}>
                  <capsuleGeometry args={[0.14, 0.55, 4, 8]} />
                  <meshStandardMaterial color="#f97316" roughness={0.5} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      )}

      {/* Funnel (stern) and bridge (bow) on the top deck — both outside the
          cabin area, so they never cover a cabin */}
      {isTop && (
        <>
          <group position={[-plateLen / 2 + 0.5, 0.3, 0]}>
            <mesh position={[0, 0.7, 0]}>
              <cylinderGeometry args={[0.34, 0.42, 1.4, 20]} />
              <meshStandardMaterial color="#e11d48" />
            </mesh>
            <mesh position={[0, 1.42, 0]}>
              <cylinderGeometry args={[0.44, 0.44, 0.14, 20]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
          </group>
          <mesh position={[plateLen / 2 - 0.5, 0.56, 0]}>
            <boxGeometry args={[0.9, 0.9, plateWid * 0.85]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
          </mesh>
        </>
      )}

      {/* Cabin pads — left out of the tree entirely (not just hidden) when
          another deck is shown on its own: a hidden mesh still catches the
          pointer, so a deck right above or below would steal hovers/clicks. */}
      {visible && pads.map((p) => {
        const state = seatState(p.cabin);
        const canToggleOff = state === "selected";
        const disabled = (state !== "available" && !canToggleOff) || busyUnitId !== null;
        // Codes only where they can be read: near the section on screen in the
        // close view; in the overview, only while the ship is small
        const showLabel = soloed
          ? !labelWindow || Math.abs(p.x - labelWindow.x) <= labelWindow.half + 1.5
          : overviewLabels;
        return (
          <CabinPad
            key={p.cabin.inventory_unit_id}
            cabin={p.cabin}
            tint={p.tint}
            deckName={name}
            x={p.x}
            z={p.z}
            w={soloed ? p.w * p.soloW : p.w}
            d={soloed ? p.d * p.soloD : p.d}
            disabled={disabled}
            soloed={soloed}
            onActivate={onActivate}
            isAr={isAr}
            text={text}
            labelTurn={labelTurn}
            showLabel={showLabel}
            shadows={pads.length <= SHADOWS_UP_TO}
          />
        );
      })}
    </group>
  );
}

// Mouse / touch roles. The overview orbits the ship; the close view moves
// along the deck (drag / one-finger swipe), zooms (wheel / pinch) and still
// tilts (right-drag / two fingers).
const ORBIT_MOUSE = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
const ORBIT_TOUCH = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
const CLOSE_MOUSE = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
const CLOSE_TOUCH = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };

/**
 * Places the camera when a deck is shown on its own / all decks come back /
 * the canvas changes shape, without remounting the canvas. In the close view
 * it also keeps the view on the deck while the traveler drags along it,
 * reports which stretch is on screen (onWindow: { x, half }) and gives the
 * zoom / section / whole-deck buttons their moves (apiRef).
 */
function CameraRig({ view, fullView, startX, plate, apiRef, onWindow }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const [px, py, pz] = view.position;
  const { targetY } = view;
  const plateLen = plate?.len ?? 0;
  const plateWid = plate?.wid ?? 0;

  useEffect(() => {
    camera.position.set(px + startX, py, pz);
    if (controls) {
      controls.target.set(startX, targetY, 0);
      controls.update();
    } else {
      camera.lookAt(startX, targetY, 0);
    }
  }, [px, py, pz, startX, targetY, camera, controls]);

  useEffect(() => {
    if (!controls) return undefined;
    let frame = 0;
    const report = () => {
      frame = 0;
      const target = controls.target;
      const distance = camera.position.distanceTo(target);
      // How much deck length is on screen: across the screen, or up it on a
      // phone (where the deck runs up the screen)
      const aspect = width / Math.max(height, 1);
      const half = distance * Math.tan(((FOV / 2) * Math.PI) / 180) * (aspect < PORTRAIT ? 1 : aspect) * 0.95;
      onWindow?.({ x: Math.round(target.x), half: Math.max(1, Math.round(half)) });
    };
    const onChange = () => {
      if (plateLen) {
        // Stay over the deck: the target can't leave it, the camera follows
        const target = controls.target;
        const maxX = Math.max(0, plateLen / 2 - 1);
        const x = Math.min(maxX, Math.max(-maxX, target.x));
        const z = Math.min(plateWid / 2, Math.max(-plateWid / 2, target.z));
        const dx = x - target.x;
        const dy = targetY - target.y;
        const dz = z - target.z;
        if (dx || dy || dz) {
          target.set(x, targetY, z);
          camera.position.set(camera.position.x + dx, camera.position.y + dy, camera.position.z + dz);
        }
      }
      if (!frame) frame = requestAnimationFrame(report);
    };
    controls.addEventListener("change", onChange);
    onChange();
    return () => {
      controls.removeEventListener("change", onChange);
      cancelAnimationFrame(frame);
    };
  }, [controls, camera, plateLen, plateWid, targetY, width, height, onWindow]);

  useEffect(() => {
    if (!apiRef) return undefined;
    const moveTo = (x) => {
      if (!controls) return;
      const dx = x - controls.target.x;
      controls.target.x += dx;
      camera.position.x += dx;
      controls.update();
    };
    apiRef.current = {
      zoom(factor) {          // < 1 comes closer
        if (!controls) return;
        const offset = camera.position.clone().sub(controls.target);
        offset.setLength(Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * factor)));
        camera.position.copy(controls.target).add(offset);
        controls.update();
      },
      moveTo,
      moveBy: (dx) => controls && moveTo(controls.target.x + dx),
      wholeDeck() {
        if (!controls) return;
        controls.target.set(0, targetY, 0);
        camera.position.set(...fullView.position);
        controls.update();
      },
    };
    return () => { apiRef.current = null; };
  }, [apiRef, controls, camera, targetY, fullView]);
  return null;
}

function Scene({
  decks, dims, isAr, onActivate, busyUnitId, text, dark, soloDeck, onToggleSolo, focusUnitIds, preferredType,
  apiRef, onWindow, labelWindow,
}) {
  const count = decks.length;
  const soloIndex = decks.findIndex((d) => d.key === soloDeck);
  const solo = soloIndex >= 0;
  const soloY = solo ? deckY(soloIndex, count) : null;
  // Canvas shape, rounded so the camera doesn't move on tiny resizes
  const aspect = useThree((s) => Math.round((s.size.width / Math.max(s.size.height, 1)) * 50) / 50);
  const plateLen = solo ? plateLength(soloIndex, dims) : dims.len;
  const { span, zHalf } = solo ? closeWindow(aspect, plateLen, dims.wid) : { span: dims.len, zHalf: dims.wid / 2 };
  const view = useMemo(
    () => frameView(count, soloIndex, aspect, dims, span, zHalf),
    [count, soloIndex, aspect, dims, span, zHalf],
  );
  const fullView = useMemo(
    () => (solo ? frameView(count, soloIndex, aspect, dims, plateLen) : view),
    [solo, count, soloIndex, aspect, dims, plateLen, view],
  );
  // The close view opens on the traveler's own cabins, else the cabin type
  // they chose, else the first cabins of the deck
  const soloLayout = useMemo(() => (solo ? deckLayout(decks[soloIndex], plateLen) : null), [solo, decks, soloIndex, plateLen]);
  const startX = useMemo(() => {
    if (!soloLayout) return 0;
    const wanted = String(preferredType || "").trim().toLowerCase();
    const focus = soloLayout.pads.find((p) => focusUnitIds?.has(p.cabin.inventory_unit_id))
      || soloLayout.pads.find((p) => wanted && String(p.cabin.cabin_type || "").trim().toLowerCase() === wanted);
    const edge = Math.max(0, plateLen / 2 - span / 2);
    const x = focus ? focus.x : -plateLen / 2 + span / 2;
    return Math.min(edge, Math.max(-edge, x));
  }, [soloLayout, focusUnitIds, preferredType, plateLen, span]);
  const totalCabins = decks.reduce((sum, d) => sum + d.total, 0);
  // Fog, sea and the zoom-out limit move back with the camera (in the close
  // view as far as the whole-deck view, which may be a long way back)
  const { zoom } = view;
  const fogZoom = solo ? Math.max(zoom, fullView.distance / 20) : zoom;
  return (
    <>
      <fog attach="fog" args={[dark ? "#0b1220" : "#bfe3f7", (30 + count * 3) * fogZoom, (70 + count * 8) * fogZoom + dims.len]} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[14, 20 + count * 2, 10]} intensity={1.15} castShadow />
      <directionalLight position={[-12, 8, -10]} intensity={0.4} />
      <hemisphereLight args={["#e0f2fe", "#1e293b", 0.5]} />

      {soloY === null && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, deckY(0, count) - 2, 0]}>
          <planeGeometry args={[(120 + count * 10) * zoom + dims.len * 2, (120 + count * 10) * zoom + dims.len]} />
          <meshStandardMaterial color="#2f8fc2" transparent opacity={0.75} roughness={0.25} metalness={0.25} />
        </mesh>
      )}

      {decks.map((deck, index) => (
        <DeckHull
          key={deck.key}
          deck={deck}
          index={index}
          count={count}
          y={deckY(index, count)}
          dims={dims}
          isAr={isAr}
          text={text}
          visible={soloY === null || soloDeck === deck.key}
          soloed={soloDeck === deck.key}
          // Cabin-type signs on every deck would crowd a tall ship
          showZoneLabels={soloDeck === deck.key || (soloY === null && count <= 4)}
          busyUnitId={busyUnitId}
          onActivate={onActivate}
          onToggleSolo={onToggleSolo}
          labelTurn={soloDeck === deck.key ? view.labelTurn : 0}
          labelWindow={soloDeck === deck.key ? labelWindow : null}
          overviewLabels={totalCabins <= OVERVIEW_LABELS_UP_TO}
        />
      ))}

      <OrbitControls
        makeDefault
        enablePan={solo}
        screenSpacePanning={false}
        mouseButtons={solo ? CLOSE_MOUSE : ORBIT_MOUSE}
        touches={solo ? CLOSE_TOUCH : ORBIT_TOUCH}
        // Close enough to read one cabin; out far enough to see the whole deck
        // (or ship) with room around it
        minDistance={solo ? 2.2 : 10}
        maxDistance={solo ? fullView.distance * 1.35 : (45 + count * 4) * zoom * 1.25}
        maxPolarAngle={Math.PI / 2.2}
      />
      <CameraRig
        view={view}
        fullView={fullView}
        startX={startX}
        plate={solo ? { len: plateLen, wid: dims.wid } : null}
        apiRef={apiRef}
        onWindow={onWindow}
      />
    </>
  );
}

/** Count cabins by resolved state (+ total capacity) for a set of zones. */
function countStates(zones) {
  const c = { available: 0, selected: 0, held: 0, booked: 0, total: 0 };
  zones.forEach((z) => z.units.forEach((u) => { c[seatState(u)] += 1; c.total += 1; }));
  return c;
}

/**
 * Close-view controls over the canvas: zoom in / out and the whole deck
 * (top right), and — when the deck is longer than the screen — previous /
 * next section and a strip of the deck (cabin-type colours, the stretch on
 * screen outlined) to drag or tap to any part of it.
 */
function CloseViewControls({ apiRef, view, strip, text }) {
  const barRef = useRef(null);
  const dragging = useRef(false);
  if (!strip) return null;
  const { len, strips } = strip;
  const half = Math.min(len / 2, view?.half ?? len / 2);
  const x = view?.x ?? 0;
  const pct = (v) => `${Math.min(100, Math.max(0, ((v + len / 2) / len) * 100))}%`;
  const sections = Math.max(1, Math.ceil(len / (half * 2) - 0.05));
  const current = Math.min(sections, Math.max(1, Math.floor((x + len / 2) / (half * 2)) + 1));
  const step = half * 1.8;
  const jump = (clientX) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    apiRef.current?.moveTo(-len / 2 + ratio * len);
  };
  const button = "w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-lg bg-white/95 text-slate-700 shadow border border-slate-200 "
    + "flex items-center justify-center hover:bg-white active:scale-95 transition";
  return (
    <>
      <div className="absolute top-2 right-2 flex flex-col gap-1.5">
        <button type="button" className={button} onClick={() => apiRef.current?.zoom(0.72)} aria-label={text.zoomIn} title={text.zoomIn}>
          <Plus size={18} aria-hidden="true" />
        </button>
        <button type="button" className={button} onClick={() => apiRef.current?.zoom(1.38)} aria-label={text.zoomOut} title={text.zoomOut}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <button type="button" className={button} onClick={() => apiRef.current?.wholeDeck()} aria-label={text.wholeDeck} title={text.wholeDeck}>
          <Maximize size={16} aria-hidden="true" />
        </button>
      </div>
      {len > half * 2 + 0.2 && (
        <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
          <button type="button" className={button} onClick={() => apiRef.current?.moveBy(-step)} aria-label={text.prev} title={text.prev}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <div className="flex-1 min-w-0">
            <div
              ref={barRef}
              role="slider"
              tabIndex={0}
              aria-label={text.strip}
              aria-valuemin={1}
              aria-valuemax={sections}
              aria-valuenow={current}
              aria-valuetext={text.section(current, sections)}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") apiRef.current?.moveBy(-step);
                if (e.key === "ArrowRight") apiRef.current?.moveBy(step);
              }}
              onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); jump(e.clientX); }}
              onPointerMove={(e) => { if (dragging.current) jump(e.clientX); }}
              onPointerUp={() => { dragging.current = false; }}
              onPointerCancel={() => { dragging.current = false; }}
              className="relative h-7 rounded-md bg-white/90 border border-slate-200 shadow overflow-hidden cursor-pointer touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {strips.map((zoneStrip) => (
                <span key={zoneStrip.zone.type} className="absolute inset-y-0"
                  style={{ left: pct(zoneStrip.startX), width: `${(zoneStrip.width / len) * 100}%`, background: zoneStrip.zone.color.tint, opacity: 0.6 }} />
              ))}
              <span className="absolute inset-y-0.5 rounded border-2 border-blue-600 bg-blue-500/20"
                style={{ left: pct(x - half), width: `${Math.min(100, ((half * 2) / len) * 100)}%` }} />
            </div>
            {/* its own light pill: on narrow screens a deck's name sign in the
                scene can sit right behind this line */}
            <p className="text-center mt-0.5">
              <span className="inline-block rounded bg-white/90 px-1.5 text-[10px] font-semibold text-slate-800 shadow-sm">
                {text.section(current, sections)}
              </span>
            </p>
          </div>
          <button type="button" className={button} onClick={() => apiRef.current?.moveBy(step)} aria-label={text.next} title={text.next}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}

// fullPage: drawn in the full-page view — the ship gets the screen's height
export default function ShipSeatMap3D({
  inventory, isAr = false, theme = "light", onSelected, fullPage = false, deck, onDeckChange, preferredCabinType,
}) {
  const text = COPY[isAr ? "ar" : "en"];
  const deckText = DECK_COPY[isAr ? "ar" : "en"];
  const dark = theme === "dark";
  const isMulti = Array.isArray(inventory.holds);
  const allCabins = inventory.availability?.cabins;
  const { decks, types } = useMemo(() => buildDecks(allCabins), [allCabins]);
  const dims = useMemo(() => shipDims(decks), [decks]);
  const holds = isMulti ? inventory.holds : inventory.hold ? [inventory.hold] : [];
  const heldKey = holds.map((h) => h?.inventory_unit_id).filter(Boolean).join(",");
  const focusUnitIds = useMemo(() => new Set(heldKey ? heldKey.split(",").map(Number) : []), [heldKey]);
  // The stretch of the chosen deck on screen (close view): which pads get
  // their codes drawn, and where the section strip's outline sits
  const [closeView, setCloseView] = useState(null);
  const onWindow = useCallback(
    (next) => setCloseView((prev) => (prev && prev.x === next.x && prev.half === next.half ? prev : next)),
    [],
  );
  const viewApi = useRef(null);

  // The chosen deck lives in the parent when it passes one (shared with the 2D plan)
  const [localDeck, setLocalDeck] = useState(undefined);
  const chosen = onDeckChange ? deck : localDeck;
  const setDeck = onDeckChange || setLocalDeck;
  // Nothing chosen yet: the deck of the traveler's cabins or of the cabin type
  // they chose earlier, else every deck
  const wanted = chosen === undefined ? defaultDeck(decks, holds, preferredCabinType) : chosen;
  const activeSolo = wanted && decks.some((d) => d.key === wanted) ? wanted : null;
  const [problem, setProblem] = useState(null);

  const perDeckCounts = useMemo(() => new Map(decks.map((d) => [d.key, countStates(d.zones)])), [decks]);
  const soloIndex = decks.findIndex((d) => d.key === activeSolo);
  const soloStrip = useMemo(() => {
    if (soloIndex < 0) return null;
    const len = plateLength(soloIndex, dims);
    return { len, strips: deckLayout(decks[soloIndex], len).strips };
  }, [soloIndex, dims, decks]);
  const totalCabins = allCabins?.length || 0;

  const showDeck = (key) => {
    setProblem(null);
    setDeck(key);
  };
  const toggleSolo = (key) => showDeck(activeSolo === key ? null : key);

  const handleActivate = async (cabin) => {
    const reason = deckBlockReason(cabin, { activeDeck: activeSolo, holds, decks, isAr });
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

  // The 3D pads are memoised (a deck can hold 2,000): they get one handler for
  // good, which always runs the latest handleActivate
  const activateRef = useRef(handleActivate);
  useEffect(() => { activateRef.current = handleActivate; });
  const onActivate = useCallback((cabin) => activateRef.current(cabin), []);

  if (inventory.loading && !inventory.availability) {
    return (
      <div
        className={`rounded-xl border p-5 text-sm ${
          dark ? "border-white/20 bg-white/10 text-white/80" : "border-blue-100 bg-white text-slate-500"
        }`}
        role="status"
      >
        {text.loading}
      </div>
    );
  }

  const chip = (active) => `min-h-8 rounded-lg border px-3 py-1 text-xs font-semibold transition ${
    active
      ? dark ? "border-blue-400 bg-blue-500/30 text-white" : "border-blue-500 bg-blue-50 text-blue-700"
      : dark ? "border-white/30 text-white/80 hover:bg-white/10" : "border-slate-300 text-slate-600 hover:bg-slate-50"
  }`;
  const summaryCols = decks.length === 1 ? "grid-cols-1"
    : decks.length === 2 ? "grid-cols-1 sm:grid-cols-2"
    : decks.length === 3 ? "grid-cols-1 sm:grid-cols-3"
    : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";

  return (
    <section
      className={`rounded-2xl border p-4 sm:p-5 ${
        dark ? "border-white/20 bg-slate-950/30 text-white" : "border-blue-100 bg-white text-slate-800"
      }`}
      dir={isAr ? "rtl" : "ltr"}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold">{text.title}</h2>
          {isMulti && (
            <p
              className={`text-xs mt-1 font-semibold ${
                inventory.selectedCount > inventory.requiredCount
                  ? dark ? "text-amber-300" : "text-amber-600"
                  : inventory.isComplete
                  ? dark ? "text-emerald-300" : "text-emerald-600"
                  : dark ? "text-cyan-100" : "text-blue-700"
              }`}
            >
              {inventory.selectedCount > inventory.requiredCount
                ? `${inventory.selectedCount}/${inventory.requiredCount} — ${text.tooMany(
                    inventory.selectedCount - inventory.requiredCount
                  )}`
                : inventory.isComplete
                ? text.complete
                : `${inventory.selectedCount}/${inventory.requiredCount} ${text.progress}`}
            </p>
          )}
          {((isMulti && inventory.holds.length > 0) || (!isMulti && inventory.hold)) &&
            inventory.remaining !== null && (
              <p className={`text-xs mt-1 ${dark ? "text-cyan-100" : "text-blue-700"}`} role="timer">
                {text.reserved}: <span className="font-mono font-bold">{formatRemaining(inventory.remaining)}</span>
              </p>
            )}
        </div>
        {isMulti
          ? inventory.holds.length > 0 && (
              <button
                type="button"
                onClick={() => { setProblem(null); inventory.releaseAll().catch(() => {}); }}
                className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  dark
                    ? "border-white/30 text-white hover:bg-white/10"
                    : "border-slate-300 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {text.releaseAll}
              </button>
            )
          : inventory.hold && (
              <button
                type="button"
                onClick={() => inventory.release().catch(() => {})}
                className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  dark
                    ? "border-white/30 text-white hover:bg-white/10"
                    : "border-slate-300 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {text.release}
              </button>
            )}
      </div>

      {/* Legend — live status, then one colour per cabin type */}
      <div className="flex flex-wrap gap-x-4 gap-y-2 mb-3 text-[11px] sm:text-xs">
        {[
          ["selected", text.selected, STATUS_OVERRIDE.selected],
          ["held", text.held, STATUS_OVERRIDE.held],
          ["booked", text.booked, STATUS_OVERRIDE.booked],
        ].map(([key, label, color]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border border-black/20" style={{ background: color }} />
            {label}
          </span>
        ))}
        {types.map((t) => (
          <span key={t.type} className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border border-black/20" style={{ background: t.color.tint }} />
            {t.type} · ${Number(t.price || 0).toLocaleString()}
          </span>
        ))}
      </div>

      {problem && (
        <div
          className={`mb-3 rounded-lg border px-3 py-2 text-sm flex flex-wrap items-center justify-between gap-2 ${
            dark ? "border-amber-300/40 bg-amber-400/15 text-amber-100" : "border-amber-300 bg-amber-50 text-amber-800"
          }`}
          role="alert"
        >
          <span>{problem.message}</span>
          <span className="flex flex-wrap gap-2">
            {problem.goTo && problem.goTo !== activeSolo && (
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
      {inventory.error && (
        <div
          className={`mb-3 rounded-lg border px-3 py-2 text-sm ${
            dark ? "border-red-300/40 bg-red-500/20 text-red-100" : "border-red-200 bg-red-50 text-red-700"
          }`}
          role="alert"
        >
          {inventory.error}
        </div>
      )}
      {!decks.length && !inventory.loading && (
        <p className={dark ? "text-white/70" : "text-slate-500"}>{text.empty}</p>
      )}

      {decks.length > 0 && (
        <>
          {/* Deck selector — every deck of this ship, lowest first */}
          <div className="flex flex-wrap items-center gap-2 mb-3" role="toolbar" aria-label={text.viewDeck}>
            <span className={`text-xs font-semibold ${dark ? "text-white/70" : "text-slate-500"}`}>
              {text.viewDeck}:
            </span>
            <button type="button" onClick={() => showDeck(null)} className={chip(activeSolo === null)} aria-pressed={activeSolo === null}>
              {text.allDecks}
            </button>
            {decks.map((d) => (
              <button key={d.key} type="button" onClick={() => toggleSolo(d.key)} className={chip(activeSolo === d.key)}
                aria-pressed={activeSolo === d.key}>
                {deckLabel(d.name, isAr)}
              </button>
            ))}
          </div>

          {/* Live status of every deck; the one on show is highlighted */}
          <div className={`grid gap-2 mb-3 ${summaryCols}`}>
            {decks.map((d) => {
              const counts = perDeckCounts.get(d.key) || { available: 0, selected: 0, held: 0, booked: 0, total: 0 };
              const active = activeSolo === d.key;
              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => toggleSolo(d.key)}
                  className={`text-start rounded-lg border px-3 py-2 text-xs transition ${
                    active
                      ? dark ? "border-blue-400 bg-blue-500/15 text-white" : "border-blue-400 bg-blue-50 text-slate-800"
                      : dark ? "border-white/15 bg-white/5 text-white/85 hover:bg-white/10" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <div className="font-semibold mb-1 flex items-center justify-between gap-2">
                    <span className="truncate">{deckLabel(d.name, isAr)}</span>
                    <span className={`shrink-0 ${dark ? "text-white/60" : "text-slate-500"}`}>{counts.total} {text.seats}</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                      {text.available}: <b>{counts.available}</b>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_OVERRIDE.selected }} />
                      {text.selected}: <b>{counts.selected}</b>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_OVERRIDE.held }} />
                      {text.held}: <b>{counts.held}</b>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_OVERRIDE.booked }} />
                      {text.booked}: <b>{counts.booked}</b>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            className="relative rounded-xl overflow-hidden border"
            dir="ltr"
            style={{
              height: fullPage
                ? "max(420px, calc(100vh - 330px))"
                : Math.min(720, 400 + decks.length * 45 + (totalCabins > 300 ? 120 : 0)),
              borderColor: dark ? "rgba(255,255,255,0.2)" : "#e2e8f0",
              background: dark
                ? "linear-gradient(to bottom, #0b1220, #142033)"
                : "linear-gradient(to bottom, #cfeaff, #8fd0f0)",
            }}
          >
            <Canvas
              shadows
              camera={{ position: overviewCamera(decks.length), fov: FOV }}
              // Very big ships draw at a lower pixel ratio — smooth on phones
              dpr={[1, totalCabins > 600 ? 1.5 : 2]}
            >
              <Suspense fallback={null}>
                <Scene
                  decks={decks}
                  dims={dims}
                  isAr={isAr}
                  onActivate={onActivate}
                  busyUnitId={inventory.busyUnitId ?? null}
                  text={text}
                  dark={dark}
                  soloDeck={activeSolo}
                  onToggleSolo={toggleSolo}
                  focusUnitIds={focusUnitIds}
                  preferredType={preferredCabinType}
                  apiRef={viewApi}
                  onWindow={onWindow}
                  labelWindow={activeSolo ? closeView : null}
                />
              </Suspense>
            </Canvas>
            {activeSolo && <CloseViewControls apiRef={viewApi} view={closeView} strip={soloStrip} text={text} />}
          </div>
          <p className={`text-xs text-center mt-2 ${dark ? "text-white/50" : "text-slate-400"}`}>
            {activeSolo ? text.hint : text.overviewHint}
          </p>
        </>
      )}
    </section>
  );
}
