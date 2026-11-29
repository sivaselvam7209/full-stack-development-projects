import { transliterateToArabic } from "./liveTranslate";

export const AR_COMMON_NAMES = {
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
  "neha": "نيها"
};

export const arPassengerName = (value) => {
  if (!value) return value;
  const str = String(value).trim();
  if (!str) return str;
  if (/[؀-ۿ]/.test(str)) return str;

  const tokens = str.split(/(\s+|-)/);
  const result = tokens.map((token) => {
    if (!token || /^\s+$/.test(token) || token === "-") return token;
    const lower = token.toLowerCase();
    if (AR_COMMON_NAMES[lower]) return AR_COMMON_NAMES[lower];
    return transliterateToArabic(token);
  });
  return result.join("");
};

export const AR_DEST = {
  // Egyptian destinations
  "Luxor":           "الأقصر",
  "Aswan":           "أسوان",
  "Abu Simbel":      "أبو سمبل",
  "Cairo":           "القاهرة",
  "Alexandria":      "الإسكندرية",
  "Nile":            "النيل",
  "Lake Nasser":     "بحيرة ناصر",
  "Red Sea":         "البحر الأحمر",
  "Mediterranean":   "البحر المتوسط",
  "Hurghada":        "الغردقة",
  "Sharm":           "شرم الشيخ",
  "Sharm El Sheikh": "شرم الشيخ",
  "Suez":            "السويس",
  "Port Said":       "بورسعيد",
  "Marsa Alam":      "مرسى علم",
  "Nubia":           "النوبة",
  "Kom Ombo":        "كوم أمبو",
  "Edfu":            "إدفو",
  "Esna":            "إسنا",
  "Dendera":         "دندرة",
  "Karnak":          "الكرنك",
  "Philae":          "فيلة",
  "Abu Qir":         "أبو قير",
  "Rashid":          "رشيد",
  "Damietta":        "دمياط",
  "Ismailia":        "الإسماعيلية",
  "Tanta":           "طنطا",
  // Countries
  "Egypt":           "مصر",
  "Canada":          "كندا",
  "Mexico":          "المكسيك",
  "Maxico":          "المكسيك",
  "USA":             "الولايات المتحدة",
  "America":         "أمريكا",
  "England":         "إنجلترا",
  "UK":              "المملكة المتحدة",
  "Britain":         "بريطانيا",
  "France":          "فرنسا",
  "Italy":           "إيطاليا",
  "Spain":           "إسبانيا",
  "Greece":          "اليونان",
  "Turkey":          "تركيا",
  "UAE":             "الإمارات",
  "Saudi Arabia":    "المملكة العربية السعودية",
  "Jordan":          "الأردن",
  "India":           "الهند",
  "Russia":          "روسيا",
  "China":           "الصين",
  "Japan":           "اليابان",
  "Germany":         "ألمانيا",
  "Australia":       "أستراليا",
  "Brazil":          "البرازيل",
  "Portugal":        "البرتغال",
  "Netherlands":     "هولندا",
  "Switzerland":     "سويسرا",
  "Malaysia":        "ماليزيا",
  "Indonesia":       "إندونيسيا",
  "Thailand":        "تايلاند",
  "Morocco":         "المغرب",
  "Tunisia":         "تونس",
  "Algeria":         "الجزائر",
  "Libya":           "ليبيا",
  "Sudan":           "السودان",
  // US States / Cities (including common typos from test data)
  "California":      "كاليفورنيا",
  "Washington":      "واشنطن",
  "Washingto":       "واشنطن",
  "Washignto":       "واشنطن",
  "New York":        "نيويورك",
  "Florida":         "فلوريدا",
  "Texas":           "تكساس",
  // World cities
  "Dubai":           "دبي",
  "Istanbul":        "إسطنبول",
  "Paris":           "باريس",
  "Rome":            "روما",
  "Athens":          "أثينا",
  "London":          "لندن",
  "Barcelona":       "برشلونة",
  "Amsterdam":       "أمستردام",
  "Berlin":          "برلين",
  "Madrid":          "مدريد",
  "Vienna":          "فيينا",
  "Prague":          "براغ",
  "Budapest":        "بودابست",
  "Lisbon":          "لشبونة",
  "Moscow":          "موسكو",
  "Mascow":          "موسكو",
  "Moskva":          "موسكو",
  "Vladimir":        "فلاديمير",
  "Viladimir":       "فلاديمير",
  "Chennai":         "تشيناي",
  "Mumbai":          "مومباي",
  "Delhi":           "دلهي",
  "Bangalore":       "بنغالور",
  "Kolkata":         "كولكاتا",
  "Singapore":       "سنغافورة",
  "Bangkok":         "بانكوك",
  "Tokyo":           "طوكيو",
  "Beijing":         "بكين",
  "Shanghai":        "شنغهاي",
  "Sydney":          "سيدني",
  "Maldives":        "المالديف",
  "Bali":            "بالي",
  "Phuket":          "فوكيت",
  "Kuala Lumpur":    "كوالالمبور",
  "Hong Kong":       "هونغ كونغ",
  "Seoul":           "سيول",
  "Casablanca":      "الدار البيضاء",
  "Marrakech":       "مراكش",
  "Tunis":           "تونس العاصمة",
  "Nairobi":         "نيروبي",
  "Cape Town":       "كيب تاون",
  "New Orleans":     "نيو أورليانز",
  "Miami":           "ميامي",
  "Los Angeles":     "لوس أنجلوس",
  "Chicago":         "شيكاغو",
  "San Francisco":   "سان فرانسيسكو",
  "Boston":          "بوسطن",
  "Seattle":         "سياتل",
  "Maremagnum":      "ماري ماغنوم",
  "india.kgm":       "الهند.كي جي إم",
};

const REPORTED_DESTINATION_FIXES = new Set(["maremagnum", "india.kgm"]);

// Common cruise line / cruise name translations
export const AR_CRUISE_LINE = {
  "Nile Cruises":        "رحلات النيل",
  "Lake Nasser Cruises": "رحلات بحيرة ناصر",
  "Dahabiya":            "الداهبية",
  "Other":               "أخرى",
};

export const AR_DUR = {
  "Short":   "قصيرة",
  "Medium":  "متوسطة",
  "Long":    "طويلة",
  "Brief":   "قصيرة",
  "Extended":"طويلة",
  "Weekend": "عطلة نهاية الأسبوع",
};

export const AR_BUD = {
  "Small":        "اقتصادي",
  "Medium Range": "متوسط",
  "Luxury":       "فاخر",
  "Budget":       "اقتصادي",
  "Economy":      "اقتصادي",
  "Standard":     "قياسي",
  "Basic":        "أساسي",
  "Mid":          "متوسط",
  "Middle":       "متوسط",
  "Premium":      "متميز",
  "High":         "راقي",
  "Ultra":        "فاخر جداً",
  "Affordable":   "معقول",
  "Moderate":     "معتدل",
};

export const AR_STYLE = {
  "Family":      "عائلية",
  "Luxury":      "فاخرة",
  "Adventure":   "مغامرة",
  "Relaxation":  "استرخاء",
  "Relax":       "استرخاء",
  "Solo":        "منفردة",
  "Romantic":    "رومانسية",
  "Cultural":    "ثقافية",
  "Wildlife":    "طبيعة",
  "Wellness":    "صحية",
  "Honeymoon":   "شهر عسل",
  "Business":    "أعمال",
  "Group":       "جماعية",
  "Couple":      "للأزواج",
  "Heritage":    "تراثية",
  "Historical":  "تاريخية",
  "Spiritual":   "روحانية",
  "Eco":         "بيئية",
  "Budget":      "اقتصادية",
};

// Case-insensitive destination lookup with fuzzy prefix fallback.
export const arDest = (value) => {
  if (!value) return value;
  const str = String(value).trim();

  // 1. Exact match
  if (AR_DEST[str]) return AR_DEST[str];

  // 2. Case-insensitive exact match
  const lower = str.toLowerCase();
  const exactKey = Object.keys(AR_DEST).find((k) => k.toLowerCase() === lower);
  if (exactKey) return AR_DEST[exactKey];

  // 3. Prefix fuzzy match (first 6 chars) — catches typos like "washignto" → "washington"
  if (lower.length >= 5) {
    const prefix = lower.substring(0, 6);
    const fuzzyKey = Object.keys(AR_DEST).find(
      (k) => !REPORTED_DESTINATION_FIXES.has(k.toLowerCase()) &&
        (k.toLowerCase().startsWith(prefix) || prefix.startsWith(k.toLowerCase().substring(0, 6)))
    );
    if (fuzzyKey) return AR_DEST[fuzzyKey];
  }

  return str;
};

export const arDestDisplay = (value, storedArabic) => {
  const key = String(value || "").trim().toLowerCase();
  if (REPORTED_DESTINATION_FIXES.has(key)) return arDest(value);
  return storedArabic;
};

// Translate a cruise line name
export const arCruiseLine = (value) => {
  if (!value) return value;
  if (AR_CRUISE_LINE[value]) return AR_CRUISE_LINE[value];
  const lower = value.toLowerCase();
  const key = Object.keys(AR_CRUISE_LINE).find((k) => k.toLowerCase() === lower);
  return key ? AR_CRUISE_LINE[key] : arDest(value);
};

// Returns Arabic translation by checking if value contains any known English keyword.
export const arLookup = (map, value) => {
  if (!value) return value;
  for (const [en, ar] of Object.entries(map)) {
    if (value.toLowerCase().includes(en.toLowerCase())) return ar;
  }
  return value;
};

// Known Egyptian cruise ship names → Arabic
const AR_CRUISE = {
  "Nile Star":             "نجمة النيل",
  "Nile Star Cruise":      "رحلة نجمة النيل",
  "Nile Dream":            "حلم النيل",
  "Nile Beauty":           "جمال النيل",
  "Nile Moon":             "قمر النيل",
  "Nile Pearl":            "لؤلؤة النيل",
  "Nile Dolphin":          "دلفين النيل",
  "Nile Emperor":          "إمبراطور النيل",
  "Nile Jewel":            "جوهرة النيل",
  "Nile Explorer":         "مستكشف النيل",
  "Nile Majesty":          "جلالة النيل",
  "Nile Glory":            "مجد النيل",
  "Dahabiya":              "الداهبية",
  "Philae":                "فيلة",
  "MS Philae":             "م.س فيلة",
  "Eugenie":               "يوجيني",
  "MS Eugenie":            "م.س يوجيني",
  "Prince Abbas":          "الأمير عباس",
  "MS Prince Abbas":       "م.س الأمير عباس",
  "Kasr Ibrim":            "قصر إبريم",
  "MS Kasr Ibrim":         "م.س قصر إبريم",
  "Crown Jewel":           "التاج الجوهرة",
  "Royal Princess":        "الأميرة الملكية",
  "MS Royal Princess":     "م.س الأميرة الملكية",
  "MS Sunray":             "م.س صن راي",
  "MS Sun Ray":            "م.س صن راي",
  "Sunray":                "صن راي",
  "Sun Ray":               "صن راي",
  "Lake Nasser Explorer":  "مستكشف بحيرة ناصر",
  "Golden Tulip":          "التوليب الذهبي",
  "Silver Oasis":          "الواحة الفضية",
  "Blue Shadow":           "الظل الأزرق",
  "Desert Rose":           "وردة الصحراء",
  "River Royale":          "ملكية النهر",
};

// Word-level keyword map for cruise name translation
const CRUISE_WORD_MAP = {
  nile: "النيل", star: "نجمة", sun: "شمس", ray: "شعاع",
  royal: "ملكي", princess: "أميرة", crown: "تاج", jewel: "جوهرة",
  dream: "حلم", beauty: "جمال", dolphin: "دلفين", moon: "قمر",
  pearl: "لؤلؤة", golden: "ذهبي", silver: "فضي", explorer: "مستكشف",
  majesty: "جلالة", glory: "مجد", splendor: "روعة", oasis: "واحة",
  emperor: "إمبراطور", empire: "إمبراطورية", harmony: "انسجام",
  serenity: "هدوء", radiance: "إشعاع", prestige: "مكانة",
  lake: "بحيرة", nasser: "ناصر", luxor: "الأقصر", aswan: "أسوان",
  pharaoh: "فرعون", sphinx: "أبو الهول", pyramid: "هرم",
  rose: "وردة", desert: "صحراء", shadow: "ظل", tulip: "توليب",
  river: "نهر", royale: "ملكية", blue: "أزرق",
  eagle: "نسر", falcon: "صقر", hawk: "باز", lotus: "لوتس",
  dawn: "فجر", dusk: "غسق", aurora: "أورورا", horizon: "أفق",
  voyage: "رحلة", journey: "مسيرة", odyssey: "ملحمة",
  legend: "أسطورة", discovery: "اكتشاف", adventure: "مغامرة",
  crystal: "كريستال", sapphire: "ياقوت", emerald: "زمرد",
  ivory: "عاجي", amber: "كهرماني", coral: "مرجاني",
  majestic: "فخم", grand: "عظيم", classic: "كلاسيكي",
  heritage: "تراث", glory: "مجد", pride: "فخر",
  american: "الأمريكية", egyptian: "المصرية", eastern: "الشرقية",
  western: "الغربية", southern: "الجنوبية", northern: "الشمالية",
  ms: "", mv: "", ss: "",
};

// Translate a cruise ship/itinerary name to Arabic.
// Tries exact match → keyword-by-keyword → original name.
export const arCruiseName = (name) => {
  if (!name) return name;
  const str = String(name).trim();

  // 1. Exact match (case-insensitive)
  const lower = str.toLowerCase();
  const exactKey = Object.keys(AR_CRUISE).find((k) => k.toLowerCase() === lower);
  if (exactKey) return AR_CRUISE[exactKey];

  // 2. Word-by-word keyword translation
  const words = str.split(/\s+/);
  let changed = false;
  const parts = words.map((w) => {
    const wl = w.toLowerCase();
    if (CRUISE_WORD_MAP[wl] !== undefined) {
      changed = true;
      return CRUISE_WORD_MAP[wl]; // may be "" for prefixes like "ms"
    }
    return w;
  }).filter((w) => w !== "");
  if (changed) return parts.join(" ").trim();

  // 3. Fall back: return original (proper nouns kept as-is)
  return str;
};
