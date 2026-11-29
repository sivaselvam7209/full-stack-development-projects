"""
Translation utilities for cruise fields and traveler details.
Priority chain:
  1. deep_translator (Google Translate wrapper) — best quality
  2. ar_translate static map + MyMemory free API — stdlib only, no install needed
  3. Original English text — final safe fallback
"""
import re
import json
import urllib.request
import urllib.parse

try:
    from deep_translator import GoogleTranslator as _GoogleTranslator
    _TRANSLATOR_AVAILABLE = True
except ImportError:
    _GoogleTranslator = None
    _TRANSLATOR_AVAILABLE = False


# Google (and MyMemory, which proxies to it when it has no cached translation)
# returns its rate-limit/outage HTML error page as plain text instead of raising
# when it's overloaded — deep_translator and MyMemory's JSON both happily hand
# that back as if it were a real "translation". Left unguarded, that garbage
# (a few hundred characters) gets written to name/description columns capped at
# VARCHAR(150) and crashes the write with a DB-level truncation error instead of
# just falling back to the original text like every other failure mode here.
_TRANSLATION_ERROR_MARKERS = (
    "Error 500 (Server Error)", "That’s an error", "That's an error",
    # Arabic-translated form of the same Google error page (the guard can see
    # this get re-translated one level deeper when the error text itself is
    # fed back through _translate for an "ar" target)
    "الخادم خطأ", "حاول مرة أخرى في وقت لاحق",
    # MyMemory sometimes hands back a community "translation" that is really a
    # scanner app's watermark text instead of the input
    "كامسكانوير", "CamScanner", "camscanner", "تم فحصها", "تم فحصها بقلم",
)


def _looks_like_translation_failure(original: str, result: str) -> bool:
    if not result:
        return True
    if any(marker in result for marker in _TRANSLATION_ERROR_MARKERS):
        return True
    # A genuine translation is never wildly longer than its source text.
    if len(result) > max(60, len(original) * 8):
        return True
    return False


def contains_translation_garbage(text: str) -> bool:
    """True if text has a stored translation-failure error page baked into it
    (pre-dates the guard above; used to find/clean up already-corrupted rows)."""
    return bool(text) and any(marker in text for marker in _TRANSLATION_ERROR_MARKERS)


def _mymemory(text: str, target: str = "ar") -> str:
    """Call MyMemory free API (no key, stdlib only). Returns '' on failure."""
    source = "en" if target == "ar" else "ar"
    try:
        params = urllib.parse.urlencode({"q": text.strip(), "langpair": f"{source}|{target}"})
        url = f"https://api.mymemory.translated.net/get?{params}"
        req = urllib.request.Request(url, headers={"User-Agent": "iCruise/1.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        translated = (data.get("responseData") or {}).get("translatedText", "").strip()
        if (
            translated
            and translated.lower() != text.strip().lower()
            and not _looks_like_translation_failure(text, translated)
        ):
            return translated
    except Exception:
        pass
    return ""


# ─── Phonetic transliteration (last-resort fallback) ───────────────────────
# Mirrors the frontend's utils/liveTranslate.js transliteration table. When a
# free-text name (a port, ship, or place typed by an admin/partner) has no
# dictionary meaning — e.g. "covai" or "kodumudi" — Google/MyMemory just hand
# the same English text back unchanged. Spelling it out phonetically in
# Arabic letters (the way foreign names are normally written in Arabic)
# beats storing raw Latin script in a column meant to hold Arabic.
_TRANSLIT_DIGRAPHS = [
    ("sh", "ش"), ("ch", "تش"), ("th", "ث"), ("kh", "خ"), ("gh", "غ"),
    ("ph", "ف"), ("qu", "كو"), ("ck", "ك"), ("ng", "نغ"),
]
_TRANSLIT_LETTERS = {
    "a": "ا", "b": "ب", "c": "ك", "d": "د", "e": "ي", "f": "ف", "g": "ج", "h": "ه", "i": "ي",
    "j": "ج", "k": "ك", "l": "ل", "m": "م", "n": "ن", "o": "و", "p": "ب", "q": "ق", "r": "ر",
    "s": "س", "t": "ت", "u": "و", "v": "ف", "w": "و", "x": "كس", "y": "ي", "z": "ز",
}


def transliterate_to_arabic(text: str) -> str:
    """Phonetic, letter-by-letter Arabic spelling for text with no dictionary
    translation (a made-up word or an obscure proper noun)."""
    if not text:
        return text
    lower = text.lower()
    out = []
    i = 0
    while i < len(lower):
        two = lower[i:i + 2]
        digraph = next((ar for latin, ar in _TRANSLIT_DIGRAPHS if latin == two), None)
        if digraph:
            out.append(digraph)
            i += 2
            continue
        out.append(_TRANSLIT_LETTERS.get(lower[i], text[i]))
        i += 1
    return "".join(out)


def _translate(
    text: str,
    target: str = "ar",
    *,
    transliterate_on_failure: bool = True,
    use_term_fallback: bool = True,
) -> str:
    if not text or not text.strip():
        return text

    # 1. Try deep_translator (Google Translate) — best quality, with hard timeout
    if _TRANSLATOR_AVAILABLE:
        try:
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as _ex:
                _fut = _ex.submit(_GoogleTranslator(source="auto", target=target).translate, text.strip())
                result = _fut.result(timeout=5)
            if result and not _looks_like_translation_failure(text, result):
                return result
        except Exception:
            pass

    # 2. For Arabic target: try ar_translate static map first (English -> Arabic
    # only, so it doesn't apply to the reverse "en" target direction)
    if target == "ar" and use_term_fallback:
        try:
            from app.utils.ar_translate import translate_to_arabic
            ar = translate_to_arabic(text.strip())
            if ar and not _looks_like_translation_failure(text, ar):
                return ar
        except Exception:
            pass

    # 3. MyMemory direct call as final network fallback for either direction
    # (already self-guarded against the same failure mode, see above)
    mm = _mymemory(text, target)
    if mm:
        return mm

    # 4. Phonetic transliteration — nothing above could translate it, so it's
    # a name/word with no dictionary meaning rather than a real failure.
    if target == "ar" and transliterate_on_failure:
        translit = transliterate_to_arabic(text.strip())
        if translit and translit != text.strip():
            return translit

    # 5. Return original text unchanged
    return text


def is_arabic(text: str) -> bool:
    """Return True if the text contains Arabic characters."""
    return bool(re.search(r"[؀-ۿ]", text or ""))


# The frontend stores this as a literal marker (not a real date) when a
# traveler picks "flexible dates" instead of a specific date, in whichever
# form that UI screen happens to send — then re-translates it for display by
# exact string match (see DashboardTraveller.jsx's formatDate). Running it
# through generic MT would paraphrase it (e.g. "My appointments are
# flexible") and break that exact-match lookup, so it must be recognized and
# normalized to the canonical English form instead of translated.
_FLEXIBLE_DATE_MARKERS_CI = {"flexible", "my dates are flexible"}
_FLEXIBLE_DATE_MARKERS_EXACT = {"مواعيدي مرنة"}
FLEXIBLE_DATE_CANONICAL = "My Dates are Flexible"


def normalize_flexible_date_text(text: str) -> str:
    """Return the canonical flexible-dates marker if text is a known
    flexible-dates value (in any language/form), else '' (falsy)."""
    if not text:
        return ""
    stripped = text.strip()
    if stripped.lower() in _FLEXIBLE_DATE_MARKERS_CI or stripped in _FLEXIBLE_DATE_MARKERS_EXACT:
        return FLEXIBLE_DATE_CANONICAL
    return ""


def translate_to_english(text: str) -> str:
    """
    Translate Arabic (or any non-English) text to English for storage.
    Returns original text if already English or translation fails.
    """
    if not text or not text.strip():
        return text
    if not is_arabic(text):
        return text
    return _translate(text, target="en")


def translate_to_arabic(
    text: str,
    *,
    force: bool = False,
    transliterate_on_failure: bool = True,
    use_term_fallback: bool = True,
) -> str:
    """
    Translate English (or any non-Arabic) text to Arabic, as a whole phrase
    (not word-by-word — use translate_name_to_arabic for names, where each
    word can be in a different script). Returns original text if already
    Arabic or translation fails.
    """
    if not text or not text.strip():
        return text
    if is_arabic(text) and not force:
        return text
    return _translate(
        text,
        target="ar",
        transliterate_on_failure=transliterate_on_failure,
        use_term_fallback=use_term_fallback,
    )


def translate_name_to_english(full_name: str) -> str:
    """
    Translate a person's name to English for storage, word by word.

    Names are often entered with each word in a different script (e.g. first
    name typed in English, last name typed in Arabic on a form saved from two
    separate fields) — a general-purpose MT API asked to translate the whole
    phrase in one call can badly mangle that mix (observed: it duplicated one
    word's transliteration across both words). Translating each word on its
    own, using its own script, avoids that cross-contamination.
    """
    if not full_name or not full_name.strip():
        return full_name
    return " ".join(translate_to_english(w) for w in full_name.strip().split())


# Common first / last names with their usual Arabic spelling — checked before
# letter-by-letter transliteration, which can't know conventions such as
# "Mohamed" → "محمد" or "Joseph" → "يوسف".
_COMMON_NAMES: dict[str, str] = {
    "divya": "ديفيا",
    "sai": "ساي",
    "john": "جون",
    "doe": "دو",
    "jane": "جين",
    "david": "ديفيد",
    "michael": "مايكل",
    "alex": "أليكس",
    "sarah": "سارة",
    "sara": "سارة",
    "mary": "ماري",
    "mohamed": "محمد",
    "mohammed": "محمد",
    "muhammad": "محمد",
    "ahmed": "أحمد",
    "ahmad": "أحمد",
    "ali": "علي",
    "omar": "عمر",
    "fatima": "فاطمة",
    "youssef": "يوسف",
    "yousef": "يوسف",
    "joseph": "يوسف",
    "george": "جورج",
    "peter": "بيتر",
    "paul": "بول",
    "mark": "مارك",
    "james": "جيمس",
    "robert": "روبرت",
    "william": "ويليام",
    "richard": "ريتشارد",
    "thomas": "توماس",
    "charles": "تشارلز",
    "daniel": "دانيال",
    "matthew": "ماثيو",
    "anthony": "أنتوني",
    "donald": "دونالد",
    "steven": "ستيفن",
    "stephen": "ستيفن",
    "andrew": "أندرو",
    "joshua": "جوشوا",
    "kevin": "كيفن",
    "brian": "برايان",
    "edward": "إدوارد",
    "ronald": "رونالد",
    "timothy": "تيموثي",
    "jason": "جيسون",
    "jeffrey": "جيفري",
    "ryan": "رايان",
    "jacob": "يعقوب",
    "gary": "غاري",
    "nicholas": "نيكولاس",
    "eric": "إريك",
    "jonathan": "جوناثان",
    "larry": "لاري",
    "justin": "جاستن",
    "scott": "سكوت",
    "brandon": "براندون",
    "benjamin": "بنجامين",
    "samuel": "صموئيل",
    "gregory": "غريغوري",
    "frank": "فرانك",
    "raymond": "رايموند",
    "patrick": "باتريك",
    "alexander": "ألكسندر",
    "jack": "جاك",
    "dennis": "دينيس",
    "jerry": "جيري",
    "tyler": "تايلر",
    "aaron": "هارون",
    "jose": "خوسيه",
    "adam": "آدم",
    "nathan": "ناثان",
    "henry": "هنري",
    "douglas": "دوغلاس",
    "zachary": "زاكاري",
    "kyle": "كايل",
    "walter": "والتر",
    "ethan": "إيثان",
    "jeremy": "جيريمي",
    "harold": "هارولد",
    "keith": "كيث",
    "christian": "كريستيان",
    "roger": "روجر",
    "noah": "نوح",
    "gerald": "جيرالد",
    "carl": "كارل",
    "terry": "تيري",
    "sean": "شون",
    "austin": "أوستن",
    "arthur": "آرثر",
    "lawrence": "لورانس",
    "jesse": "جيسي",
    "dylan": "ديلان",
    "bryan": "برايان",
    "joe": "جو",
    "jordan": "جوردان",
    "billy": "بيلي",
    "bruce": "بروس",
    "albert": "ألبرت",
    "willie": "ويلي",
    "gabriel": "غابرييل",
    "logan": "لوغان",
    "alan": "ألان",
    "juan": "خوان",
    "wayne": "واين",
    "roy": "روي",
    "ralph": "رالف",
    "randy": "راندي",
    "eugene": "يوجين",
    "vincent": "فينسنت",
    "russell": "راسل",
    "louis": "لويس",
    "philip": "فيليب",
    "bobby": "بوبي",
    "johnny": "جوني",
    "bradley": "برادلي",
    "priya": "بريا",
    "rahul": "راهول",
    "amit": "أميت",
    "anjali": "أنجالي",
    "sneha": "سنيها",
    "pooja": "بوجا",
    "rohit": "روهيت",
    "vikram": "فيكرام",
    "raj": "راج",
    "deepak": "ديباك",
    "suresh": "سوريش",
    "ramesh": "راميش",
    "vijay": "فيجاي",
    "arun": "أرون",
    "kavita": "كافيتا",
    "sunita": "سونيتا",
    "geeta": "غيتا",
    "neha": "نيها",
}


def translate_name_to_arabic(full_name: str) -> str:
    """
    Transliterate a person's name (stored in English) to Arabic script for
    display, word by word.

    Personal names must be **transliterated** (phonetic spelling in Arabic
    letters), never dictionary-translated.  Google Translate / MyMemory treat
    every word as a common noun or adjective — "Shiva" becomes "اسمي" (my
    name), "chary" becomes "حذر" (cautious) — and return spam / watermarks
    for some inputs, so names are never sent to them.

    Each word is looked up in ``_COMMON_NAMES`` (the usual Arabic spelling of
    common names, e.g. "Mohamed" → "محمد") and otherwise spelled out by
    ``transliterate_to_arabic()``, which maps Latin letters and digraphs
    (sh→ش, ch→تش, th→ث …) to their Arabic phonetic equivalents.

    Words that are already in Arabic script are returned unchanged so that
    explicitly entered Arabic names are preserved.
    """
    if not full_name or not full_name.strip():
        return full_name
    parts = []
    for w in full_name.strip().split():
        if is_arabic(w):
            # Already Arabic — keep as-is (user typed it in Arabic)
            parts.append(w)
            continue
        known = _COMMON_NAMES.get(w.lower())
        if known:
            parts.append(known)
            continue
        ar = transliterate_to_arabic(w)
        # Fallback: if transliteration produced nothing useful, keep original
        parts.append(ar if ar and ar != w else w)
    return " ".join(parts)


def translate_cruise_to_arabic(
    cruise_name: str,
    cruise_line: str,
    destination: str,
    port: str = "",
    description: str = "",
    ship_name: str = "",
) -> dict:
    """
    Returns a dict with Arabic versions of all translatable cruise fields.
    Safe — never raises; returns original text on translation failure.
    """
    return {
        "cruise_name_ar": _translate(cruise_name, target="ar"),
        "cruise_line_ar": _translate(cruise_line, target="ar"),
        "destination_ar": _translate(destination, target="ar"),
        "port_ar":        _translate(port, target="ar") if port else "",
        "description_ar": _translate(description, target="ar") if description else "",
        "ship_name_ar":   _translate(ship_name, target="ar") if ship_name else "",
    }


def translate_ports_to_arabic(ports_raw: str) -> str:
    """
    Translate each individual port/city name in the itinerary's cruisePort field
    (a JSON array, or comma-separated fallback) and return a JSON-encoded array
    of the Arabic names in the same order. Safe — never raises.
    """
    try:
        ports = json.loads(ports_raw or "[]")
        if not isinstance(ports, list):
            raise ValueError
    except Exception:
        ports = [p.strip() for p in (ports_raw or "").split(",") if p.strip()]

    if not ports:
        return "[]"

    ports_ar = [_translate(p, target="ar") for p in ports]
    return json.dumps(ports_ar, ensure_ascii=False)
