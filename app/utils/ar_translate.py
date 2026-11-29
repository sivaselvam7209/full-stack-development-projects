"""
Utility: English → Arabic auto-translation for Smart Trip Planner setup tables.
Uses a static map first (instant), then falls back to MyMemory free API (no key).
Uses stdlib urllib only — no third-party packages required.
"""
import json
import urllib.request
import urllib.parse
from typing import Optional

_STATIC: dict[str, str] = {
    # ── Duration categories ─────────────────────────────────────────────
    "short":           "قصيرة",
    "medium":          "متوسطة",
    "long":            "طويلة",
    "brief":           "قصيرة",
    "extended":        "طويلة",
    "weekend":         "نهاية الأسبوع",

    # ── Budget categories ───────────────────────────────────────────────
    "budget":          "اقتصادي",
    "economy":         "اقتصادي",
    "affordable":      "معقول",
    "standard":        "قياسي",
    "basic":           "أساسي",
    "mid range":       "متوسط",
    "mid-range":       "متوسط",
    "mid":             "متوسط",
    "middle":          "متوسط",
    "moderate":        "معتدل",
    "premium":         "متميز",
    "luxury":          "فاخر",
    "high end":        "راقي",
    "high-end":        "راقي",
    "ultra luxury":    "فاخر جداً",
    "exclusive":       "حصري",
    "value":           "قيمة",

    # ── Travel styles ───────────────────────────────────────────────────
    "family":          "عائلية",
    "adventure":       "مغامرة",
    "relaxation":      "استرخاء",
    "romantic":        "رومانسية",
    "cultural":        "ثقافية",
    "wellness":        "صحية",
    "solo":            "منفردة",
    "group":           "جماعية",
    "honeymoon":       "شهر عسل",
    "heritage":        "تراثية",
    "historical":      "تاريخية",
    "spiritual":       "روحانية",
    "business":        "أعمال",
    "couple":          "للأزواج",
    "wildlife":        "طبيعة",
    "eco":             "بيئية",
    "ecotourism":      "سياحة بيئية",

    # ── Egyptian destinations ───────────────────────────────────────────
    "luxor":           "الأقصر",
    "aswan":           "أسوان",
    "cairo":           "القاهرة",
    "alexandria":      "الإسكندرية",
    "hurghada":        "الغردقة",
    "sharm el sheikh": "شرم الشيخ",
    "sharm":           "شرم الشيخ",
    "abu simbel":      "أبو سمبل",
    "nile":            "النيل",
    "lake nasser":     "بحيرة ناصر",
    "red sea":         "البحر الأحمر",
    "mediterranean":   "البحر المتوسط",
    "suez":            "السويس",
    "port said":       "بورسعيد",
    "marsa alam":      "مرسى علم",
    "kom ombo":        "كوم أمبو",
    "edfu":            "إدفو",
    "esna":            "إسنا",
    "dendera":         "دندرة",
    "karnak":          "الكرنك",
    "philae":          "فيلة",
    "nubia":           "النوبة",
    "sinai":           "سيناء",
    "damietta":        "دمياط",
    "ismailia":        "الإسماعيلية",
    "rashid":          "رشيد",

    # ── World destinations ──────────────────────────────────────────────
    "egypt":           "مصر",
    "dubai":           "دبي",
    "istanbul":        "إسطنبول",
    "paris":           "باريس",
    "rome":            "روما",
    "athens":          "أثينا",
    "turkey":          "تركيا",
    "greece":          "اليونان",
    "italy":           "إيطاليا",
    "france":          "فرنسا",
    "spain":           "إسبانيا",
    "uae":             "الإمارات",
    "saudi arabia":    "المملكة العربية السعودية",
    "jordan":          "الأردن",
    "oman":            "عُمان",
    "qatar":           "قطر",
    "kuwait":          "الكويت",
    "bahrain":         "البحرين",
    "new york":        "نيويورك",
    "london":          "لندن",
    "barcelona":       "برشلونة",
    "amsterdam":       "أمستردام",
    "maldives":        "المالديف",
    "bali":            "بالي",
    "maremagnum":      "ماري ماغنوم",
    "india.kgm":       "الهند.كي جي إم",

    # ── Cruise name keywords ────────────────────────────────────────────
    "nile":            "النيل",
    "star":            "نجمة",
    "sun":             "شمس",
    "ray":             "شعاع",
    "royal":           "ملكي",
    "princess":        "أميرة",
    "crown":           "تاج",
    "jewel":           "جوهرة",
    "dream":           "حلم",
    "beauty":          "جمال",
    "dolphin":         "دلفين",
    "moon":            "قمر",
    "pearl":           "لؤلؤة",
    "golden":          "ذهبي",
    "silver":          "فضي",
    "explorer":        "مستكشف",
    "majesty":         "جلالة",
    "glory":           "مجد",
    "splendor":        "روعة",
    "emperor":         "إمبراطور",
    "empire":          "إمبراطورية",
    "dahabiya":        "الداهبية",
    "philae":          "فيلة",
    "sunray":          "صن راي",
    "sun ray":         "صن راي",
    "eagle":           "نسر",
    "falcon":          "صقر",
    "lotus":           "لوتس",
    "dawn":            "فجر",
    "horizon":         "أفق",
    "voyage":          "رحلة",
    "journey":         "مسيرة",
    "odyssey":         "ملحمة",
    "legend":          "أسطورة",
    "discovery":       "اكتشاف",
    "crystal":         "كريستال",
    "coral":           "مرجاني",
    "majestic":        "فخم",
    "grand":           "عظيم",
    "classic":         "كلاسيكي",
    "pride":           "فخر",
    "american":        "الأمريكية",
    "egyptian":        "المصرية",
    "eastern":         "الشرقية",
    "western":         "الغربية",
}

_EXACT_ONLY = {"maremagnum", "india.kgm"}


def translate_cruise_name(name: str) -> str:
    """
    Translate a cruise ship / itinerary name to Arabic using word-level keyword matching.
    Drops noise tokens (ms/mv/ss/cruise/cruises/the) and translates recognizable English words.
    Returns empty string if nothing meaningful maps (caller should keep original).
    """
    if not name or not name.strip():
        return ""
    clean = name.strip()
    lower = clean.lower()

    # 1. Exact full-name match in static map
    if lower in _STATIC and lower not in _EXACT_ONLY:
        return _STATIC[lower]

    # 2. Word-by-word translation
    _DROP = {"ms", "mv", "ss", "the", "cruise", "cruises", "ship", "line", "el"}
    words = lower.split()
    parts = []
    changed = False
    for w in words:
        if w in _DROP:
            changed = True
            continue
        if w in _STATIC and w not in _EXACT_ONLY:
            parts.append(_STATIC[w])
            changed = True
        else:
            parts.append(w)
    if changed and parts:
        return " ".join(parts)

    return ""


def translate_to_arabic(text: str, static_only: bool = False) -> str:
    """
    Translate an English term to Arabic.
    Priority: static map → MyMemory API (skipped when static_only=True) → empty string.

    Use static_only=True at server startup to avoid blocking HTTP calls.
    """
    if not text or not text.strip():
        return ""

    clean = text.strip()
    lower = clean.lower()

    # 1. Exact match in static map
    if lower in _STATIC:
        return _STATIC[lower]

    # 2. Substring match (e.g. "Mid Range" contains "mid range")
    for key, val in _STATIC.items():
        if key not in _EXACT_ONLY and key in lower:
            return val

    if static_only:
        return ""

    # 3. MyMemory free API — no API key required, stdlib only
    try:
        params = urllib.parse.urlencode({"q": clean, "langpair": "en|ar"})
        url = f"https://api.mymemory.translated.net/get?{params}"
        req = urllib.request.Request(url, headers={"User-Agent": "iCruise/1.0"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        translated = (data.get("responseData") or {}).get("translatedText", "").strip()
        # Reject if the API echoed back the same text untranslated
        if translated and translated.lower() != lower:
            return translated
    except Exception:
        pass

    return ""
