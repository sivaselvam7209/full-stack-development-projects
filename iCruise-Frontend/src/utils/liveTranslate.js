// ─── liveTranslate.js — shared EN→AR live-translation fallback ────────────────
// Used when a piece of text has no static dictionary entry and no DB-stored
// "_ar" value (e.g. a free-text port/cruise/destination name typed by an
// admin). Backed by MyMemory's free translation API, with an in-memory cache
// so the same string is never requested twice in one session.
import { useState, useEffect, useRef } from "react";

const _arCache = {};
// Keys whose cached value is only a transliteration (no real translation came back)
const _translitOnly = new Set();

// ─── Phonetic transliteration (last-resort fallback) ──────────────────────
// A translation API has nothing to translate for a made-up string like
// "isudbuis" or a name like "Satish" — there's no dictionary meaning, so it
// just hands the same text back unchanged. The right move for that kind of
// text isn't translation, it's transliteration: spell the same sound out in
// Arabic letters, the way foreign names are normally written in Arabic
// (e.g. "Michael" → "مايكل"), instead of leaving raw Latin script sitting in
// an otherwise-Arabic UI.
const DIGRAPHS = [
  ["sh", "ش"], ["ch", "تش"], ["th", "ث"], ["kh", "خ"], ["gh", "غ"],
  ["ph", "ف"], ["qu", "كو"], ["ck", "ك"], ["ng", "نغ"],
];
const LETTERS = {
  a: "ا", b: "ب", c: "ك", d: "د", e: "ي", f: "ف", g: "ج", h: "ه", i: "ي",
  j: "ج", k: "ك", l: "ل", m: "م", n: "ن", o: "و", p: "ب", q: "ق", r: "ر",
  s: "س", t: "ت", u: "و", v: "ف", w: "و", x: "كس", y: "ي", z: "ز",
};

export function transliterateToArabic(text) {
  if (!text) return text;
  const lower = text.toLowerCase();
  let out = "";
  let i = 0;
  while (i < lower.length) {
    const two = lower.slice(i, i + 2);
    const digraph = DIGRAPHS.find(([latin]) => latin === two);
    if (digraph) { out += digraph[1]; i += 2; continue; }
    out += LETTERS[lower[i]] ?? text[i]; // keep spaces/digits/punctuation as-is
    i += 1;
  }
  return out;
}

// transliterate: false — for sentences and phrases (a port description, a
// programme, an amenity): when no real translation is available, keep the
// original English instead of spelling English words out in Arabic letters.
export async function toArabic(text, { transliterate = true } = {}) {
  if (!text?.trim()) return text || "";
  if (/[؀-ۿ]/.test(text)) return text; // already Arabic
  const key = text.trim().slice(0, 500);
  if (_translitOnly.has(key)) return transliterate ? _arCache[key] : text;
  if (_arCache[key]) return _arCache[key];
  try {
    const params = new URLSearchParams({ q: key, langpair: "en|ar" });
    const res = await fetch(`https://api.mymemory.translated.net/get?${params}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    const result = data?.responseData?.translatedText?.trim();
    // A real translation contains no leftover Latin letters — if the API
    // handed back the input unchanged, or a "translation" that's still
    // partly English (MyMemory's free tier does this for words/names it
    // doesn't know), treat it as "nothing to translate" and fall through.
    // Also reject spam/watermark junk (e.g. "تم فحصها بقلم: كامسكانوير")
    // or disproportionately long results for single-word inputs.
    const isJunk = result && (
      /كامسكانوير|camscanner|تم فحصها/i.test(result) ||
      (key.split(/\s+/).length === 1 && result.split(/\s+/).length > 3)
    );
    if (result && !isJunk && result.toLowerCase() !== key.toLowerCase() && !/[a-zA-Z]/.test(result)) {
      _arCache[key] = result;
      return result;
    }
  } catch { /* network/API failure — fall through to transliteration */ }
  const translit = transliterateToArabic(key);
  _arCache[key] = translit;
  _translitOnly.add(key);
  return transliterate ? translit : text;
}

// Translates ANY English text to Arabic for Arabic users; shows original while loading.
export function useArText(text, isAr) {
  const [out, setOut] = useState(text || "");
  const prev = useRef("");

  useEffect(() => {
    const src = text || "";
    if (!isAr || !src) { setOut(src); return; }
    if (src === prev.current) return;
    prev.current = src;
    toArabic(src).then(setOut);
  }, [text, isAr]);

  return out;
}

// Translates a list of strings, using `staticLookup(item)` first (a static
// dictionary function like arDest) and falling back to the live API only for
// entries the dictionary doesn't recognize.
export function useArList(items, isAr, staticLookup, { transliterate = true } = {}) {
  const key = (items || []).join("|");
  const [out, setOut] = useState(items || []);

  useEffect(() => {
    if (!isAr || !items?.length) { setOut(items || []); return; }
    Promise.all(
      items.map((item) => {
        const s = staticLookup(item);
        return s !== item ? Promise.resolve(s) : toArabic(item, { transliterate });
      })
    ).then(setOut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isAr]);

  return out;
}
