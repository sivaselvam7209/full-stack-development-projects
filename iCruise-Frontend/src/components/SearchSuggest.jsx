import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import HighlightText from "@/components/HighlightText";
import { defaultSuggest, optionsFromRows } from "@/utils/searchSuggest";

/**
 * Suggestions under a dashboard search box (admin and partner).
 *
 * The page keeps its own search input, styling and filtering; this adds the
 * suggestion list. Wrap the search box and spread the given props on the
 * <input>:
 *
 *   <SearchSuggest value={search} onChange={setSearch} rows={bookings} fields={FIELDS}>
 *     {(input) => <div className="…"><Search /><input … value={search} onChange={…} {...input} /></div>}
 *   </SearchSuggest>
 *
 * As you type it lists the matching values of the rows' fields (best first:
 * start of the text, start of a word, anywhere), the typed part highlighted;
 * nothing matches → close spellings ("did you mean"). Pick with a tap/click or
 * ↑ ↓ + Enter; Esc closes. The list floats above the page (never cut off by a
 * card or popup) and is at least 320px wide — or the screen width on phones —
 * so it reads well on every phone and tablet.
 *
 * rows + fields: [{ kind: "Booking ID", get: (row) => row.booking_reference }, …]
 * options:  ready-made suggestions [{ key, text, kind, kindLabel?, label?, query? }] instead
 * suggest:  custom (options, q) => { list, fuzzy } instead of the default ranking
 * matchKind: also match the kind (shown on the right) — e.g. a page name
 * countFor / countNoun: show "3 cruises" next to a suggestion
 * onPick:   what picking does (default: onChange(option.query ?? option.text))
 */

export default function SearchSuggest({
  value, onChange, rows, fields, options: givenOptions, suggest, matchKind = false,
  countFor, countNoun = "result", onPick, className = "", children,
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState(null);
  const boxRef = useRef(null);
  const panelRef = useRef(null);
  const listId = useId();

  const builtOptions = useMemo(
    () => givenOptions || optionsFromRows(rows, fields || []),
    [givenOptions, rows, fields]
  );
  const q = String(value || "").trim().toLowerCase();
  const { list, fuzzy } = useMemo(
    () => (suggest ? suggest(builtOptions, q) : defaultSuggest(builtOptions, q, { matchKind })),
    [suggest, builtOptions, q, matchKind]
  );
  const showList = open && q.length > 0 && pos !== null;

  // Where the floating list goes: under the box, at least 320px (or the
  // screen minus 16px each side) wide, kept inside the screen
  const place = (box) => {
    if (!box) return;
    const r = box.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, 320), vw - 32);
    const left = Math.min(Math.max(16, r.left), vw - 16 - width);
    const below = vh - r.bottom - 12;
    const above = r.top - 12;
    const flip = below < 180 && above > below; // little room below (phone keyboard) → open upwards
    const maxHeight = Math.max(140, Math.min(320, flip ? above : below));
    setPos(flip ? { left, width, bottom: vh - r.top + 4, maxHeight } : { left, width, top: r.bottom + 4, maxHeight });
  };
  // (found from the input itself, so the input's handlers need no ref)
  const openList = (input) => {
    place(input.closest("[data-search-suggest]"));
    setOpen(true);
  };

  // Follow the box while scrolling / resizing; close on a tap or click elsewhere
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (boxRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const follow = () => place(boxRef.current);
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    return () => {
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
      document.removeEventListener("mousedown", away);
      document.removeEventListener("touchstart", away);
    };
  });

  const pick = (option) => {
    if (onPick) onPick(option);
    else onChange?.(option.query ?? option.text);
    setActive(-1);
    setOpen(false);
  };

  const inputProps = {
    role: "combobox",
    autoComplete: "off",
    "aria-autocomplete": "list",
    "aria-expanded": showList,
    "aria-controls": listId,
    "aria-activedescendant": showList && active >= 0 ? `${listId}-${active}` : undefined,
    onFocus: (e) => openList(e.currentTarget),
    onInput: (e) => {
      setActive(-1);
      openList(e.currentTarget);
    },
    // Handles ↑ ↓ Enter (on a picked suggestion) and Esc; anything it handles
    // is preventDefault-ed, so a page's own key handler can run after it
    onKeyDown: (e) => {
      if (e.key === "Escape") {
        if (open) e.preventDefault();
        setOpen(false);
        return;
      }
      if (!list.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!open) openList(e.currentTarget);
        const n = list.length;
        setActive((i) => (e.key === "ArrowDown" ? (i + 1) % n : i <= 0 ? n - 1 : i - 1));
      } else if (e.key === "Enter" && showList && active >= 0) {
        e.preventDefault();
        pick(list[active]);
      }
    },
  };

  const mark = fuzzy ? "" : q;
  const panel = showList && createPortal(
    <div
      ref={panelRef}
      style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
      className="z-[2000] overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white py-1 text-start shadow-xl"
    >
      {list.length > 0 && fuzzy && (
        <p className="px-3 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
          No exact match — did you mean
        </p>
      )}
      <ul role="listbox" id={listId} aria-label="Search suggestions">
        {list.map((option, i) => {
          const count = countFor ? countFor(option) : null;
          return (
            <li
              key={option.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(option);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex items-start gap-3 px-3 py-2 text-sm cursor-pointer ${i === active ? "bg-[#E6F1FF]" : "hover:bg-gray-50"}`}
            >
              <span className="min-w-0 flex-1 break-words text-[#292D32]">
                <HighlightText text={option.label ?? option.text} query={mark} />
              </span>
              {(option.kind || count !== null) && (
                <span className="mt-0.5 max-w-[45%] shrink-0 truncate text-right text-[11px] text-gray-400">
                  {option.kind && (matchKind ? <HighlightText text={option.kind} query={mark} /> : option.kindLabel ?? option.kind)}
                  {count !== null && ` · ${count} ${count === 1 ? countNoun : `${countNoun}s`}`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {list.length === 0 && (
        <p className="px-3 py-2.5 text-sm text-gray-500 break-words">No matches for “{String(value).trim()}”</p>
      )}
    </div>,
    document.body
  );

  return (
    <div ref={boxRef} data-search-suggest="" className={`relative ${className}`}>
      {children(inputProps)}
      {panel}
    </div>
  );
}
