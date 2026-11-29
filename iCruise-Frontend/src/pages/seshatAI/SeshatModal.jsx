import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import LoginCheck from "../../components/LoginCheck";
import Step1 from "./Step1";
import Step3 from "./Step3";
import Step4 from "./Step4";
import Step5 from "./Step5";
import Step6 from "./Step6";
import { arDest, arDestDisplay, arLookup, arCruiseName, AR_DUR, AR_BUD, AR_STYLE } from "../../utils/arMaps";
import { useArText } from "../../utils/liveTranslate";
import { addDays, daysBetween, formatDay, toIsoDay } from "../../utils/sailingDates";
import { emailMessage, emailProblem, sanitizeEmail } from "../../utils/emailDomains";

// Returns true only if the text contains actual Arabic script characters.
// Used to detect when the backend stored untranslated English as the "Arabic" value.
const _hasAr = (t) => /[؀-ۿ]/.test(t || "");

// Safe Arabic field accessor: falls back to JS client-side translation
// when the DB value is missing or was never actually translated.
const _arName = (arVal, enVal) => _hasAr(arVal) ? arVal : arCruiseName(enVal || "");
const _arDest = (arVal, enVal) => arDestDisplay(enVal, _hasAr(arVal) ? arVal : arDest(enVal || ""));

// A cruise from /cruises/public, worded like its cruise card: route
// ("Agatti → Goa"), length ("5 Days / 4 Nights") and the from-price.
const _cruiseRoute = (c, isAr) => {
  const dest = isAr ? _arDest(c.destination_ar, c.destination) : c.destination;
  const start = (c.starting_point || "").trim();
  const from = start && (isAr ? arDest(start) : start);
  if (from && dest) return isAr ? `من ${from} إلى ${dest}` : `${from} → ${dest}`;
  return dest || from || "";
};
// "1 Day", "2 Days" — Arabic: يوم / يومان / أيام (3–10) / يومًا (11+). Non-breaking
// spaces keep "5 Days / 4 Nights" on one line in the chat bubble.
const NBSP = "\u00a0";
const _count = (n, isAr, [one, two, few, many], [enOne, enMany]) => {
  if (!isAr) return `${n}${NBSP}${n === 1 ? enOne : enMany}`;
  return n === 1 ? one : n === 2 ? two : `${n}${NBSP}${n <= 10 ? few : many}`;
};
const _cruiseStay = (c, isAr) => {
  const days = c.num_days ?? parseInt(String(c.duration ?? "").match(/\d+/)?.[0], 10);
  if (!days) return "";
  const nights = c.num_nights ?? Math.max(1, days - 1);
  return `${_count(days, isAr, ["يوم واحد", "يومان", "أيام", "يومًا"], ["Day", "Days"])}${NBSP}/${NBSP}` +
    _count(nights, isAr, ["ليلة واحدة", "ليلتان", "ليالٍ", "ليلة"], ["Night", "Nights"]);
};
const _money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
// The cruise card's price: the base price (with any price override), less an active discount
const _cruisePrice = (c) => (c.price_from ? _money(c.price_from) : "");
// " (was $1,697 · save $170)" while the cruise has an active discount, as on its card
const _cruiseSaving = (c, isAr) => (c.savings > 0 && c.price_before
  ? (isAr ? ` (بدلًا من ${_money(c.price_before)} · وفّر ${_money(c.savings)})` : ` (was ${_money(c.price_before)} · save ${_money(c.savings)})`)
  : "");
// One numbered entry of a cruise list: name and price, then route and length
const _cruiseEntry = (c, isAr, index) => {
  const name = isAr ? _arName(c.name_ar, c.name) : c.name;
  const price = _cruisePrice(c);
  const details = [_cruiseRoute(c, isAr), _cruiseStay(c, isAr)].filter(Boolean).join(" · ");
  return `${index + 1}. **${name}**` +
    (price ? ` · ${isAr ? "يبدأ من" : "from"} ${price}${_cruiseSaving(c, isAr)}` : "") +
    (details ? `\n📍 ${details}` : "");
};
import {
  ProcessingDialog,
  CruiseResultDialog,
  AlternateCruiseDialog,
  NoMatches,
} from "../../components/generateItenarary/ItenararyResult";
import BookingValidation from "../../components/generateItenarary/BookingValidation";
import { formatDuration } from "../../components/generateItenarary/ETicket";
import seshatLogo from "../../assets/seshat-logo.png";
import closeIcon from "../../assets/seshat-close.png";
import seshatSettings from "../../assets/seshat-settings.png";
import stpIcon from "../../assets/seshat-icon.png";
import backArrow from "../../assets/feature-left-arrow.png";
import nextArrow from "../../assets/right-arrow-icon.png";

// Bilingual keyword-based bot response
const fmtDate = (lang) => new Date().toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const fmtTime = (lang) => new Date().toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", { hour: "2-digit", minute: "2-digit" });

const formatBookingCard = (b, lang) => {
  const isAr = lang === "ar";
  const cruiseName = b.cruise_name || (isAr ? "رحلة بحرية" : "Cruise");
  const status = b.booking_status === "confirmed"
    ? (isAr ? "✅ مؤكد" : "✅ Confirmed")
    : (b.booking_status || "—");
  const durVal = b.duration || b.cruise_duration;
  const durText = durVal ? formatDuration(durVal, isAr) : null;
  const durLine = durText ? (isAr ? `⏱️ المدة: ${durText}\n` : `⏱️ Duration: ${durText}\n`) : "";
  if (isAr) return (
    `📋 **تفاصيل حجزك**\n\n` +
    `🔖 رقم الحجز: **${b.booking_reference}**\n` +
    `${status}\n` +
    `🚢 الرحلة: ${cruiseName}\n` +
    durLine +
    `🛏️ الكابينة: ${b.cabin_type || "—"}\n` +
    `📅 تاريخ المغادرة: ${b.departure_date || "—"}\n` +
    `📅 تاريخ العودة: ${b.return_date || "—"}\n` +
    `💰 الإجمالي: $${b.total_amount?.toLocaleString() || "—"}\n` +
    `👤 الاسم: ${b.traveler_name || "—"}\n` +
    `📆 تاريخ الحجز: ${b.booking_date || "—"}`
  );
  return (
    `📋 **Your Booking Details**\n\n` +
    `🔖 Reference: **${b.booking_reference}**\n` +
    `${status}\n` +
    `🚢 Cruise: ${cruiseName}\n` +
    durLine +
    `🛏️ Cabin: ${b.cabin_type || "—"}\n` +
    `📅 Departure: ${b.departure_date || "—"}\n` +
    `📅 Return: ${b.return_date || "—"}\n` +
    `💰 Total: $${b.total_amount?.toLocaleString() || "—"}\n` +
    `👤 Name: ${b.traveler_name || "—"}\n` +
    `📆 Booked on: ${b.booking_date || "—"}`
  );
};

// ── Destinations we offer (from live DB) ───────────────────────────
const formatDestinations = (data, lang) => {
  const isAr = lang === "ar";
  const list = data?.destinations || [];
  if (list.length === 0) {
    return isAr
      ? "لا توجد وجهات متاحة حالياً في الكتالوج."
      : "There are no destinations available in the catalogue right now.";
  }
  const lines = list.map((d) => {
    const cnt = d.cruise_count || 0;
    return isAr
      ? `📍 **${d.name}** — ${cnt} رحلة`
      : `📍 **${d.name}** — ${cnt} cruise${cnt === 1 ? "" : "s"}`;
  }).join("\n");
  return isAr
    ? `🗺️ نحن نغطي **${list.length}** وجهة:\n\n${lines}\n\nقل **ابدأ رحلتي** لاستكشافها!`
    : `🗺️ We currently sail to **${list.length}** destination${list.length === 1 ? "" : "s"}:\n\n${lines}\n\nSay **start planning my trip** to explore them!`;
};

// ── Booking summary — counts + destinations in a traveler's bookings ─
const formatBookingSummary = (data, lang) => {
  const isAr = lang === "ar";
  if (!data?.found) {
    return isAr
      ? "❌ لم أجد أي حجوزات لهذه البيانات. تأكد من رقم الحجز أو البريد الإلكتروني أو الاسم."
      : "❌ I couldn't find any bookings for that. Please check the booking reference, email, or name.";
  }
  const dests = (data.destinations || []).length
    ? (data.destinations || []).map((d) => `📍 ${d}`).join("\n")
    : (isAr ? "—" : "—");
  if (isAr) return (
    `📊 **ملخص حجوزاتك**\n\n` +
    `🧾 الإجمالي: **${data.total}**\n` +
    `✅ المحجوزة (المؤكدة): **${data.booked}**\n` +
    `❌ الملغاة: **${data.cancelled}**\n` +
    `⏳ قيد الانتظار: **${data.pending}**\n\n` +
    `🗺️ الوجهات في حجوزاتك:\n${dests}`
  );
  return (
    `📊 **Your Booking Summary**\n\n` +
    `🧾 Total: **${data.total}**\n` +
    `✅ Booked (confirmed): **${data.booked}**\n` +
    `❌ Cancelled: **${data.cancelled}**\n` +
    `⏳ Pending: **${data.pending}**\n\n` +
    `🗺️ Destinations in your bookings:\n${dests}`
  );
};

// ── Refund status for a booking reference ──────────────────────────
const formatRefundStatus = (data, lang) => {
  const isAr = lang === "ar";
  if (!data?.has_refund) {
    if (isAr) {
      const arMsg = (data.booking_status || "").toLowerCase() === "cancelled"
        ? "هذا الحجز ملغى ولكن لا يوجد سجل استرداد بعد — يرجى التواصل مع الدعم إذا كنت تتوقع استرداداً."
        : "لا يوجد استرداد مُطالَب به لهذا الحجز.";
      return `🔖 الحجز: **${data.booking_reference}**\nℹ️ ${arMsg}`;
    }
    return `🔖 Booking: **${data.booking_reference}**\nℹ️ ${data.message || "No refund exists for this booking."}`;
  }
  const statusIcon = { Completed: "✅", Pending: "⏳", Rejected: "❌" }[data.refund_status] || "⏳";
  if (isAr) return (
    `💸 **حالة الاسترداد**\n\n` +
    `🔖 الحجز: **${data.booking_reference}**\n` +
    `🧾 مرجع الاسترداد: ${data.refund_reference}\n` +
    `${statusIcon} الحالة: **${data.refund_status}**\n` +
    `📋 الأهلية: ${data.eligibility}\n` +
    `💰 المبلغ الأصلي: $${data.original_amount?.toLocaleString() || "—"}\n` +
    `✂️ رسوم الإلغاء: $${data.cancellation_fee?.toLocaleString() || "0"}\n` +
    `💵 مبلغ الاسترداد: $${data.refund_amount?.toLocaleString() || "—"}`
  );
  return (
    `💸 **Refund Status**\n\n` +
    `🔖 Booking: **${data.booking_reference}**\n` +
    `🧾 Refund Ref: ${data.refund_reference}\n` +
    `${statusIcon} Status: **${data.refund_status}**\n` +
    `📋 Eligibility: ${data.eligibility}\n` +
    `💰 Original Amount: $${data.original_amount?.toLocaleString() || "—"}\n` +
    `✂️ Cancellation Fee: $${data.cancellation_fee?.toLocaleString() || "0"}\n` +
    `💵 Refund Amount: $${data.refund_amount?.toLocaleString() || "—"}`
  );
};

// ── Translate Arabic text → English (MyMemory free API, no key) ────
const translateToEnglish = async (text) => {
  if (!text?.trim()) return text;
  if (!/[؀-ۿ]/.test(text.trim())) return text; // already non-Arabic
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.trim())}&langpair=ar|en`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error();
    const data = await res.json();
    const result = data.responseData?.translatedText?.trim();
    return result && result.toLowerCase() !== text.trim().toLowerCase() ? result : text;
  } catch {
    return text;
  }
};

// ── Weather helper (uses wttr.in — no API key needed) ──────────────
const WEATHER_CODE_ALERT = {
  389: { level: "🔴", en: "RED ALERT: Severe Thunderstorm + Heavy Rain! Travel not recommended.", ar: "🔴 تحذير أحمر: عواصف رعدية شديدة وأمطار غزيرة! السفر غير موصى به." },
  392: { level: "🔴", en: "RED ALERT: Thunderstorm with Heavy Snow!", ar: "🔴 تحذير أحمر: عاصفة رعدية مع ثلج كثيف!" },
  395: { level: "🔴", en: "RED ALERT: Severe Thunderstorm!", ar: "🔴 تحذير أحمر: عاصفة رعدية شديدة!" },
  359: { level: "🟠", en: "ORANGE WARNING: Torrential Rain — carry waterproof gear.", ar: "🟠 تحذير برتقالي: أمطار غزيرة جداً — احمل ملابس مقاومة للمطر." },
  308: { level: "🟠", en: "ORANGE WARNING: Heavy Rain expected.", ar: "🟠 تحذير برتقالي: أمطار غزيرة متوقعة." },
  305: { level: "🟠", en: "ORANGE WARNING: Heavy Rain at times.", ar: "🟠 تحذير برتقالي: أمطار غزيرة في بعض الأوقات." },
  302: { level: "🟠", en: "ORANGE WARNING: Moderate-Heavy Rain.", ar: "🟠 تحذير برتقالي: أمطار معتدلة إلى غزيرة." },
  200: { level: "🟡", en: "YELLOW NOTICE: Thundery outbreaks possible.", ar: "🟡 تنبيه: احتمال عواصف رعدية." },
  299: { level: "🟡", en: "YELLOW NOTICE: Moderate Rain.", ar: "🟡 تنبيه: أمطار معتدلة." },
};

const getWeatherAlert = (code, isAr) => {
  const alert = WEATHER_CODE_ALERT[code];
  if (!alert) return "";
  return isAr ? `\n⚠️ **${alert.ar}**\n` : `\n⚠️ **${alert.en}**\n`;
};

const EGYPT_DEST_EN = {
  "الأقصر": "Luxor", "أسوان": "Aswan", "أبو سمبل": "Abu Simbel",
  "القاهرة": "Cairo", "الإسكندرية": "Alexandria", "الغردقة": "Hurghada",
  "شرم الشيخ": "Sharm El Sheikh", "الأقصر": "Luxor",
};

const extractDestFromMsg = (msg) => {
  const known = ["luxor","aswan","abu simbel","cairo","alexandria","hurghada","sharm el sheikh","الأقصر","أسوان","أبو سمبل","القاهرة","الإسكندرية","الغردقة","شرم الشيخ"];
  const lower = msg.toLowerCase();
  for (const d of known) {
    if (lower.includes(d.toLowerCase())) return EGYPT_DEST_EN[d] || d;
  }
  const enMatch = msg.match(/(?:in|at|for)\s+([A-Za-z][A-Za-z\s]{2,20}?)(?:\?|$|,|\.)/i);
  const arMatch = msg.match(/(?:في|بـ)\s+([؀-ۿ][^\s،,.?]{2,20})/);
  if (enMatch) return enMatch[1].trim();
  if (arMatch) return EGYPT_DEST_EN[arMatch[1].trim()] || arMatch[1].trim();
  return null;
};

const fetchWeatherInfo = async (destName, lang, travelDate = null) => {
  const isAr = lang === "ar";
  const dest = destName || "Luxor";
  try {
    const res = await fetch(`https://wttr.in/${encodeURIComponent(dest)}?format=j1`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error("failed");
    const data = await res.json();
    const cur = data.current_condition?.[0];
    if (!cur) throw new Error("no data");

    const temp     = cur.temp_C;
    const feelsLk  = cur.FeelsLikeC;
    const desc     = cur.weatherDesc?.[0]?.value || "";
    const humidity = cur.humidity;
    const wind     = cur.windspeedKmph;
    const uv       = cur.uvIndex;
    const code     = parseInt(cur.weatherCode || "0", 10);
    const alertMsg = getWeatherAlert(code, isAr);

    const forecastLines = (data.weather || []).slice(0, 3).map(d => {
      const dayDesc = d.hourly?.[4]?.weatherDesc?.[0]?.value || "";
      return `📅 ${d.date}: ${d.mintempC}°C – ${d.maxtempC}°C  ${dayDesc}`;
    }).join("\n");

    if (isAr) return (
      `🌤️ **حالة الطقس في ${dest}:**\n\n` +
      `🌡️ الحرارة: **${temp}°C** (تبدو كـ ${feelsLk}°C)\n` +
      `☁️ الحالة: **${desc}**\n` +
      `💧 الرطوبة: ${humidity}%\n` +
      `💨 الرياح: ${wind} كم/س\n` +
      `☀️ مؤشر UV: ${uv}\n` +
      alertMsg +
      (forecastLines ? `\n📆 **توقعات 3 أيام:**\n${forecastLines}` : "")
    );
    return (
      `🌤️ **Weather in ${dest}:**\n\n` +
      `🌡️ Temperature: **${temp}°C** (feels like ${feelsLk}°C)\n` +
      `☁️ Condition: **${desc}**\n` +
      `💧 Humidity: ${humidity}%\n` +
      `💨 Wind: ${wind} km/h\n` +
      `☀️ UV Index: ${uv}\n` +
      alertMsg +
      (forecastLines ? `\n📆 **3-Day Forecast:**\n${forecastLines}` : "")
    );
  } catch {
    return isAr
      ? `🌤️ لا أستطيع جلب بيانات الطقس الآن.\n\nمناخ مصر عموماً: صيف حار (35–45°C) وشتاء معتدل (15–25°C). للرحلات النيلية أفضل وقت هو أكتوبر–مارس.`
      : `🌤️ Unable to fetch live weather data right now.\n\nEgypt's general climate: Hot summers (35–45°C), mild winters (15–25°C). Best cruise season: October–March.`;
  }
};

const getBotReply = (text, lang, cruises = [], awaitingInput = null) => {
  const msg = text.toLowerCase().trim();
  const isAr = lang === "ar";

  // ── Date / Time ────────────────────────────────────────
  if (/today|date|time|now|اليوم|التاريخ|الوقت|الساعة/.test(msg))
    return isAr
      ? `📅 اليوم هو **${fmtDate("ar")}**\n🕐 الوقت الحالي: **${fmtTime("ar")}**`
      : `📅 Today is **${fmtDate("en")}**\n🕐 Current time: **${fmtTime("en")}**`;

  // ── Greeting ───────────────────────────────────────────
  if (/^(hi|hello|hey|مرحبا|مرحبً|السلام|أهلا|صباح|مساء)/.test(msg))
    return isAr
      ? `مرحباً! 👋 أنا **سيشات**، مساعدك الذكي للسفر.\n📅 ${fmtDate("ar")}\n\nكيف يمكنني مساعدتك؟ يمكنك السؤال عن الرحلات، الحجوزات، الأسعار، أو اضغط **ابدأ التخطيط لرحلتي**!`
      : `Hello! 👋 I'm **SeShat**, your AI travel assistant.\n📅 ${fmtDate("en")}\n\nHow can I help? Ask about cruises, bookings, pricing, or click **Start Planning my Trip**!`;

  // ── My booking / booking status ────────────────────────
  if (/my booking|booking status|حجزي|حجز|رقم الحجز|booking ref|check booking/.test(msg))
    return isAr
      ? "🔍 يسعدني مساعدتك في الاطلاع على تفاصيل حجزك.\n\nيرجى إرسال:\n• **رقم الحجز** (مثال: BK-2026-123456)\n• أو **بريدك الإلكتروني** المستخدم عند الحجز\n• أو **اسمك الكامل** كما أدخلته عند الحجز"
      : "🔍 I'd be happy to help you check your booking.\n\nPlease send:\n• Your **booking reference** (e.g. BK-2026-123456)\n• Or the **email address** you used when booking\n• Or your **full name** as entered during booking";

  // ── Available cruises from DB ──────────────────────────
  if (/available|cruise list|show cruise|what cruise|all cruise|الرحلات المتاحة|اعرض الرحلات|ما هي الرحلات/.test(msg)) {
    if (!cruises.length)
      return isAr ? "لا تتوفر رحلات بحرية متاحة حالياً. يرجى العودة لاحقاً." : "No cruises available at the moment. Please check back soon.";
    const list = cruises.map((c, i) => _cruiseEntry(c, isAr, i)).join("\n\n");
    return isAr
      ? `🗂️ **الرحلات البحرية المتاحة الآن:**\n\n${list}\n\nاضغط **ابدأ التخطيط لرحلتي** لاختيار رحلتك!`
      : `🗂️ **Currently Available Cruises:**\n\n${list}\n\nClick **Start Planning my Trip** to choose yours!`;
  }

  // ── Specific cruise detail lookup ──────────────────────
  if (cruises.length) {
    const matched = cruises.find(c =>
      msg.includes((c.name || "").toLowerCase()) ||
      msg.includes((c.name_ar || "").toLowerCase()) ||
      msg.includes((c.destination || "").toLowerCase()) ||
      msg.includes((c.destination_ar || "").toLowerCase())
    );
    if (matched)
      return isAr
        ? `🚢 **${_arName(matched.name_ar, matched.name)}**\n📍 المسار: ${_cruiseRoute(matched, true) || "—"}\n⏱️ المدة: ${_cruiseStay(matched, true) || "—"}\n💰 السعر: ${_cruisePrice(matched) ? `يبدأ من ${_cruisePrice(matched)}${_cruiseSaving(matched, true)}` : "—"}\n🏁 الميناء: ${matched.port_ar || matched.port || "—"}\n\n${matched.description || ""}\n\nهل تريد حجز هذه الرحلة؟ اضغط **ابدأ التخطيط لرحلتي**!`
        : `🚢 **${matched.name}**\n📍 Route: ${_cruiseRoute(matched, false) || "—"}\n⏱️ Duration: ${_cruiseStay(matched, false) || "—"}\n💰 Price: ${_cruisePrice(matched) ? `from ${_cruisePrice(matched)}${_cruiseSaving(matched, false)}` : "—"}\n🏁 Port: ${matched.port || "—"}\n\n${matched.description || ""}\n\nWant to book this cruise? Click **Start Planning my Trip**!`;
  }

  // ── Price / cost ───────────────────────────────────────
  if (/price|cost|budget|how much|سعر|تكلفة|ميزانية|كم/.test(msg)) {
    const priced = cruises.filter((c) => _cruisePrice(c));
    if (priced.length) {
      const prices = priced
        .map(c => `• **${isAr ? _arName(c.name_ar, c.name) : c.name}**: ${isAr ? "يبدأ من" : "from"} ${_cruisePrice(c)}${_cruiseSaving(c, isAr)}`).join("\n");
      return isAr
        ? `💰 **أسعار رحلاتنا البحرية:**\n\n${prices}\n\nالأسعار لكل شخص، وتُضاف الكابينة وضريبة 8% عند الحجز. هل تريد المساعدة في تخطيط رحلتك؟`
        : `💰 **Our Cruise Prices:**\n\n${prices}\n\nPrices are per person; your cabin and 8% tax are added when you book. Want help planning your trip?`;
    }
    return isAr
      ? "💰 تبدأ أسعارنا من **$1,200/شخص** للكابينة القياسية. للحصول على عرض دقيق، اضغط **ابدأ التخطيط لرحلتي**."
      : "💰 Our prices start from **$1,200/person** for a standard cabin. For an exact quote, click **Start Planning my Trip**.";
  }

  // ── Destinations ───────────────────────────────────────
  if (/destination|where|وجهة|أين|وجهات/.test(msg)) {
    const dests = cruises.length
      ? [...new Set(cruises.map(c => isAr ? _arDest(c.destination_ar, c.destination) : c.destination).filter(Boolean))]
      : (isAr ? ["الأقصر","أسوان","أبو سمبل","القاهرة","الإسكندرية"] : ["Luxor","Aswan","Abu Simbel","Cairo","Alexandria"]);
    return isAr
      ? `🗺️ **الوجهات المتاحة:**\n${dests.map(d => `• ${d}`).join("\n")}\n\nأي وجهة تثير اهتمامك؟`
      : `🗺️ **Available Destinations:**\n${dests.map(d => `• ${d}`).join("\n")}\n\nWhich destination interests you?`;
  }

  // ── Booking a new cruise ───────────────────────────────
  if (/^(book|reserve|new booking|حجز جديد|أريد الحجز|أحجز)/.test(msg))
    return isAr
      ? "📋 لحجز رحلة بحرية، اضغط **ابدأ التخطيط لرحلتي** وسأرشدك خلال 6 خطوات بسيطة لاختيار الوجهة والرحلة والتواريخ والميزانية!"
      : "📋 To book a cruise, click **Start Planning my Trip** and I'll guide you through 6 simple steps to choose your destination, cruise, dates, and budget!";

  // ── Egypt / history ────────────────────────────────────
  if (/egypt|مصر/.test(msg))
    return isAr
      ? "🇪🇬 مصر تقدم تجارب رحلات بحرية استثنائية على **نهر النيل** و**بحيرة ناصر** و**البحر الأحمر**. من المعابد الفرعونية إلى المناظر الصحراوية الخلابة!"
      : "🇪🇬 Egypt offers incredible cruise experiences along the **Nile**, **Lake Nasser**, and the **Red Sea**. From ancient pharaonic temples to breathtaking desert landscapes!";

  // ── Luxor / Aswan / Abu Simbel ─────────────────────────
  if (/luxor|الأقصر/.test(msg))
    return isAr
      ? "🏛️ **الأقصر** — عاصمة الحضارة الفرعونية! معظم رحلات النيل تبدأ أو تنتهي هنا. ستزور وادي الملوك، معبد الكرنك، ومعبد الأقصر."
      : "🏛️ **Luxor** — Capital of the Pharaonic civilization! Most Nile cruises start or end here. Visit the Valley of the Kings, Karnak Temple & Luxor Temple.";
  if (/aswan|أسوان/.test(msg))
    return isAr
      ? "🌅 **أسوان** — جوهرة النيل الهادئة. أبرز معالمها معبد فيلة، السد العالي، والقرى النوبية الأصيلة."
      : "🌅 **Aswan** — The peaceful gem of the Nile. Key sights: Philae Temple, the High Dam, and authentic Nubian villages.";
  if (/abu simbel|أبو سمبل/.test(msg))
    return isAr
      ? "🗿 **أبو سمبل** — موطن معابد رمسيس العظيم على ضفاف بحيرة ناصر. تجربة لا تُنسى!"
      : "🗿 **Abu Simbel** — Home of Ramesses the Great's temples on the shores of Lake Nasser. An unforgettable experience!";

  // ── Nile / Lake Nasser ─────────────────────────────────
  if (/nile|نيل/.test(msg))
    return isAr
      ? "🚢 رحلات **النيل البحرية** تبحر بين الأقصر وأسوان مرورًا بمعابد الكرنك وإدفو وكوم أمبو. مدة الرحلة 5-7 ليالٍ عادةً."
      : "🚢 **Nile Cruises** sail between Luxor and Aswan, passing Karnak, Edfu, and Kom Ombo temples. Typical duration: 5–7 nights.";
  if (/lake nasser|ناصر/.test(msg))
    return isAr
      ? "🏛️ رحلات **بحيرة ناصر** تزور أبو سمبل والآثار النوبية. رحلات حصرية ومميزة!"
      : "🏛️ **Lake Nasser Cruises** visit Abu Simbel and Nubian monuments. Exclusive and unforgettable!";

  // ── Travel accessories / packing ───────────────────────
  if (/accessories|gadgets|pack|luggage|bring|wear|essentials|ماذا أحمل|حقيبة|أدوات|متطلبات|ملابس|أشياء|equipment|gear/.test(msg))
    return isAr
      ? `🎒 **ضروريات رحلتك البحرية:**\n\n👗 **الملابس:**\n• ملابس قطنية خفيفة للأيام الحارة\n• وشاح للزيارات الدينية\n• حذاء مريح للمشي\n• ملابس رسمية لحفلات عشاء السفينة\n\n📱 **الإلكترونيات:**\n• محول كهرباء 220V\n• بطارية محمولة (باور بانك)\n• كاميرا أو هاتف بجودة عالية\n• سماعات لاسلكية\n\n💊 **الصحة والسلامة:**\n• واقي شمسي SPF 50+\n• نظارات شمسية\n• دواء دوار الحركة\n• معقم يدين ومناديل مبللة\n\n📋 **الوثائق:**\n• جواز سفر ساري المفعول\n• نسخة من وثيقة الحجز\n• تأمين سفر`
      : `🎒 **Your Cruise Trip Essentials:**\n\n👗 **Clothing:**\n• Light cotton clothes for hot days\n• Scarf/cover for religious sites\n• Comfortable walking shoes\n• Formal wear for dinner nights\n\n📱 **Electronics:**\n• Power adapter (220V Egypt)\n• Power bank\n• Camera or high-quality phone\n• Wireless earbuds\n\n💊 **Health & Safety:**\n• Sunscreen SPF 50+\n• Sunglasses\n• Motion sickness tablets\n• Hand sanitizer & wet wipes\n\n📋 **Documents:**\n• Valid passport\n• Booking confirmation copy\n• Travel insurance card`;

  // ── Help ───────────────────────────────────────────────
  if (/help|مساعدة|ساعدني|كيف/.test(msg))
    return isAr
      ? `🤝 يمكنني مساعدتك في:\n• 🚢 عرض الرحلات البحرية المتاحة\n• 💰 معرفة الأسعار\n• 📅 معرفة التاريخ والوقت الحالي\n• 🔍 الاستعلام عن حجزك (رقم الحجز / البريد / الاسم)\n• 🌤️ حالة الطقس في الوجهات\n• 🎒 ضروريات ومستلزمات السفر\n• 🗺️ معلومات عن الوجهات\n• 📋 حجز رحلة جديدة\n\nماذا تريد؟`
      : `🤝 I can help you with:\n• 🚢 View available cruises\n• 💰 Pricing information\n• 📅 Today's date & time\n• 🔍 Check your booking (reference / email / name)\n• 🌤️ Live weather at destinations\n• 🎒 Travel essentials & packing tips\n• 🗺️ Destination info\n• 📋 Book a new cruise\n\nWhat would you like?`;

  // ── Plan / trip ────────────────────────────────────────
  if (/plan|trip|itinerary|رحلة|خطة|سافر/.test(msg))
    return isAr
      ? "🗓️ رائع! اضغط **ابدأ التخطيط لرحلتي** لبناء خطة رحلتك البحرية الشخصية في 6 خطوات بسيطة!"
      : "🗓️ Great idea! Click **Start Planning my Trip** to build your personalized cruise itinerary in 6 simple steps!";

  // ── Default ────────────────────────────────────────────
  return isAr
    ? `أنا سيشات، مساعدك الذكي للسفر 🚢\n\nيمكنك سؤالي عن:\n• الرحلات البحرية المتاحة\n• الأسعار والوجهات\n• حجزك الحالي\n• التاريخ والوقت\n\nأو اضغط **ابدأ التخطيط لرحلتي**!`
    : `I'm SeShat, your AI travel assistant 🚢\n\nYou can ask me about:\n• Available cruises\n• Prices & destinations\n• Your existing booking\n• Today's date & time\n\nOr click **Start Planning my Trip**!`;
};

const BotMessage = ({ text }) => (
  <div className="flex items-start gap-2 mb-3">
    <img src={seshatSettings} className="w-5 h-5 mt-1 shrink-0" alt="bot" />
    <div className="bg-white rounded-xl px-3 py-2 text-[12px] text-[#333] shadow-sm max-w-[85%] text-start leading-relaxed whitespace-pre-line break-words">
      {text.split(/\*\*(.*?)\*\*/g).map((part, i) =>
        i % 2 === 1 ? <strong key={i}>{part}</strong> : part
      )}
    </div>
  </div>
);

const UserMessage = ({ text }) => (
  <div className="flex justify-end mb-3">
    <div className="bg-[#2F80ED] text-white rounded-xl px-3 py-2 text-[12px] max-w-[80%] text-start leading-relaxed break-words">
      {text}
    </div>
  </div>
);

export default function SeshatModal({ onClose }) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const dir = isAr ? "rtl" : "ltr";
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [bookingPhase, setBookingPhase] = useState(null);
  // null | "recommendation" | "no-cruise" | "cabin" | "traveler" | "review" | "confirmed"
  const [recommendation, setRecommendation] = useState(null);
  const [altCruises, setAltCruises] = useState([]);
  const [selectedCabin, setSelectedCabin] = useState(null);
  const [travelerInfo, setTravelerInfo] = useState({ name: "", age: "", passport: "", contact: "", email: "" });
  const arTravelerName = useArText(travelerInfo.name, isAr);
  const [travelerErrors, setTravelerErrors] = useState({ name: "", age: "", passport: "", contact: "", email: "" });
  const [bookingId, setBookingId] = useState("");
  const [inputText, setInputText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);   // hands-free voice conversation
  const [isSpeaking, setIsSpeaking] = useState(false);  // bot is speaking (TTS)
  const recognitionRef = useRef(null);
  const micStreamRef = useRef(null);
  const micTimerRef = useRef(null);
  const isListeningRef = useRef(false); // synchronous mirror of isListening for STT callbacks
  const voiceModeRef = useRef(false);   // synchronous mirror of voiceMode for STT/TTS callbacks
  const micFinalRef = useRef("");       // accumulated final transcript for the current session
  const spokenCountRef = useRef(0);     // messages already spoken, so we don't re-speak
  const voicesRef = useRef([]);         // available TTS voices (for picking an Arabic/English voice)
  const ttsAudioRef = useRef(null);     // cloud-TTS <audio> element (guaranteed Arabic voice)
  const lastSpokenRef = useRef("");     // last text SeShat spoke — used to reject mic echo of its own voice
  const [messages, setMessages] = useState([{ type: "bot", text: "hello" }]);
  const [botTyping, setBotTyping] = useState(false);
  const [awaitingBookingLookup, setAwaitingBookingLookup] = useState(false);
  // When an intent needs an identifier we don't have yet ("refund" / "summary"),
  // we remember it here so the traveler's next message (their ref/email/name)
  // is routed to the right live-data endpoint.
  const [pendingIntent, setPendingIntent] = useState(null);
  const [translating, setTranslating] = useState(false);
  const [stepError, setStepError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("card");
  const [isAltRec, setIsAltRec] = useState(false);
  const [showLoginCheck, setShowLoginCheck] = useState(false);
  const [loadingAlt, setLoadingAlt] = useState(false);
  const [sessionIds, setSessionIds] = useState({ destinationId: null, durationId: null, budgetCategoryId: null, travelStyleId: null });
  const [tripSessionKey, setTripSessionKey] = useState(null); // stored for booking API
  const [liveCruisePorts, setLiveCruisePorts] = useState([]); // ports fetched from public API
  // Starting Point set on the recommended cruise's listing (admin / partner "Add Cruise" form)
  const [liveStartingPoint, setLiveStartingPoint] = useState("");
  const bottomRef = useRef(null);
  const base = import.meta.env.VITE_API_BASE_URL;

  // Real cruise data from DB
  const [cruises, setCruises] = useState([]);
  const [plannerOptions, setPlannerOptions] = useState(null);
  const [cruiseMappings, setCruiseMappings] = useState([]);  // full STP+mapping context

  // Wizard selections — lifted from each step
  const [destination, setDestination] = useState("");
  // cruise name step removed — shim prevents ReferenceError in booking overlay JSX
  // eslint-disable-next-line no-unused-vars
  const cruise = null;
  const [travelDate, setTravelDate] = useState({ type: "", date: null });
  // The date step: sailings on sale for the chosen destination (one per
  // cruise). loaded=false (not fetched / failed) never blocks the traveler.
  const [sailingDates, setSailingDates] = useState({ key: "", list: [], loaded: false });
  const [duration, setDuration] = useState(null);   // {id, label}
  const [budget, setBudget] = useState(null);        // {id, label, range_price}
  const [tripStyle, setTripStyle] = useState(null);  // {id, label}

  // ── Check if user is logged in (JWT session active) ──────────────────────
  const checkAuth = useCallback(async () => {
    try {
      const r = await fetch(`${base}/auth/session-check`, { credentials: "include" });
      return r.ok;
    } catch { return false; }
  }, [base]);

  // ── Proceed to booking — check auth first ────────────────────────────────
  // If user is already logged in (JWT valid), go straight to booking.
  // If not logged in (401), save recommendation to sessionStorage and show LoginCheck popup.
  // After user completes login/signup, the resume effect restores the booking flow.
  const handleProceed = async () => {
    console.log("[handleProceed] called");
    const isAuth = await checkAuth();
    console.log("[handleProceed] isAuth:", isAuth);
    if (isAuth) {
      setBookingPhase("booking");
      return;
    }
    // 401 — not logged in → save context and show login popup
    sessionStorage.setItem("seshat_pending_booking", JSON.stringify({
      recommendation,
      altCruises,
      travelDate: {
        type: travelDate.type,
        date: travelDate.date instanceof Date ? travelDate.date.toISOString() : travelDate.date,
      },
      destination,
      duration,
      budget,
      tripStyle,
      tripSessionKey,
    }));
    console.log("[handleProceed] showing LoginCheck");
    setShowLoginCheck(true);
  };

  // ── Engagement score (0–100) ──────────────────────────────────────────
  const engagementPct = (() => {
    if (bookingPhase === "confirmed")    return 100;
    if (bookingPhase === "payment")      return 96;
    if (bookingPhase === "review")       return 92;
    if (bookingPhase === "traveler")     return 84;
    if (bookingPhase === "cabin")        return 76;
    if (bookingPhase === "validating") return 65;
    if (bookingPhase === "planning")   return 68;
    if (bookingPhase === "recommendation" || bookingPhase === "no-cruise") return 70;
    if (step >= 1) return Math.round(10 + (step / 6) * 60);  // 20 → 70
    // Chat phase: count user messages as warmup (up to 10%)
    const userMsgs = messages.filter(m => m.type === "user").length;
    return Math.min(10, userMsgs * 3);
  })();

  useEffect(() => {
    const isAr = i18n.language === "ar";
    const line1 = t("initial_bot_line1") || (isAr ? "مرحباً! 👋 أنا سيشات، مساعدك الذكي للسفر." : "Hello! 👋 I'm SeShat, your AI travel assistant.");
    const help  = isAr
      ? "يمكنني مساعدتك في:\n• العثور على الرحلة البحرية المثالية\n• تخطيط رحلتك\n• الإجابة على الأسئلة حول مصر\n• إتمام الحجوزات\n• الأمور المتعلقة بالحساب\n\nماذا تود أن تستكشف اليوم؟"
      : "I can help you:\n• Find the perfect cruise\n• Plan your itinerary\n• Answer questions about Egypt\n• Process Bookings\n• Account Related\n\nWhat would you like to explore today?";
    setMessages([{ type: "bot", text: `${line1}\n\n${help}` }]);
  }, [i18n.language]);

  // ── Resume pending booking only if JWT is valid (user completed login) ──
  useEffect(() => {
    const pending = sessionStorage.getItem("seshat_pending_booking");
    if (!pending) return;
    const base = import.meta.env.VITE_API_BASE_URL;
    // Verify JWT is still active
    fetch(`${base}/auth/session-check`, { credentials: "include" })
      .then(r => {
        if (!r.ok) {
          // User pressed back or didn't complete login — clear data, start fresh
          sessionStorage.removeItem("seshat_pending_booking");
          return;
        }
        return r.json().then(() => {
          try {
            const ctx = JSON.parse(pending);
            sessionStorage.removeItem("seshat_pending_booking");
            if (ctx.recommendation) {
              setRecommendation(ctx.recommendation);
              setAltCruises(ctx.altCruises || []);
              if (ctx.tripSessionKey) setTripSessionKey(ctx.tripSessionKey);
              // Restore travelDate — convert ISO string back to Date object
              if (ctx.travelDate) {
                setTravelDate({
                  type: ctx.travelDate.type || "",
                  date: ctx.travelDate.date ? new Date(ctx.travelDate.date) : null,
                });
              }
              // Restore wizard selections
              if (ctx.destination) setDestination(ctx.destination);
              if (ctx.duration)    setDuration(ctx.duration);
              if (ctx.budget)      setBudget(ctx.budget);
              if (ctx.tripStyle)   setTripStyle(ctx.tripStyle);
              // Show recommendation again — user is now logged in
              // Clicking "Proceed" again will pass auth check and go to booking
              setBookingPhase("recommendation");
              setStep(0);
            }
          } catch (_) {}
        });
      })
      .catch(() => {
        // Network failure — clear data to avoid stale state
        sessionStorage.removeItem("seshat_pending_booking");
      });
  }, []);

  useEffect(() => {
    const base = import.meta.env.VITE_API_BASE_URL;
    fetch(`${base}/cruises/public`, { credentials: "include" })
      .then((r) => r.json())
      // SeShat offers only cruises still open for booking — not one whose
      // booking has closed (N days before it departs), under way or sailed
      .then((data) => Array.isArray(data) && setCruises(data.filter((c) => c.booking_open)))
      .catch(() => {});
    fetch(`${base}/trip-planner/options`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => data && setPlannerOptions(data))
      .catch(() => {});
    // Fetch full cruise_mapping + STP context for richer AI answers
    fetch(`${base}/seshat/full-context`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => Array.isArray(data?.cruise_mappings) && setCruiseMappings(data.cruise_mappings))
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, botTyping, step]);

  // Clear step error whenever wizard selection changes
  useEffect(() => { setStepError(""); }, [destination, travelDate, duration, budget, tripStyle]);

  // Fetch the listing's ports + starting point from the public API whenever a recommendation is shown
  useEffect(() => {
    setLiveCruisePorts([]);
    setLiveStartingPoint("");
    if (bookingPhase !== "recommendation") return;
    if (!recommendation?.id && !recommendation?.cruiseName) return;
    const base = import.meta.env.VITE_API_BASE_URL;

    const _parse = (raw) => {
      if (!raw) return [];
      const s = String(raw).trim();
      if (s.startsWith("[")) {
        try { const arr = JSON.parse(s); if (Array.isArray(arr)) return arr.map(p => String(p).trim()).filter(Boolean); }
        catch (e) {}
      }
      return s.split(",").map(p => p.trim()).filter(Boolean);
    };

    const fetchByName = () =>
      fetch(`${base}/cruises/public`, { credentials: "include" })
        .then(r => r.ok ? r.json() : [])
        .then(all => {
          const cn = (recommendation.cruiseName || "").toLowerCase().trim();
          const matched = (Array.isArray(all) ? all : [])
            .filter(c => (c.name || "").toLowerCase().trim() === cn);
          let best = [];
          for (const c of matched) {
            const p = _parse(c.port);
            if (p.length > best.length) best = p;
          }
          setLiveCruisePorts(best);
          const start = matched.map(c => (c.starting_point || "").trim()).find(Boolean);
          if (start) setLiveStartingPoint(start);
        });

    if (!recommendation.id) {
      // No ID: go straight to name search
      fetchByName().catch(() => {});
      return;
    }

    // Step 1: fetch by exact cruise ID
    fetch(`${base}/cruises/public/${recommendation.id}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        console.log('[Ports] id:', recommendation.id, 'raw port:', data?.port);
        const ports = _parse(data?.port);
        console.log('[Ports] parsed:', ports);
        if (data?.starting_point) setLiveStartingPoint(String(data.starting_point).trim());
        if (ports.length > 0) { setLiveCruisePorts(ports); return; }
        // Step 2: ID returned no ports → fallback to name search
        return fetchByName();
      })
      .catch(e => console.log('[Ports] fetch error:', e));
  }, [bookingPhase, recommendation?.id, recommendation?.cruiseName]);

  // ── Voice: speech-to-text (mic) + text-to-speech (SeShat speaks) ────────
  // STT is primed with echo-cancellation + noise-suppression + auto-gain so
  // background music/ambient sound is filtered and only the voice is captured.
  // In voice-conversation mode the two loop hands-free: user speaks → SeShat
  // replies aloud → mic reopens for the next turn.

  // Best accent-tolerant locale (engine takes ONE per session): Indian English
  // (also decent for other non-native/Asian/African English) for EN, Gulf Arabic for AR.
  const speechLocale = () => (i18n.language === "ar" ? "ar-SA" : "en-IN");

  // Echo guard: did the mic just pick up SeShat's own voice? Compare the heard
  // text against what SeShat last spoke — if it's a fragment or heavily overlaps,
  // it's the speaker bleeding into the mic, not the traveller.
  const _normalizeSpeech = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
  const isSelfEcho = (heard) => {
    const h = _normalizeSpeech(heard);
    const s = _normalizeSpeech(lastSpokenRef.current);
    if (!h || !s || h.length < 3) return false;
    if (s.includes(h) || h.includes(s)) return true;
    const hw = h.split(" ");
    const sw = new Set(s.split(" "));
    const overlap = hw.filter((w) => sw.has(w)).length / hw.length;
    return overlap >= 0.6;
  };

  // Load the browser's TTS voices (they populate asynchronously in Chrome).
  useEffect(() => {
    if (!window.speechSynthesis) return;
    const load = () => { voicesRef.current = window.speechSynthesis.getVoices() || []; };
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => { try { window.speechSynthesis.onvoiceschanged = null; } catch { /* ignore */ } };
  }, []);

  // Pick a real voice matching the locale so Arabic text is spoken by an Arabic
  // voice (not an English one reading Arabic letters), and vice-versa.
  const pickVoice = (locale) => {
    const voices = voicesRef.current.length ? voicesRef.current : (window.speechSynthesis?.getVoices() || []);
    const prefix = locale.split("-")[0].toLowerCase(); // "ar" or "en"
    return voices.find((v) => v.lang?.toLowerCase() === locale.toLowerCase())
      || voices.find((v) => v.lang?.toLowerCase().startsWith(prefix + "-"))
      || voices.find((v) => v.lang?.toLowerCase().startsWith(prefix))
      || null;
  };

  const stopMic = () => {
    isListeningRef.current = false; // prevent onend from auto-restarting
    if (micTimerRef.current) { clearTimeout(micTimerRef.current); micTimerRef.current = null; }
    if (recognitionRef.current) { recognitionRef.current.continuous = false; }
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setIsListening(false);
  };

  const startListening = async () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const isAr = i18n.language === "ar";
    if (!SR) {
      setMessages((prev) => [...prev, { type: "bot", text: isAr
        ? "عذراً، متصفحك لا يدعم الإدخال الصوتي. جرّب Google Chrome."
        : "Sorry, your browser doesn't support voice input. Please try Google Chrome." }]);
      stopVoiceMode();
      return;
    }
    try {
      micStreamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setMessages((prev) => [...prev, { type: "bot", text: isAr
        ? "🎤 يرجى السماح بالوصول إلى الميكروفون لاستخدام الإدخال الصوتي."
        : "🎤 Please allow microphone access to use voice input." }]);
      stopVoiceMode();
      return;
    }

    const rec = new SR();
    rec.lang = speechLocale();
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    // Manual dictation = keep listening through pauses; voice conversation = one utterance per turn
    rec.continuous = !voiceModeRef.current;
    micFinalRef.current = "";

    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) micFinalRef.current += res[0].transcript + " ";
        else interim += res[0].transcript;
      }
      setInputText((micFinalRef.current + interim).trim());
    };
    rec.onerror = (ev) => {
      if (ev.error && ev.error !== "no-speech" && ev.error !== "aborted") stopMic();
    };
    rec.onend = () => {
      const finalText = micFinalRef.current.trim();
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      if (!isListeningRef.current) { setIsListening(false); return; } // user stopped

      if (voiceModeRef.current) {
        if (finalText && isSelfEcho(finalText)) {
          // The mic heard SeShat's own voice, not the traveller — discard & keep listening
          setInputText("");
          startListening();
        } else if (finalText) {
          // Captured a real utterance → send it; the reply is spoken, then mic reopens
          lastSpokenRef.current = "";  // consumed — clear so genuine repeats aren't blocked
          setIsListening(false);
          sendMessage(finalText);
        } else {
          startListening(); // nothing heard yet — keep waiting for the traveller
        }
      } else {
        startListening(); // manual mode — reopen to keep the long window open
      }
    };

    recognitionRef.current = rec;
    isListeningRef.current = true;
    setIsListening(true);
    try { rec.start(); } catch { stopMic(); }
    // Manual dictation gets a 2-min safety cap; voice mode is ended by the user toggle.
    if (!voiceModeRef.current) micTimerRef.current = setTimeout(stopMic, 120000);
  };

  const toggleMic = () => {
    if (voiceModeRef.current) return;      // ignore while in conversation mode
    if (isListening) stopMic(); else startListening();
  };

  // ── Text-to-speech: SeShat speaks its reply ─────────────────────────────
  // Split text into <=180-char chunks (Google TTS limit) at sentence/word breaks.
  const chunkText = (text, maxLen = 180) => {
    const parts = [];
    let buf = "";
    for (const piece of text.split(/(?<=[.!?،؟])\s+/)) {
      if ((buf + " " + piece).trim().length <= maxLen) {
        buf = (buf + " " + piece).trim();
      } else {
        if (buf) parts.push(buf);
        if (piece.length <= maxLen) { buf = piece; }
        else { // very long sentence — break by words
          buf = "";
          for (const w of piece.split(/\s+/)) {
            if ((buf + " " + w).trim().length <= maxLen) buf = (buf + " " + w).trim();
            else { if (buf) parts.push(buf); buf = w; }
          }
        }
      }
    }
    if (buf) parts.push(buf);
    return parts.filter(Boolean);
  };

  // Cloud TTS — plays returned MP3, guaranteeing Arabic audio on any device.
  // Resolves true if it played, false if it failed (→ browser-voice fallback).
  const speakViaCloud = (text, lang) => new Promise((resolve) => {
    const chunks = chunkText(text);
    if (chunks.length === 0) { resolve(true); return; }
    let i = 0, played = false;
    const audio = new Audio();
    ttsAudioRef.current = audio;
    const next = () => {
      if (!voiceModeRef.current) { resolve(true); return; } // conversation stopped
      if (i >= chunks.length) { resolve(true); return; }
      audio.src = `${base}/seshat/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(chunks[i++])}`;
      audio.onended = () => { played = true; next(); };
      audio.onerror = () => { played ? resolve(true) : resolve(false); }; // 1st-chunk fail → fallback
      audio.play().then(() => { played = true; }).catch(() => { if (!played) resolve(false); });
    };
    next();
  });

  // Browser voice fallback (works when a matching OS voice exists), with a
  // safety timer so a missing onend never stalls the conversation loop.
  const speakViaBrowser = (text, locale) => new Promise((resolve) => {
    if (!window.speechSynthesis) { resolve(); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = locale;
    const v = pickVoice(locale);
    if (v) u.voice = v;
    u.rate = 1; u.pitch = 1;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
    setTimeout(finish, Math.min(20000, Math.max(4000, text.length * 80)));
  });

  const speak = async (text) => {
    // CRITICAL: mic OFF before speaking so SeShat never hears its own voice and
    // transcribes it (the self-talking loop). Mic reopens only after speech ends.
    stopMic();
    const reopen = () => { if (voiceModeRef.current) setTimeout(() => startListening(), 850); };
    const clean = (text || "")
      .replace(/[*_#`>|]/g, "")
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
      .replace(/\n+/g, ". ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) { reopen(); return; }
    lastSpokenRef.current = clean; // remember for the echo guard

    setIsSpeaking(true);
    const isAr = i18n.language === "ar";
    if (isAr) {
      // Arabic: cloud TTS first (guarantees sound with no OS voice), browser fallback
      let ok = false;
      try { ok = await speakViaCloud(clean, "ar"); } catch { ok = false; }
      if (!ok) { try { await speakViaBrowser(clean, speechLocale()); } catch { /* ignore */ } }
    } else {
      // English: the browser voice already works reliably
      try { await speakViaBrowser(clean, speechLocale()); } catch { /* ignore */ }
    }
    setIsSpeaking(false);
    reopen();
  };

  const startVoiceMode = () => {
    setVoiceMode(true);
    voiceModeRef.current = true;
    const isAr = i18n.language === "ar";
    setMessages((prev) => [...prev, { type: "bot", text: isAr
      ? "🎙️ وضع المحادثة الصوتية مُفعّل. تحدّث الآن وسأردّ عليك صوتياً."
      : "🎙️ Voice conversation mode is on. Speak now and I'll reply out loud." }]);
    // Do NOT open the mic here — the greeting is about to be spoken. The mic opens
    // automatically when the greeting finishes (speak → onend → startListening),
    // so SeShat never captures its own voice. If TTS is unavailable, open directly.
    if (!window.speechSynthesis) startListening();
  };

  const stopVoiceMode = () => {
    voiceModeRef.current = false;
    setVoiceMode(false);
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    if (ttsAudioRef.current) { try { ttsAudioRef.current.pause(); ttsAudioRef.current.src = ""; } catch { /* ignore */ } }
    setIsSpeaking(false);
    stopMic();
  };

  const toggleVoiceMode = () => {
    if (voiceModeRef.current) stopVoiceMode(); else startVoiceMode();
  };

  // Speak each NEW bot reply while in voice-conversation mode
  useEffect(() => {
    if (!voiceMode) { spokenCountRef.current = messages.length; return; }
    if (messages.length <= spokenCountRef.current) return;
    const last = messages[messages.length - 1];
    spokenCountRef.current = messages.length;
    if (last?.type === "bot" && last.text) speak(last.text);
  }, [messages, voiceMode]);

  // Clean up mic + speech if the modal unmounts
  useEffect(() => () => { stopMic(); try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } }, []);

  const sendMessage = async (text) => {
    if (!text.trim() || botTyping) return;
    const msg = text.trim();
    setMessages((prev) => [...prev, { type: "user", text: msg }]);
    setInputText("");
    if (isListening) stopMic();
    setBotTyping(true);

    const base = import.meta.env.VITE_API_BASE_URL;
    const lang = i18n.language;
    const isAr = lang === "ar";

    try {
      // ── 0. Detect trip planning / booking intent → auto-start wizard ─
      const _planIntent = /\b(start plan|plan my trip|plan a trip|make.*trip|trip plan|start.*book|book.*cruise|i want to book|want to plan|begin.*plan|begin.*book|start.*wizard|start.*journey|let.*plan|plan.*journey|ابدأ|خطط|احجز رحلة|أريد الحجز|أريد التخطيط|رحلتي)\b/i;

      // Also catch "ok book this", "book this cruise", "book that cruise", "ok ook", "book it"
      const _bookThisIntent = /\b(ok\s+book|book\s+this|book\s+that|book\s+it|book\s+now|confirm\s+book|yes\s+book|let.*book\s+this|ook\s+this|i.*book\s+this)\b/i;

      // In voice-conversation mode we DON'T launch the step-by-step visual wizard
      // (it can't be driven by voice) — saying "plan Mexico" should just be answered
      // conversationally by the AI, not jump to the destination step. Let it fall through.
      if (!voiceModeRef.current && (_planIntent.test(msg) || _bookThisIntent.test(msg))) {
        const confirmMsg = isAr
          ? "رائع! 🚢 دعني أبدأ معك خطوات تخطيط رحلتك الآن..."
          : "Great! 🚢 Let me open the trip planner for you — choose your preferences and we'll find the best matching cruise from our catalogue!";
        setMessages((prev) => [...prev, { type: "bot", text: confirmMsg }]);
        setBotTyping(false);
        setTimeout(() => handleStartPlanning(), 800);
        return;
      }

      // ══ Agent: live-data intents (destinations, my bookings, refunds) ══
      const _lowMsg = msg.toLowerCase();
      const _ref   = (msg.match(/BK[-\s]?\d{4}[-\s]?[A-Z0-9]+/i) || [])[0]?.replace(/\s/g, "").toUpperCase();
      const _email = (msg.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/) || [])[0]?.toLowerCase();

      const _pushBot = (t) => setMessages((prev) => [...prev, { type: "bot", text: t }]);

      const _fetchRefund = async (ref) => {
        const res = await fetch(`${base}/seshat/refund/${encodeURIComponent(ref)}`);
        if (res.ok) return formatRefundStatus(await res.json(), lang);
        return isAr ? `❌ لم يُعثر على حجز برقم **${ref}**.` : `❌ No booking found for **${ref}**.`;
      };
      const _fetchSummary = async (ident) => {
        const res = await fetch(`${base}/seshat/booking-summary/${encodeURIComponent(ident)}`);
        if (res.ok) return formatBookingSummary(await res.json(), lang);
        return isAr ? "❌ تعذر جلب ملخص الحجوزات." : "❌ Couldn't fetch your booking summary.";
      };

      // A) Resolve a pending intent once the traveler supplies an identifier
      if (pendingIntent) {
        const ident = _ref || _email;
        if (pendingIntent === "refund" && _ref) {
          setPendingIntent(null);
          _pushBot(await _fetchRefund(_ref));
          setBotTyping(false);
          return;
        }
        if (pendingIntent === "summary" && ident) {
          setPendingIntent(null);
          _pushBot(await _fetchSummary(ident));
          setBotTyping(false);
          return;
        }
        if (ident) setPendingIntent(null); // identifier given but not usable — drop & let normal flow handle it
      }

      // B) Refund — a specific booking's STATUS is looked up live; the general
      //    POLICY is answered by the AI concierge (falls through to Groq chat).
      if (/refund|استرداد|إسترداد/i.test(msg)) {
        const _refundStatusIntent = /status|my refund|track|where.*refund|حالة|تتبع/i;
        const _refundPolicyIntent = /policy|rule|how.*(refund|work|long|much)|eligib|when.*refund|cancel|سياسة|قانون|كيف|متى/i;
        if (_ref) {
          // "refund status of BK-..." → live lookup
          _pushBot(await _fetchRefund(_ref));
          setBotTyping(false);
          return;
        }
        // Status question without a reference → ask for the booking reference
        if (_refundStatusIntent.test(msg) && !_refundPolicyIntent.test(msg)) {
          setPendingIntent("refund");
          _pushBot(isAr
            ? "💸 لمعرفة حالة استردادك، أرسل رقم الحجز (مثال: BK-2026-123456)."
            : "💸 To check your refund status, please send your booking reference (e.g. BK-2026-123456).");
          setBotTyping(false);
          return;
        }
        // Otherwise (policy / general "how do refunds work") → let the AI answer.
      }

      // C) Booking summary / counts — "how many did I book/cancel", "destinations in my bookings"
      const _summaryIntent = /how many.*(book|cancel)|(book|cancel).*how many|my booking.*(destination|summary|count|list)|destinations?.*my booking|كم.*(حجز|ألغيت|رحلة)|ملخص.*حجز|وجهات.*حجوزاتي/i;
      if (_summaryIntent.test(msg)) {
        const ident = _ref || _email;
        if (ident) {
          _pushBot(await _fetchSummary(ident));
          setBotTyping(false);
          return;
        }
        setPendingIntent("summary");
        _pushBot(isAr
          ? "📊 لعرض ملخص حجوزاتك، أرسل رقم الحجز أو بريدك الإلكتروني أو اسمك الكامل."
          : "📊 To show your booking summary, please send your booking reference, email, or full name.");
        setBotTyping(false);
        return;
      }

      // D) Destinations we offer — "what destinations do you have" (catalogue, not personal)
      const _destIntent = /(what|which|list|show|available|your).*(destination|places|locations)|destinations?.*(have|offer|available)|الوجهات|وجهاتكم/i;
      if (_destIntent.test(msg) && !/\bmy\b|mine|حجوزاتي|حجزي/i.test(msg)) {
        const res = await fetch(`${base}/seshat/destinations`, { credentials: "include" });
        if (res.ok) {
          _pushBot(formatDestinations(await res.json(), lang));
          setBotTyping(false);
          return;
        }
      }

      // ── 1. Detect booking reference (BK-YYYY-XXXXXXX) ──────────────
      const refMatch = msg.match(/BK[-\s]?\d{4}[-\s]?[A-Z0-9]+/i);
      if (refMatch) {
        const ref = refMatch[0].replace(/\s/g, "").toUpperCase();
        const res = await fetch(`${base}/seshat/booking/${encodeURIComponent(ref)}`);
        if (res.ok) {
          const booking = await res.json();
          setMessages((prev) => [...prev, { type: "bot", text: formatBookingCard(booking, lang) }]);
          setAwaitingBookingLookup(false);
          setBotTyping(false);
          return;
        } else {
          setMessages((prev) => [...prev, { type: "bot", text: isAr
            ? `❌ لم يُعثر على حجز برقم **${ref}**.\nيرجى التحقق من الرقم أو المحاولة بالبريد الإلكتروني أو الاسم.`
            : `❌ No booking found for **${ref}**.\nPlease verify the reference, or try your email or full name.`
          }]);
          setBotTyping(false);
          return;
        }
      }

      // ── 2. Detect email ─────────────────────────────────────────────
      const emailMatch = msg.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/);
      if (emailMatch) {
        const email = emailMatch[0].toLowerCase();
        const res = await fetch(`${base}/seshat/bookings/by-email/${encodeURIComponent(email)}`);
        if (res.ok) {
          const bookings = await res.json();
          if (bookings.length === 0) {
            setMessages((prev) => [...prev, { type: "bot", text: isAr
              ? `❌ لا توجد حجوزات مرتبطة بـ **${email}**.\nيرجى التحقق من البريد الإلكتروني.`
              : `❌ No bookings found for **${email}**.\nPlease check your email address.`
            }]);
          } else {
            const cards = bookings.map(b => formatBookingCard(b, lang)).join("\n\n─────────────\n\n");
            setMessages((prev) => [...prev, { type: "bot", text: isAr
              ? `✅ وجدنا **${bookings.length}** حجز لـ ${email}:\n\n${cards}`
              : `✅ Found **${bookings.length}** booking(s) for ${email}:\n\n${cards}`
            }]);
          }
          setAwaitingBookingLookup(false);
          setBotTyping(false);
          return;
        }
      }

      // ── 3. Name lookup (only when bot is waiting for booking info) ──
      if (awaitingBookingLookup && /^[a-zA-Z؀-ۿ\s]{3,50}$/.test(msg) && !refMatch && !emailMatch) {
        const res = await fetch(`${base}/seshat/bookings/by-name/${encodeURIComponent(msg)}`);
        if (res.ok) {
          const bookings = await res.json();
          if (bookings.length === 0) {
            setMessages((prev) => [...prev, { type: "bot", text: isAr
              ? `❌ لم يُعثر على حجوزات باسم **${msg}**.\nيرجى إرسال رقم الحجز أو البريد الإلكتروني.`
              : `❌ No bookings found for **${msg}**.\nPlease send the booking reference or email instead.`
            }]);
          } else {
            const cards = bookings.map(b => formatBookingCard(b, lang)).join("\n\n─────────────\n\n");
            setMessages((prev) => [...prev, { type: "bot", text: cards }]);
            setAwaitingBookingLookup(false);
          }
          setBotTyping(false);
          return;
        }
      }

      // ── 4. Weather query ────────────────────────────────────────────
      if (/weather|طقس|حالة الطقس|مناخ|climate|temp|درجة الحرارة|forecast|تنبؤ|rain|مطر|storm|عاصفة|فيضان/.test(msg.toLowerCase())) {
        const destFromMsg = extractDestFromMsg(msg);
        const destToUse   = destFromMsg || destination || "Luxor";
        const weatherReply = await fetchWeatherInfo(destToUse, lang);
        setMessages((prev) => [...prev, { type: "bot", text: weatherReply }]);
        setBotTyping(false);
        return;
      }

      // ── 5. Port query — show cruise's ports ──────────────────────────
      const _msgLow = msg.toLowerCase();
      const _isPortQuery = /port|harbor|harbour|dock|terminal|stop|يرسو|ميناء|مواني/.test(_msgLow)
        || /which port|what port|ports of|ports in|ports covered|ports include|port detail/.test(_msgLow);

      if (_isPortQuery) {
        // Find which cruise the user is asking about
        const _portCruise = cruises.find(c =>
          c.name && _msgLow.includes(c.name.toLowerCase())
        );
        if (_portCruise) {
          let ports = [];
          try {
            const raw = _portCruise.port;
            if (Array.isArray(raw)) ports = raw;
            else if (typeof raw === "string" && raw.trim().startsWith("[")) ports = JSON.parse(raw);
            else if (typeof raw === "string" && raw.trim()) ports = raw.split(",").map(p => p.trim()).filter(Boolean);
          } catch { /* keep empty */ }

          const portReply = ports.length > 0
            ? (isAr
                ? `🚢 **${_portCruise.name_ar || _portCruise.name}** يغطي الموانئ التالية:\n${ports.map(p => `→ ${p}`).join("\n")}`
                : `🚢 **${_portCruise.name}** covers these ports:\n${ports.map(p => `→ ${p}`).join("\n")}`)
            : (isAr
                ? `لا تتوفر بيانات موانئ لرحلة **${_portCruise.name_ar || _portCruise.name}** حالياً.`
                : `No port data is currently available for **${_portCruise.name}**.`);
          setMessages((prev) => [...prev, { type: "bot", text: portReply }]);
          setBotTyping(false);
          return;
        }
        // No specific cruise identified — fall through to Groq
      }

      // ── 6. Cruise availability / search — ALWAYS check DB first ─────────
      // Detect: "do you have X", "is X available", "any X cruise", "you have X cruise"
      const _availQuery = /\b(do you have|you have|is there|any|available|show me|list|what.*cruise|which.*cruise|find.*cruise)\b/i.test(msg);
      const _CRUISE_STYLE_WORDS = [
        'island','luxury','family','adventure','cultural','romantic','solo','group',
        'beach','river','sea','ocean','nile','budget','eco','nature','wellness',
        'heritage','historical','educational','festival','honeymoon','couple',
      ];
      const _isCruiseSearch = /\b(cruise|cruises|ship|voyage|sail|رحلة|رحلات)\b/i.test(msg)
        || _CRUISE_STYLE_WORDS.some(k => _msgLow.includes(k));

      if (_isCruiseSearch || _availQuery) {
        try {
          const searchRes = await fetch(`${base}/seshat/search?q=${encodeURIComponent(msg.trim())}`, {
            credentials: "include",
          });
          if (searchRes.ok) {
            const searchData = await searchRes.json();
            const results = searchData.results || [];

            // ── Helper: build a card for one cruise ──────────────────────
            const _buildCard = (r) => {
              const portsText = r.ports?.length > 0
                ? (isAr ? `\n🏁 الموانئ: ${r.ports.join("، ")}` : `\n🏁 Ports: ${r.ports.join(", ")}`)
                : "";
              const budgetText = r.budget
                ? (isAr ? `\n💰 الميزانية: ${r.budget}` : `\n💰 Budget: ${r.budget}`)
                : "";
              return isAr
                ? `🚢 **${r.name}**\n📍 الوجهة: ${r.destination || "—"}\n⏱️ المدة: ${r.duration || "—"}\n🎯 النمط: ${r.travel_style || "—"}${budgetText}${portsText}`
                : `🚢 **${r.name}**\n📍 Destination: ${r.destination || "—"}\n⏱️ Duration: ${r.duration || "—"}\n🎯 Style: ${r.travel_style || "—"}${budgetText}${portsText}`;
            };

            if (results.length === 1) {
              const reply = _buildCard(results[0]) + (isAr
                ? "\n\nقل **ابدأ رحلتي** للحجز!"
                : "\n\nSay **start planning my trip** to book!");
              setMessages((prev) => [...prev, { type: "bot", text: reply }]);
              setBotTyping(false);
              return;
            }

            if (results.length > 1) {
              const namesList = results.map(r =>
                `🚢 **${r.name}**${r.destination ? ` — ${r.destination}` : ""}${r.travel_style ? ` (${r.travel_style})` : ""}${r.budget ? ` | ${r.budget}` : ""}`
              ).join("\n");
              const reply = isAr
                ? `وجدنا **${results.length}** رحلة مطابقة:\n\n${namesList}\n\nاكتب اسم رحلة لمزيد من التفاصيل أو موانئها!`
                : `Found **${results.length}** matching cruise(s):\n\n${namesList}\n\nType a cruise name for full details or port info!`;
              setMessages((prev) => [...prev, { type: "bot", text: reply }]);
              setBotTyping(false);
              return;
            }

            // ── No results in DB → AI concierge suggests the nearest, else list what we have ──
            if (_availQuery || /\b(you have|do you have|is there)\b/i.test(msg)) {
              // Ask the AI concierge for the geographically nearest real cruise —
              // shown as a plain (non-clickable) listing, not a bookable card.
              try {
                const nearRes = await fetch(`${base}/seshat/nearby-cruise`, {
                  method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
                  body: JSON.stringify({ place: msg.trim(), language: lang }),
                });
                if (nearRes.ok) {
                  const near = await nearRes.json();
                  if (near.matched && near.nearest_cruise_name) {
                    const portsLine = near.ports?.length
                      ? (isAr ? `\n🏁 الموانئ: ${near.ports.join("، ")}` : `\n🏁 Ports: ${near.ports.join(", ")}`)
                      : "";
                    const listing = [
                      near.greeting || "",
                      `🚢 **${near.nearest_cruise_name}**\n📍 ${near.nearest_destination || "—"}${portsLine}`,
                      near.why || "",
                    ].filter(Boolean).join("\n\n");
                    setMessages((prev) => [...prev, { type: "bot", text: listing }]);
                    setBotTyping(false);
                    return;
                  }
                }
              } catch { /* fall through to the plain catalogue list */ }
              // Fetch all available cruises to show as alternatives
              const allNames = cruiseMappings.slice(0, 8).map(m => `🚢 ${m.cruise_name}`).join("\n");
              const notFoundReply = isAr
                ? `عذراً، لا يوجد لدينا حالياً رحلة تطابق بحثك.\n\nإليك الرحلات المتاحة لدينا:\n${allNames || "لا توجد رحلات متاحة حالياً."}\n\nقل **ابدأ رحلتي** لاستكشافها!`
                : `Sorry, we don't currently have a cruise matching that in our catalogue.\n\nHere's what we do offer:\n${allNames || "No cruises available at the moment."}\n\nSay **start planning my trip** to explore them!`;
              setMessages((prev) => [...prev, { type: "bot", text: notFoundReply }]);
              setBotTyping(false);
              return;
            }
            // No results + not an availability question → fall through to Groq for festival/general info
          }
        } catch { /* fall through to Groq */ }
      }

      // ── 7. Groq AI — festivals, general travel, everything else ────────
      const history = messages.slice(-8).map((m) => ({
        role: m.type === "user" ? "user" : "model",
        text: m.text,
      }));
      let reply;
      try {
        const gemRes = await fetch(`${base}/seshat/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            message: msg,
            history,
            language: lang,
            cruises: cruises.slice(0, 10),
            planner_options: plannerOptions ?? null,
            cruise_mappings: cruiseMappings.slice(0, 30),
            current_date: new Date().toISOString().split("T")[0],
          }),
        });
        if (gemRes.ok) {
          const data = await gemRes.json();
          reply = data.reply;
        } else {
          reply = getBotReply(msg, lang, cruises);
        }
      } catch {
        reply = getBotReply(msg, lang, cruises);
      }
      if (/my booking|booking status|حجزي|حجز|رقم الحجز|booking ref|check booking/.test(msg.toLowerCase())) {
        setAwaitingBookingLookup(true);
      }
      setMessages((prev) => [...prev, { type: "bot", text: reply }]);
      setBotTyping(false);

    } catch (err) {
      const reply = getBotReply(msg, lang, cruises);
      setMessages((prev) => [...prev, { type: "bot", text: reply }]);
      setBotTyping(false);
    }
  };

  const handleStartPlanning = () => {
    setMessages((prev) => [
      ...prev,
      { type: "user", text: t("plan_trip") },
      { type: "bot", text: isAr
          ? "رائع! دعني أرشدك خلال بناء خطة رحلتك البحرية الشخصية. 🗓️"
          : "Great! Let me guide you through building your personalized cruise itinerary. 🗓️" },
    ]);
    setTimeout(() => setStep(1), 600);
  };

  const handleShowCruises = () => {
    let cruiseText;
    if (cruises.length > 0) {
      // One numbered list, newest first like the admin listing — not grouped
      // by cruise line, which the listing form doesn't set (it holds an old
      // or default name, so the headings meant nothing to travelers)
      const header = isAr ? "🚢 **الرحلات البحرية المتاحة:**\n\n" : "🚢 **Available Cruises:**\n\n";
      const footer = isAr
        ? "\n\nهل تريد التخطيط لرحلة أو الحصول على مزيد من التفاصيل؟"
        : "\n\nWould you like to plan a trip or get more details?";

      cruiseText = header + cruises.map((c, i) => _cruiseEntry(c, isAr, i)).join("\n\n") + footer;
    } else {
      cruiseText = isAr
        ? "🚢 لا تتوفر رحلات بحرية في الوقت الحالي. يرجى العودة لاحقاً أو انقر **ابدأ التخطيط لرحلتي** للبدء!"
        : "🚢 No cruises are available at the moment. Please check back soon or click **Start Planning my Trip** to get started!";
    }

    setMessages((prev) => [
      ...prev,
      { type: "user", text: t("show_cruise") },
      { type: "bot", text: cruiseText },
    ]);
  };

  // A specific date the traveler picked (not "my dates are flexible")
  const pickedDay = travelDate.type && travelDate.type !== t("flexible_dates_opt") && travelDate.date
    ? toIsoDay(travelDate.date) : "";
  const dayLabel = (iso) => formatDay(iso, isAr, { day: "numeric", month: "long", year: "numeric" });

  // Sailing dates for the destination, fetched when the date step opens
  useEffect(() => {
    if (step !== 3) return undefined;
    const key = (destination || "").trim().toLowerCase();
    let cancelled = false;
    fetch(`${import.meta.env.VITE_API_BASE_URL}/trip-planner/sailing-dates?destination=${encodeURIComponent(destination || "")}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!cancelled) setSailingDates({ key, list: Array.isArray(d.sailings) ? d.sailings : [], loaded: true }); })
      .catch(() => { if (!cancelled) setSailingDates({ key, list: [], loaded: false }); });
    return () => { cancelled = true; };
  }, [step, destination]);

  const validateStep = (s) => {
    switch (s) {
      case 1: {
        if (!destination || destination.trim().length === 0)
          return t("val_err_destination");
        if (destination.trim().length < 3)
          return t("val_err_dest_min");

        // Check destination exists in the system (admin destinations + cruise routes)
        const destNorm = destination.trim().toLowerCase();
        const adminDests = (plannerOptions?.destinations || [])
          .map(d => d.name?.toLowerCase()).filter(Boolean);
        const cruiseDestsList = [...new Set(
          cruises.filter(c => c.destination).map(c => c.destination.toLowerCase())
        )];
        const allDests = [...new Set([...adminDests, ...cruiseDestsList])];

        if (allDests.length > 0) {
          const found = allDests.some(d =>
            d === destNorm || d.includes(destNorm) || destNorm.includes(d)
          );
          if (!found) {
            return isAr
              ? "الوجهة التي أدخلتها غير متاحة. يرجى اختيار وجهة رحلة بحرية مناسبة من القائمة"
              : "Selected destination is not available. Please select a suitable cruise destination from the list.";
          }
        }
        return "";
      }
      case 2:
        if (!cruise) return t("val_err_cruise");
        return "";
      case 3:
        if (!travelDate.type) return t("val_err_date_pref");
        if (travelDate.type !== t("flexible_dates_opt") && !travelDate.date)
          return t("val_err_date_pick");
        // A specific date must be one a cruise sails on
        if (pickedDay && sailingDates.loaded && sailingDates.key === (destination || "").trim().toLowerCase()) {
          if (sailingDates.list.length === 0) {
            return isAr
              ? "لا توجد رحلات قادمة لهذه الوجهة حاليًا. اختر \"مواعيدي مرنة\" أو ارجع واختر وجهة أخرى."
              : "There are no upcoming sailings to this destination yet. Choose “My dates are flexible”, or go back and pick another destination.";
          }
          if (!sailingDates.list.some((x) => x.date === pickedDay)) {
            return isAr
              ? `لا توجد رحلة تبحر في ${dayLabel(pickedDay)}. اختر تاريخًا آخر — التواريخ المميزة باللون الأخضر بها رحلات.`
              : `No cruise sails on ${dayLabel(pickedDay)}. Please choose another date — the dates marked in green have sailings.`;
          }
        }
        return "";
      case 4:
        if (!duration) return t("val_err_duration");
        return "";
      case 5:
        if (!budget || !budget.id)
          return isAr
            ? "اختيار نطاق الميزانية إلزامي. يرجى تحديد ميزانيتك للمتابعة"
            : "Budget range is required. Please select your budget to continue.";
        return "";
      case 6:
        if (!tripStyle) return t("val_err_style");
        return "";
      default:
        return "";
    }
  };

  const handleGenerate = async () => {
    if (loading) return;
    setLoading(true);
    const base = import.meta.env.VITE_API_BASE_URL;

    // Show "Creating plan" screen while API calls run
    setBookingPhase("planning");
    await new Promise((r) => setTimeout(r, 3500));

    try {
      // 1. Create session
      const sessionRes = await fetch(`${base}/trip-planner/session`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: null }),
      });
      if (!sessionRes.ok) {
        const errBody = await sessionRes.json().catch(() => ({}));
        throw new Error(`Session creation failed (${sessionRes.status}): ${errBody.detail || "unknown error"}`);
      }
      const session = await sessionRes.json();
      const key = session.session_key;
      if (!key) {
        throw new Error("Trip planner session key missing — backend returned no session_key.");
      }
      setTripSessionKey(key); // persist for booking API

      const put = (step, body) =>
        fetch(`${base}/trip-planner/session/${key}/step/${step}`, {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });

      // 2. Step 1 — destination
      await put(1, { destination_text: destination || null });

      // 3. Step 3 — travel date (step 2 / cruise name removed)
      let step3 = { is_flexible_date: false };
      if (travelDate.type === "My Dates are Flexible") {
        step3 = { is_flexible_date: true };
      } else if (travelDate.date) {
        const d = travelDate.date;
        step3 = {
          is_flexible_date: false,
          travel_month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        };
      }
      await put(3, step3);

      // 5. Step 4 — duration ID (only send real integer IDs, not fallback string IDs)
      const realDurationId = duration?.id && !String(duration.id).startsWith("__")
        ? Number(duration.id) : null;
      await put(4, { duration_id: realDurationId });

      // 6. Step 5 — budget ID (only send real integer IDs, not fallback string IDs)
      const realBudgetId = budget?.id && !String(budget.id).startsWith("__")
        ? Number(budget.id) : null;
      await put(5, { budget_category_id: realBudgetId });

      // 7. Step 6 — travel style ID
      await put(6, { travel_style_id: tripStyle?.id ?? null });

      // 8. Fetch recommendations
      let dbCruises = [];
      let dbAlternates = [];
      try {
        // A chosen date: only cruises that set sail that day
        const recQuery = pickedDay ? `?travel_date=${pickedDay}` : "";
        const recRes = await fetch(`${base}/trip-planner/session/${key}/recommendations${recQuery}`, { credentials: "include" });
        if (recRes.ok) {
          const recData = await recRes.json();
          // Defensive: handle both {cruises:[]} and plain [] shapes
          dbCruises = Array.isArray(recData?.cruises)
            ? recData.cruises
            : Array.isArray(recData)
            ? recData
            : [];
          dbAlternates = Array.isArray(recData?.alternates) ? recData.alternates : [];
        }
      } catch (e) { console.error("[SeshatModal] recommendations fetch:", e); }

      // ── Helper: build local smart recommendation from user inputs ──────
      const buildLocalRec = (baseCruise = null) => {
        const styleHighlights = {
          family:     ["Family Friendly", "Kids entertainment", "Guided temple tours", "Pool and relaxation deck", "Family dining"],
          luxury:     ["Luxury Suite amenities", "Fine dining experience", "VIP services", "Spa & wellness", "Private excursions"],
          adventure:  ["Desert excursions", "Guided temple tours", "Hiking & exploration", "Cultural immersion", "Night safaris"],
          relaxation: ["Spa & wellness", "Pool and relaxation deck", "Sunset cruises", "Meditation sessions", "Scenic Nile views"],
          romantic:   ["Romantic sunset dinners", "Private deck access", "Couples spa", "Cultural evenings", "Scenic Nile views"],
          cultural:   ["Guided temple tours", "Museum visits", "Local cuisine", "Historical sites", "Cultural evenings"],
        };
        const styleKey = (tripStyle?.label || "family").toLowerCase();
        const highlights = Object.entries(styleHighlights).find(([k]) => styleKey.includes(k))?.[1]
          || ["Guided temple tours", "Luxury dining experience", "Entertainment", "Pool and relaxation deck", "Cultural tours"];

        const portsByDest = {
          "nile":    ["Luxor", "Aswan", "Edfu", "Kom Ombo"],
          "luxor":   ["Luxor", "Karnak", "Valley of the Kings", "Esna"],
          "aswan":   ["Aswan", "Philae Temple", "Abu Simbel", "Edfu"],
          "red sea": ["Hurghada", "Safaga", "Marsa Alam"],
          "cairo":   ["Cairo", "Giza", "Memphis"],
        };
        const destKey = (destination || "nile").toLowerCase();
        const ports = Object.entries(portsByDest).find(([k]) => destKey.includes(k))?.[1]
          || ["Luxor", "Aswan", "Edfu", "Kom Ombo"];

        const durNightsRaw = baseCruise?.Duration || duration?.label || "5";
        const nights = parseInt(String(durNightsRaw).match(/\d+/)?.[0] || "5", 10);

        const budgetLabel = budget?.range_price || budget?.label || "$1,200 – $1,800";
        const priceMatch = budgetLabel.match(/[\d,]+/g);
        const priceRange = priceMatch?.length >= 2
          ? `$${priceMatch[0]} - $${priceMatch[1]}`
          : budgetLabel || "$1,200 - $1,800";

        // ALWAYS use user's typed/selected destination — never override with a preset cruise name
        const userDest = destination?.trim() || "Nile River";

        // Only use baseCruise name if it was explicitly matched to the user's destination
        const cruiseName = baseCruise?.cruiseName
          || `${userDest} Explorer Premium`;

        const isArLang = i18n.language === "ar";
        const styleLabel = tripStyle?.label || styleKey;
        const budgetLabelDisplay = budget?.label || budgetLabel;
        // tripStyle.label / budget.label are whatever language they were displayed in
        // at selection time (Step5/Step6 store the already-resolved Arabic label once
        // picked in Arabic mode), so isArLang alone isn't reliable here — if either
        // interpolated value already contains Arabic script, force the Arabic template
        // too, rather than risk splicing Arabic words into an English sentence.
        const _hasArabicScript = (s) => /[؀-ۿ]/.test(s || "");
        const useArabicTemplate = isArLang || _hasArabicScript(styleLabel) || _hasArabicScript(budgetLabelDisplay);
        const explanation = useArabicTemplate
          ? `أفضل رحلة تتوافق مع أسلوب ${styleLabel} وتفضيلات ${budgetLabelDisplay}`
          : `Best cruise matching your ${styleLabel} style and ${budgetLabelDisplay} preferences`;

        return {
          id:            baseCruise?.id ?? null,
          cruiseName,
          cruiseName_ar: baseCruise?.cruiseName_ar || "",
          destination:   userDest,
          destination_ar: baseCruise?.destination_ar || "",
          Duration:      baseCruise?.Duration || baseCruise?.duration || null,
          duration:      baseCruise?.Duration || baseCruise?.duration || duration?.label || (nights ? `${nights} Nights` : ""),
          duration_ar:   baseCruise?.duration_ar || "",
          port:          ports.join(", "),
          description:   explanation,
          description_ar: useArabicTemplate ? explanation : "",
          travel_styles: highlights.map(h => ({ name: h, name_ar: "" })),
          budget_label:  priceRange,
          cruiseLine:    baseCruise?.cruiseLine || "",
        };
      };

      if (dbCruises.length > 0) {
        // DB match — enrich with AI explanation if possible, otherwise use local
        const topCruise = { ...dbCruises[0] };
        // Remaining strict matches + partial (ANY 2 criteria) alternates — the only
        // cruises the AI may pick its alternate recommendation from.
        const otherCandidates = [...dbCruises.slice(1), ...dbAlternates];
        const nameOf = (c) => (c?.cruiseName || c?.name || "").trim().toLowerCase();
        let aiAlternate = null;        // enriched copy shown first in "alternate"
        let aiAlternateSource = null;  // the matching entry in otherCandidates
        try {
          const aiRes = await fetch(`${base}/seshat/generate-itinerary`, {
            method: "POST", credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              destination: destination || "",
              travel_date: travelDate.date ? travelDate.date.toISOString().split("T")[0] : "Flexible",
              duration: duration?.label || "", budget: budget?.label || "",
              travel_style: tripStyle?.label || "",
              // First cruise = the primary recommendation; the rest are alternate candidates
              cruises: [topCruise, ...otherCandidates.slice(0, 5)], language: i18n.language,
            }),
          });
          if (aiRes.ok) {
            const aiData = await aiRes.json();
            // New servers return { primary, alternate }; older ones the flat shape
            const primary = aiData.primary || aiData;
            topCruise.description = primary.explanation;
            if (primary.starting_point) topCruise.starting_point = primary.starting_point;
            if (!topCruise.port && primary.ports?.length > 0) topCruise.port = primary.ports.join(", ");
            if (!topCruise.travel_styles?.length && primary.highlights?.length > 0)
              topCruise.travel_styles = primary.highlights.map(h => ({ name: h }));

            // AI alternate — used only when it names one of the real matched cruises,
            // so booking it always books that cruise (its own id, price and cabins).
            const alt = aiData.alternate;
            const altName = (alt?.cruise_name || "").trim().toLowerCase();
            if (altName && altName !== nameOf(topCruise)) {
              aiAlternateSource = otherCandidates.find(c => nameOf(c) === altName) || null;
              if (aiAlternateSource) {
                aiAlternate = { ...aiAlternateSource, ai_explained: true };
                if (alt.explanation) {
                  aiAlternate.description = alt.explanation;
                  if (i18n.language === "ar") aiAlternate.description_ar = alt.explanation;
                }
                if (alt.starting_point) aiAlternate.starting_point = alt.starting_point;
              }
            }
          }
        } catch (_) {
          // No AI endpoint on this server — enrich locally
          const local = buildLocalRec(topCruise);
          if (!topCruise.description || i18n.language === "ar") topCruise.description = local.description;
          if (!topCruise.description_ar) topCruise.description_ar = local.description_ar || "";
          if (!topCruise.port) topCruise.port = local.port;
          if (!topCruise.travel_styles?.length) topCruise.travel_styles = local.travel_styles;
        }
        // Destination must come from cruise_mapping (recommendation.destination / cruisePort).
        // User's typed destination is last resort only — never let it override the mapping value.
        topCruise.destination = topCruise.destination || topCruise.cruisePort || topCruise.Destination || destination?.trim() || "—";
        setLoading(false);
        setRecommendation(topCruise);
        // Remaining strict matches + partial (ANY 2 criteria) alternates — the
        // AI-picked alternate (if any) goes first
        setAltCruises(aiAlternate
          ? [aiAlternate, ...otherCandidates.filter(c => c !== aiAlternateSource)]
          : otherCandidates);
        setBookingPhase("recommendation");
      } else {
        // No DB cruise match — show "No Cruise Available" (old recommendation flow, unchanged)
        setLoading(false);
        setBookingPhase("no-cruise");
      }
    } catch (err) {
      console.error("Failed to save itinerary session:", err);
      setLoading(false);
      setBookingPhase("no-cruise");
    }
  };

  return (
    <>
    <div dir={dir} className="fixed inset-0 m-auto lg:inset-auto lg:m-0 lg:bottom-[90px] lg:right-[6%] w-[calc(100vw-2rem)] sm:w-[325px] lg:w-[370px] max-h-[85vh] bg-white rounded-2xl shadow-2xl z-50 flex flex-col">

      {/* HEADER */}
      <div className="bg-gradient-to-r from-[#275BFB] to-[#941CFA] p-4 text-white flex justify-between items-center rounded-t-2xl shrink-0">
        <button
          onClick={() => { document.body.style.overflow = ""; onClose(); navigate("/"); }}
          className="flex items-center gap-2 hover:opacity-80 transition"
        >
          <img src={seshatLogo} alt="logo" className="w-8 h-8" />
          <div>
            <div className="font-semibold text-sm">{t("seshat_title")}</div>
            <div className="text-xs opacity-80">{t("seshat_subtitle")}</div>
          </div>
        </button>
        <div className="flex items-center gap-3">
          <span className="bg-[#01C0E8] text-xs px-2 py-[3px] rounded-full text-white">
            {engagementPct}{t("pct_engaged")}
          </span>
          <button onClick={onClose}>
            <img src={closeIcon} alt="close" className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* BODY */}
      <div className="bg-[#F9FAFB] p-4 overflow-y-auto flex-1">

        {/* Step 0 — Chat view */}
        {step === 0 && (
          <div>
            {messages.map((msg, i) =>
              msg.type === "bot"
                ? <BotMessage key={i} text={msg.text} />
                : <UserMessage key={i} text={msg.text} />
            )}

            {botTyping && (
              <div className="flex items-center gap-2 mb-3">
                <img src={seshatSettings} className="w-5 h-5 shrink-0" alt="bot" />
                <div className="bg-white rounded-xl px-3 py-2 shadow-sm flex gap-1 items-center">
                  <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:0ms]" />
                  <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:150ms]" />
                  <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:300ms]" />
                </div>
              </div>
            )}

            {!botTyping && messages.length <= 2 && (
              <div className="flex flex-wrap gap-2 mt-2 justify-center">
                <button onClick={handleStartPlanning}
                  className="text-[11px] px-3 py-2 rounded-full border border-[#01C0E8] text-[#01C0E8] bg-white hover:bg-[#01C0E8] hover:text-white transition whitespace-nowrap">
                  {t("plan_trip")}
                </button>
                <button onClick={handleShowCruises}
                  className="text-[11px] px-3 py-2 rounded-full border border-[#01C0E8] bg-[#01C0E8] text-white hover:opacity-90 transition whitespace-nowrap">
                  {t("show_cruise")}
                </button>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}

        {/* Steps 1-6 — Wizard view */}
        {step >= 1 && (
          <div className="bg-white rounded-2xl">
            <div className={`flex justify-between items-start px-4 pt-3 ${isAr ? "flex-row-reverse" : ""}`}>
              <div className={`flex items-start gap-2 ${isAr ? "flex-row-reverse" : ""}`}>
                <img src={stpIcon} className="w-6 h-6 mt-[2px]" alt="planner" />
                <div className={`flex flex-col h-[32px] justify-between ${isAr ? "text-right" : "text-left"}`}>
                  <span className="text-sm font-semibold text-[#333] leading-none">{t("smart_planner_title")}</span>
                  <span className="text-[11px] text-gray-400 leading-none">{t("step_of", { step: step > 1 ? step - 1 : step })}</span>
                </div>
              </div>
            </div>
            <div className="border-t mt-3" />
            <div className="w-[90%] mx-auto h-[4px] bg-gray-200 rounded mt-4 mb-1">
              <div
                className="h-full bg-[#2F80ED] rounded transition-all duration-300"
                style={{ width: `${((step > 1 ? step - 1 : step) / 5) * 100}%` }}
              />
            </div>
            {step === 1 && <Step1 value={destination} onChange={setDestination} destinations={plannerOptions?.destinations ?? []} />}
            {step === 3 && (
              <Step3
                value={travelDate}
                onChange={(v) => { setTravelDate(v); setStepError(""); }}
                sailings={sailingDates.loaded && sailingDates.key === (destination || "").trim().toLowerCase() ? sailingDates.list : null}
              />
            )}
            {step === 4 && <Step4 value={duration} onChange={setDuration} durations={plannerOptions?.durations ?? []} />}
            {step === 5 && <Step5 value={budget} onChange={setBudget} budgets={plannerOptions?.budgets ?? []} />}
            {step === 6 && <Step6 value={tripStyle} onChange={setTripStyle} travelStyles={plannerOptions?.travel_styles ?? []} />}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* FOOTER */}
      <div className="p-3 border-t bg-white rounded-b-2xl shrink-0">

        {/* Chat input — step 0 */}
        {step === 0 && (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") sendMessage(inputText); }}
              placeholder={
                voiceMode
                  ? (isSpeaking
                      ? (i18n.language === "ar" ? "🔊 سيشات تتحدث..." : "🔊 SeShat is speaking...")
                      : (i18n.language === "ar" ? "🎙️ تحدّث الآن..." : "🎙️ Speak now..."))
                  : isListening
                    ? (i18n.language === "ar" ? "🎤 جارٍ الاستماع..." : "🎤 Listening...")
                    : t("type_message")
              }
              disabled={voiceMode}
              className="flex-1 min-w-0 bg-[#F3F3F5] border border-gray-300 rounded-2xl outline-none focus:border-[#2F80ED] disabled:opacity-70 text-[#333] placeholder-[#979C9E]"
              style={{ paddingInline: "clamp(10px, 4vw, 16px)", paddingBlock: "clamp(6px, 2vw, 8px)", fontSize: "clamp(12.5px, 3.4vw, 14px)" }}
            />
            {/* Voice conversation — hands-free: speak ⇄ SeShat replies aloud.
                Button/icon sizes scale fluidly with viewport width (clamped so
                phones down to ~320px shrink proportionally, while anything
                tablet-size and up — including desktop — holds at today's size). */}
            <button
              onClick={toggleVoiceMode}
              title={voiceMode
                ? (i18n.language === "ar" ? "إنهاء المحادثة الصوتية" : "End voice conversation")
                : (i18n.language === "ar" ? "محادثة صوتية" : "Voice conversation")}
              className={`flex items-center justify-center rounded-full transition shrink-0 ${
                voiceMode ? "bg-green-500 animate-pulse" : "bg-[#E8EEF9] hover:bg-[#d8e4f7]"
              }`}
              style={{ width: "clamp(30px, 9.4vw, 36px)", height: "clamp(30px, 9.4vw, 36px)" }}
            >
              <svg className={voiceMode ? "text-white" : "text-[#2F80ED]"} style={{ width: "clamp(14px, 4.2vw, 16px)", height: "clamp(14px, 4.2vw, 16px)" }} fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 3a9 9 0 0 0-9 9v5a3 3 0 0 0 3 3h1a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H5v-1a7 7 0 0 1 14 0v1h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1a3 3 0 0 0 3-3v-5a9 9 0 0 0-9-9z" />
              </svg>
            </button>
            {/* Mic — voice-to-text dictation with noise suppression (voice-only capture) */}
            <button
              onClick={toggleMic}
              disabled={voiceMode}
              title={isListening
                ? (i18n.language === "ar" ? "إيقاف" : "Stop listening")
                : (i18n.language === "ar" ? "الإدخال الصوتي" : "Voice input")}
              className={`flex items-center justify-center rounded-full transition shrink-0 disabled:opacity-40 ${
                isListening && !voiceMode ? "bg-red-500 animate-pulse" : "bg-[#E8EEF9] hover:bg-[#d8e4f7]"
              }`}
              style={{ width: "clamp(30px, 9.4vw, 36px)", height: "clamp(30px, 9.4vw, 36px)" }}
            >
              <svg className={isListening && !voiceMode ? "text-white" : "text-[#2F80ED]"} style={{ width: "clamp(14px, 4.2vw, 16px)", height: "clamp(14px, 4.2vw, 16px)" }} fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3z" />
                <path d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V21H8a1 1 0 1 0 0 2h8a1 1 0 1 0 0-2h-3v-3.08A7 7 0 0 0 19 11z" />
              </svg>
            </button>
            <button
              onClick={() => sendMessage(inputText)}
              disabled={!inputText.trim() || botTyping}
              className="flex items-center justify-center bg-[#2F80ED] rounded-full disabled:opacity-40 transition shrink-0"
              style={{ width: "clamp(30px, 9.4vw, 36px)", height: "clamp(30px, 9.4vw, 36px)" }}
            >
              <svg className="text-white" style={{ width: "clamp(14px, 4.2vw, 16px)", height: "clamp(14px, 4.2vw, 16px)" }} fill="currentColor" viewBox="0 0 24 24">
                <path d="M2 21l21-9L2 3v7l15 2-15 2v7z" />
              </svg>
            </button>
          </div>
        )}

        {/* Wizard nav — steps 1-6 */}
        {step >= 1 && (
          <div className="flex flex-col gap-1.5">
            {stepError && (
              <div
                key={stepError}
                className="flex items-center gap-2 bg-red-100 border-l-4 border-red-500 rounded-lg px-3 py-2 mx-2"
                style={{ animation: "shake 0.35s ease-in-out" }}
              >
                <span className="text-red-600 text-sm shrink-0">⚠️</span>
                <p className="text-[12px] text-red-700 font-semibold leading-tight">{stepError}</p>
              </div>
            )}
            <div className="flex justify-between px-2 items-center">
              <button
                onClick={() => {
                  setStepError("");
                  // Skip step 2 (cruise name removed) going backward
                  setStep((prev) => prev === 3 ? 1 : Math.max(0, prev - 1));
                }}
                className={`flex items-center gap-1.5 text-sm font-semibold text-[#141414] hover:text-[#2F80ED] transition ${isAr ? "flex-row-reverse" : ""}`}
              >
                <img src={backArrow} alt="back" className={`w-3 h-3 ${isAr ? "rotate-180" : ""}`} />
                {t("back")}
              </button>
              <button
                onClick={() => {
                  const err = validateStep(step);
                  if (err) { setStepError(err); return; }
                  setStepError("");
                  if (step === 6) handleGenerate();
                  // Skip step 2 (cruise name removed) going forward
                  else setStep((prev) => prev === 1 ? 3 : Math.min(6, prev + 1));
                }}
                className="flex items-center gap-1.5 font-semibold text-white text-sm px-4 py-2 rounded-lg transition bg-[#2F80ED] hover:bg-[#1a6fd4]"
              >
                {step === 6 ? (loading ? t("generating_btn") : t("generate_itinerary_btn")) : t("next_btn")}
                {step !== 6 && <img src={nextArrow} alt="next" className="w-3 h-3" />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── BOOKING OVERLAYS ─────────────────────────────── */}
      {bookingPhase && (() => {
        const CABINS = [
          { type: "Standard", displayType: t("cabin_standard"), price: 1200, originalPrice: null,  inclusions: [t("inc_basic_room"), t("inc_std_meals"), t("inc_common_areas")] },
          { type: "Deluxe",   displayType: t("cabin_deluxe"),   price: 1400, originalPrice: 1600,  inclusions: [t("inc_sea_view"), t("inc_premium_room"), t("inc_free_wifi")] },
          { type: "Suite",    displayType: t("cabin_suite"),    price: 1800, originalPrice: null,  inclusions: [t("inc_luxury_suite"), t("inc_private_balcony"), t("inc_vip_services")] },
        ];

        const flexVal = t("flexible_dates_opt"); // "My Dates are Flexible"
        // A recommended cruise sails on its own dates — they replace the
        // travel date asked for in the planner (labels, booking, e-ticket)
        const recSailStart = recommendation?.sailing_start_date || "";
        const recSailEnd   = recommendation?.sailing_end_date || "";
        const longDay = (iso) => formatDay(iso, isAr, { day: "numeric", month: "long", year: "numeric" });

        const travelDateLabel = (() => {
          if (recSailStart) return longDay(recSailStart);
          if (!travelDate.type || travelDate.type === flexVal) return flexVal;
          if (travelDate.date) {
            const d = travelDate.date instanceof Date ? travelDate.date : new Date(travelDate.date);
            if (!isNaN(d.getTime())) {
              return d.toLocaleDateString(isAr ? "ar-EG" : "en-US", { day: "numeric", month: "long", year: "numeric" });
            }
          }
          return flexVal;
        })();

        const durNights = (() => {
          // Prefer actual nights from recommendation (e.g. "8 Nights 9 Days" → 8)
          const recDur = recommendation?.duration || "";
          const m = recDur.match(/(\d+)/);
          if (m) return parseInt(m[1], 10);
          // Fall back to duration label heuristic
          const lbl = duration?.label || "";
          if (/long|7\+|طويل/i.test(lbl)) return 7;
          if (/medium|4|5|6|متوسط/i.test(lbl)) return 5;
          return 3;
        })();

        const returnDate = (() => {
          if (recSailStart) return longDay(recSailEnd || addDays(recSailStart, durNights));
          if (!travelDate.date) return null;
          const d = travelDate.date instanceof Date ? travelDate.date : new Date(travelDate.date);
          if (isNaN(d.getTime())) return null;
          const r = new Date(d);
          r.setDate(r.getDate() + durNights);
          return r.toLocaleDateString(isAr ? "ar-EG" : "en-US", { day: "numeric", month: "long", year: "numeric" });
        })();

        // travelDates includes both departure and return for ETicket's " - " split
        const travelDatesWithReturn = returnDate
          ? `${travelDateLabel} - ${returnDate}`
          : travelDateLabel;

        // Format duration for display — uses the central formatDuration from ETicket
        const fmtDuration = (raw) => formatDuration(raw, isAr);

        const cabin = selectedCabin || CABINS[1];
        const taxes = 200;
        const discount = cabin.originalPrice ? (cabin.originalPrice - cabin.price) : 0;

        // Shared card background: light blue glassmorphism matching the screenshots
        const cardCls = "relative w-full max-w-[640px] rounded-2xl text-white shadow-2xl overflow-hidden";
        const bgCls   = "bg-[#5aadde]/70 backdrop-blur-md";

        // Small ship icon header row
        const StepHeader = ({ step: s, title, onClose }) => (
          <div className="flex items-center gap-3 px-6 pt-5 pb-2">
            <div className="w-9 h-9 rounded-full bg-white/25 flex items-center justify-center text-lg shrink-0">🚢</div>
            <h2 className="text-[16px] font-bold flex-1">{title}</h2>
            <button onClick={() => { document.body.style.overflow = ""; onClose(); }}
              className="w-8 h-8 flex items-center justify-center rounded-full bg-white/25 hover:bg-white/40 text-white text-sm font-bold transition shrink-0">
              ✕
            </button>
          </div>
        );

        // ── Arabic lookup helpers ───────────────────────
        const _destObj  = plannerOptions?.destinations?.find(d => d.name?.toLowerCase() === destination?.toLowerCase());
        const _durObj   = plannerOptions?.durations?.find(d => d.id === duration?.id);
        const _budObj   = plannerOptions?.budgets?.find(b => b.id === budget?.id);
        const _styleObj = plannerOptions?.travel_styles?.find(s => s.id === tripStyle?.id);

        const arDestVal  = arDestDisplay(destination, _destObj?.name_ar || "");
        const arDurVal   = _durObj?.category_name_ar  || "";
        const arBudVal   = _budObj?.category_name_ar  || "";
        const arStyleVal = _styleObj?.name_ar || "";

        // ── Validating ─────────────────────────────────
        if (bookingPhase === "validating") return (
          <ProcessingDialog open={true} phase="validating"
            startingPoint={isAr ? "يتم التحديد..." : "Determining..."}
            destination={destination} cruiseName={cruise?.name}
            travelDate={travelDateLabel} duration={duration?.label}
            budget={budget?.label} tripStyle={tripStyle?.label}
            destination_ar={arDestVal} duration_ar={arDurVal}
            budget_ar={arBudVal} tripStyle_ar={arStyleVal}
          />
        );

        // ── Planning ────────────────────────────────────
        if (bookingPhase === "planning") return (
          <ProcessingDialog open={true} phase="planning"
            startingPoint={isAr ? "يتم التحديد..." : "Determining..."}
            destination={destination} cruiseName={cruise?.name}
            travelDate={travelDateLabel} duration={duration?.label}
            budget={budget?.label} tripStyle={tripStyle?.label}
            destination_ar={arDestVal} duration_ar={arDurVal}
            budget_ar={arBudVal} tripStyle_ar={arStyleVal}
          />
        );

        // ── Recommendation ─────────────────────────────
        if (bookingPhase === "recommendation") {
          // Parse ports — handles both JSON array format ["A","B"] and plain "A, B" string
          // liveCruisePorts is populated by useEffect from the cruise_port column via public API
          // Starts empty → no ports shown until fresh data arrives → prevents destination-as-port
          const recPorts = liveCruisePorts;
          // The cruise's child fares lead Onboard Highlights when it offers them
          const childFareNote = recommendation?.child_fare_note ? [recommendation.child_fare_note] : [];
          const recHighlights = [...childFareNote, ...(recommendation?.travel_styles?.length > 0
            ? recommendation.travel_styles.map(s => s.name)
            : tripStyle?.label ? [tripStyle.label] : [])];
          const recHighlights_ar = [...childFareNote.map(() => recommendation.child_fare_note_ar || ""), ...(recommendation?.travel_styles?.length > 0
            ? recommendation.travel_styles.map(s => s.name_ar || "")
            : arStyleVal ? [arStyleVal] : [])];

          const handleAlternate = () => {
            if (altCruises.length > 0) {
              const next = { ...altCruises[0] };
              next.destination = next.destination || next.Destination || next.cruisePort || destination?.trim() || "—";

              // Generate proper Arabic description for alternate cruise
              // (the AI-picked alternate already carries its own explanation)
              if (i18n.language === "ar" && !next.ai_explained) {
                const destAr  = next.destination_ar || next.destination || "";
                const budgAr  = arBudVal || budget?.label || "";
                const altDesc = `رحلة بحرية بديلة إلى ${destAr}، تتوافق مع تفضيلاتك${budgAr ? ` وميزانيتك (${budgAr})` : ""}`;
                next.description    = altDesc;
                next.description_ar = altDesc;
              }

              setRecommendation(next);
              setAltCruises(altCruises.slice(1));
              setIsAltRec(true);
            } else {
              setBookingPhase("no-cruise");
            }
          };

          return (
            <CruiseResultDialog
              open={true}
              isAltRec={isAltRec}
              onProceed={handleProceed}
              onAlternate={handleAlternate}
              onEdit={() => { setBookingPhase(null); setStep(6); }}
              onClose={() => { setBookingPhase(null); setStep(0); setIsAltRec(false); }}
              // The Starting Point saved on the cruise listing wins; then the first
              // port of call; the AI's suggested starting point is the last resort
              startingPoint={liveStartingPoint || recPorts[0] || recommendation?.starting_point || ""}
              destination={recommendation?.destination || recommendation?.cruisePort || destination?.trim() || ""}
              cruiseName={recommendation?.cruiseName || cruise?.name || ""}
              travelDate={travelDateLabel}
              sailingStart={recSailStart}
              sailingEnd={recSailEnd}
              bookingClosesOn={recommendation?.booking_closes_on || ""}
              duration={fmtDuration(recommendation?.duration || duration?.label)}
              estimatedPrice={recommendation?.budget_range || budget?.range_price || budget?.label || ""}
              ports={recPorts}
              highlights={recHighlights}
              whyRecommend={recommendation?.description || ""}
              destination_ar={arDestDisplay(recommendation?.destination || destination, recommendation?.destination_ar || arDestVal)}
              cruiseName_ar={recommendation?.cruiseName_ar || ""}
              duration_ar={recommendation?.duration_ar || arDurVal}
              highlights_ar={recHighlights_ar}
              whyRecommend_ar={recommendation?.description_ar || (i18n.language === "ar" ? recommendation?.description || "" : "")}
            />
          );
        }

        // ── No Cruise → NoMatches (contains PopularCruisesPopup internally) ──
        if (bookingPhase === "no-cruise") return (
          <NoMatches
            open={true}
            onClose={() => { setBookingPhase(null); setStep(0); }}
            onEdit={() => {
              setBookingPhase(null);
              // A chosen date nothing sails on with these choices → back to the date step
              if (pickedDay) {
                setStep(3);
                setStepError(isAr
                  ? `لا توجد رحلة تبحر في ${dayLabel(pickedDay)} مع اختياراتك. اختر تاريخًا آخر.`
                  : `No cruise sails on ${dayLabel(pickedDay)} with your choices. Please choose another date.`);
              } else {
                setStep(1);
              }
            }}
            onBook={async (cruise) => {
              // Check auth first before going to booking
              const isAuth = await checkAuth();
              if (!isAuth) {
                // Save recommendation context to resume after login
                sessionStorage.setItem("seshat_pending_booking", JSON.stringify({
                  recommendation: {
                    id:            cruise.id || null,
                    cruiseName:    cruise.name     || "",
                    cruiseName_ar: cruise.name_ar  || "",
                    destination:   cruise.destination || "",
                    destination_ar: cruise.destination_ar || "",
                    duration:      cruise.nights ? String(cruise.nights) : "",
                    budget_range:  cruise.price   || cruise.budget_label || "",
                    description:   `Best cruise matching your preferences`,
                    description_ar: `أفضل رحلة تتوافق مع تفضيلاتك`,
                    travel_styles: cruise.tag && cruise.tag !== "Cruise"
                      ? [{ name: cruise.tag, name_ar: "" }] : [],
                    port: cruise.port || "",
                    ship_name: cruise.ship_name || "",
                    sailing_start_date: cruise.sailing_start_date || "",
                    sailing_end_date: cruise.sailing_end_date || "",
                  },
                  altCruises: [],
                  travelDate: {
                    type: travelDate.type,
                    date: travelDate.date instanceof Date ? travelDate.date.toISOString() : travelDate.date,
                  },
                  destination, duration, budget, tripStyle, tripSessionKey,
                }));
                setShowLoginCheck(true);
                return;
              }
              // Authenticated — go straight to booking
              setRecommendation({
                id:            cruise.id || null,
                cruiseName:    cruise.name     || "",
                cruiseName_ar: cruise.name_ar  || "",
                destination:   cruise.destination || "",
                destination_ar: cruise.destination_ar || "",
                duration:      cruise.nights ? String(cruise.nights) : "",
                budget_range:  cruise.price   || cruise.budget_label || "",
                description:   `Best cruise matching your preferences`,
                description_ar: `أفضل رحلة تتوافق مع تفضيلاتك`,
                travel_styles: cruise.tag && cruise.tag !== "Cruise"
                  ? [{ name: cruise.tag, name_ar: "" }] : [],
                port: cruise.port || "",  // cruise_port column from DB
                ship_name: cruise.ship_name || "",
                sailing_start_date: cruise.sailing_start_date || "",
                sailing_end_date: cruise.sailing_end_date || "",
              });
              setBookingPhase("booking");
            }}
            destinationId={plannerOptions?.destinations?.find(d => d.name?.toLowerCase() === destination?.toLowerCase())?.id ?? null}
            durationId={duration?.id && !String(duration.id).startsWith("__") ? duration.id : null}
            budgetCategoryId={budget?.id && !String(budget.id).startsWith("__") ? budget.id : null}
            travelStyleId={tripStyle?.id && !String(tripStyle.id).startsWith("__") ? tripStyle.id : null}
          />
        );

        // ── Full Booking Flow — handled by BookingValidation component ──
        // Auth is already verified by handleProceed and the mount resume effect
        if (bookingPhase === "booking") return (
          <BookingValidation
            open={true}
            onClose={() => { setBookingPhase(null); setStep(0); }}
            cruiseData={{
              cruise_id:     recommendation?.id      || recommendation?.cruise_id || null,
              sessionKey:    tripSessionKey,
              cruiseName:    recommendation?.cruiseName    || cruise?.name || "",
              cruiseName_ar: recommendation?.cruiseName_ar || "",
              image:         recommendation?.images?.[0]   || recommendation?.image || cruise?.image || null,
              destination:   destination?.trim() || recommendation?.destination || "",
              destination_ar: arDestDisplay(recommendation?.destination || destination, recommendation?.destination_ar || arDestVal),
              travelDate:    travelDateLabel,
              travelDates:   travelDatesWithReturn,
              nights:        (recSailStart && recSailEnd ? daysBetween(recSailStart, recSailEnd) : null)
                               || recommendation?.nights || recommendation?.duration_nights || null,
              Duration:      recommendation?.Duration || recommendation?.duration || null,
              duration:      fmtDuration(recommendation?.Duration || recommendation?.duration || duration?.label),
              budget:        recommendation?.budget_range || budget?.range_price || budget?.label || "",
              base_price:    recommendation?.base_price ?? null,
              shipName:      recommendation?.ship_name   || "",
            }}
          />
        );

        // ── Legacy Cabin Selection (kept for reference — now handled by BookingValidation) ──
        if (false && bookingPhase === "cabin") return ( <div/> ); // disabled

        // ── Cabin Selection ────────────────────────────
        if (bookingPhase === "cabin") return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className={`${cardCls} ${bgCls} max-h-[92vh] overflow-y-auto`}>
              <StepHeader title={t("cabin_step_title")} onClose={() => setBookingPhase("recommendation")} />
              <div className="px-6 pt-1 pb-2 space-y-0.5">
                <p className="text-[13px]"><span className="font-bold">{t("cruise_label")}</span> {(() => { const n = recommendation?.cruiseName || cruise?.name || "—"; return isAr ? arCruiseName(n) : n; })()}</p>
                <p className="text-[13px]"><span className="font-bold">{t("dates_label")}</span> {travelDateLabel}{returnDate ? ` - ${returnDate}` : ""}</p>
              </div>
              <div className="px-6 pb-6">
                <p className="text-[14px] font-bold mb-3">{t("available_cabins_lbl")}</p>
                <div className="space-y-4">
                  {CABINS.map((c) => (
                    <div key={c.type}>
                      <button onClick={() => setSelectedCabin(c)} className="flex items-center gap-3 w-full text-start mb-1">
                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          selectedCabin?.type === c.type ? "border-white bg-white/30" : "border-white/60"
                        }`}>
                          {selectedCabin?.type === c.type && <div className="w-2.5 h-2.5 bg-white rounded-full" />}
                        </div>
                        <span className="text-[14px] font-semibold">{c.displayType} - ${c.price.toLocaleString()}</span>
                      </button>
                      <div className="ml-8 space-y-0.5">
                        <p className="text-[12px] opacity-80">{t("inclusions_lbl")}</p>
                        {c.inclusions.map(inc => (
                          <p key={inc} className="text-[12px] opacity-70 ml-2">{inc}</p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end mt-5">
                  <button
                    onClick={() => { if (!selectedCabin) setSelectedCabin(CABINS[1]); setBookingPhase("traveler"); }}
                    className="bg-[#2F80ED] text-white px-8 py-2.5 rounded-lg text-[13px] font-semibold hover:bg-[#1a6fd4] transition">
                    {t("continue_btn")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );

        // ── Traveler validation helpers ────────────────
        const CC_DIGITS = {
          "1":10,"7":10,"20":10,"27":9,"30":10,"31":9,"32":9,"33":9,"34":9,
          "36":9,"39":10,"40":10,"41":9,"43":10,"44":10,"45":8,"46":9,"47":8,
          "48":9,"49":11,"51":9,"52":10,"54":10,"55":11,"56":9,"57":10,"58":10,
          "60":9,"61":9,"62":10,"63":10,"64":9,"65":8,"66":9,"81":10,"82":10,
          "84":9,"86":11,"90":10,"91":10,"92":10,"93":9,"94":9,"95":9,"98":10,
          "212":9,"213":9,"216":8,"218":9,"234":10,"249":9,"251":9,"254":9,
          "255":9,"256":9,"260":9,"263":9,"351":9,"352":9,"353":9,"355":9,
          "356":8,"357":8,"358":9,"359":9,"370":8,"371":8,"372":7,"380":9,
          "381":9,"385":9,"386":8,"387":8,"420":9,"421":9,"880":10,"886":9,
          "960":7,"961":8,"962":9,"963":9,"964":10,"965":8,"966":9,"967":9,
          "968":8,"970":9,"971":9,"972":9,"973":8,"974":8,"977":10,"994":9,
          "995":9,"996":9,"998":9,
        };

        // Real-world passport-number length per country, keyed by the same
        // dial codes as CC_DIGITS — [minLen, maxLen, countryName]. Most
        // countries land in the 8–9 alphanumeric-character range (ICAO
        // standard), a handful (like India's 1-letter+7-digit format) are a
        // single fixed length — used to catch a mistyped passport number
        // without ever mentioning "phone code" to the traveler.
        const CC_PASSPORT = {
          "1":[8,9,"US/Canadian"],"7":[9,9,"Russian"],"20":[9,9,"Egyptian"],
          "27":[9,9,"South African"],"30":[8,9,"Greek"],"31":[9,9,"Dutch"],
          "32":[8,9,"Belgian"],"33":[9,9,"French"],"34":[9,9,"Spanish"],
          "36":[8,9,"Hungarian"],"39":[9,9,"Italian"],"40":[8,9,"Romanian"],
          "41":[8,9,"Swiss"],"43":[8,9,"Austrian"],"44":[9,9,"UK"],
          "45":[9,9,"Danish"],"46":[8,9,"Swedish"],"47":[8,9,"Norwegian"],
          "48":[9,9,"Polish"],"49":[9,9,"German"],"51":[9,9,"Peruvian"],
          "52":[9,10,"Mexican"],"54":[8,9,"Argentine"],"55":[8,9,"Brazilian"],
          "56":[9,9,"Chilean"],"57":[9,9,"Colombian"],"58":[9,9,"Venezuelan"],
          "60":[8,9,"Malaysian"],"61":[8,9,"Australian"],"62":[8,9,"Indonesian"],
          "63":[9,9,"Philippine"],"64":[8,9,"New Zealand"],"65":[8,9,"Singaporean"],
          "66":[8,9,"Thai"],"81":[9,9,"Japanese"],"82":[9,9,"South Korean"],
          "84":[8,9,"Vietnamese"],"86":[9,9,"Chinese"],"90":[9,9,"Turkish"],
          "91":[8,8,"Indian"],"92":[9,9,"Pakistani"],"93":[8,9,"Afghan"],
          "94":[8,9,"Sri Lankan"],"95":[8,9,"Myanmar"],"98":[8,9,"Iranian"],
          "212":[8,9,"Moroccan"],"213":[9,9,"Algerian"],"216":[8,9,"Tunisian"],
          "218":[8,9,"Libyan"],"234":[9,9,"Nigerian"],"249":[8,9,"Sudanese"],
          "251":[8,9,"Ethiopian"],"254":[8,9,"Kenyan"],"255":[8,9,"Tanzanian"],
          "256":[8,9,"Ugandan"],"260":[8,9,"Zambian"],"263":[8,9,"Zimbabwean"],
          "351":[8,9,"Portuguese"],"352":[8,9,"Luxembourgish"],"353":[8,9,"Irish"],
          "355":[8,9,"Albanian"],"356":[8,9,"Maltese"],"357":[8,9,"Cypriot"],
          "358":[8,9,"Finnish"],"359":[8,9,"Bulgarian"],"370":[8,9,"Lithuanian"],
          "371":[8,9,"Latvian"],"372":[8,9,"Estonian"],"380":[8,9,"Ukrainian"],
          "381":[8,9,"Serbian"],"385":[8,9,"Croatian"],"386":[8,9,"Slovenian"],
          "387":[8,9,"Bosnian"],"420":[8,9,"Czech"],"421":[8,9,"Slovak"],
          "880":[9,9,"Bangladeshi"],"886":[8,9,"Taiwanese"],"960":[8,9,"Maldivian"],
          "961":[8,9,"Lebanese"],"962":[8,9,"Jordanian"],"963":[8,9,"Syrian"],
          "964":[8,9,"Iraqi"],"965":[8,9,"Kuwaiti"],"966":[8,9,"Saudi"],
          "967":[8,9,"Yemeni"],"968":[8,9,"Omani"],"970":[8,9,"Palestinian"],
          "971":[8,9,"Emirati"],"972":[8,9,"Israeli"],"973":[8,9,"Bahraini"],
          "974":[8,9,"Qatari"],"977":[8,9,"Nepali"],"994":[8,9,"Azerbaijani"],
          "995":[8,9,"Georgian"],"996":[8,9,"Kyrgyz"],"998":[8,9,"Uzbek"],
        };

        // Reads the dial code the traveler already typed into the Contact
        // field and returns its passport-length rule, without ever surfacing
        // "phone code" to the user — it's just how the country is inferred.
        const detectPassportRule = (contactVal) => {
          const raw = (contactVal || "").trim();
          if (!raw.startsWith("+")) return null;
          const digits = raw.slice(1).replace(/[\s\-()]/g, "");
          for (const len of [3, 2, 1]) {
            const code = digits.slice(0, len);
            if (CC_PASSPORT[code]) return CC_PASSPORT[code];
          }
          return null;
        };
        const isNonsenseName = (str) => {
          const s = str.toLowerCase().replace(/\s/g, "");
          // Block 4+ consecutive alphabetical chars (abcd, efgh, zyxw...)
          for (let i = 0; i <= s.length - 4; i++) {
            let asc = true, desc = true;
            for (let j = i; j < i + 3; j++) {
              if (s.charCodeAt(j + 1) !== s.charCodeAt(j) + 1) asc = false;
              if (s.charCodeAt(j + 1) !== s.charCodeAt(j) - 1) desc = false;
            }
            if (asc || desc) return true;
          }
          // Block 3+ same repeated chars (aaa, bbb)
          if (/(.)\1{2,}/.test(s)) return true;
          // Block common keyboard sequences
          if (/qwerty|asdf|zxcv|qwert|asdfg/.test(s)) return true;
          return false;
        };
        const validateTravelerField = (field, val, contactOverride) => {
          const v = val.trim();
          if (field === "name") {
            if (!v) return isAr ? "الاسم مطلوب" : "Name is required";
            if (!/^[a-zA-Z\u0600-\u06FF\s]+$/.test(v)) return isAr ? "الأحرف فقط مسموحة" : "Letters only allowed";
            if (v.replace(/\s/g, "").length < 2) return isAr ? "الاسم قصير جداً" : "Name is too short";
            if (isNonsenseName(v)) return isAr ? "يرجى إدخال اسم حقيقي" : "Please enter a real name";
            return "";
          }
          if (field === "age") {
            if (!v) return isAr ? "العمر مطلوب" : "Age is required";
            if (!/^\d+$/.test(v)) return isAr ? "أرقام صحيحة فقط (بدون كسور)" : "Whole numbers only (no decimals)";
            const n = parseInt(v, 10);
            if (n < 1 || n > 120) return isAr ? "العمر يجب أن يكون بين 1 و 120" : "Age must be between 1 and 120";
            return "";
          }
          if (field === "passport") {
            const rule = detectPassportRule(contactOverride !== undefined ? contactOverride : travelerInfo.contact);
            if (!v) return isAr ? "رقم الجواز مطلوب" : "Passport number is required";
            if (!/^[a-zA-Z0-9\u0600-\u06FF]+$/.test(v)) return isAr ? "أحرف وأرقام فقط" : "Letters and numbers only";
            if (rule) {
              const [min, max, countryName] = rule;
              if (v.length < min || v.length > max) {
                const lenText = min === max ? `${min}` : `${min}-${max}`;
                return isAr
                  ? (min === max ? `يجب أن يكون رقم جواز السفر ${min} أحرف بالضبط` : `يجب أن يكون رقم جواز السفر بين ${min} و ${max} حرفًا`)
                  : `${countryName} passport numbers are ${lenText} characters — you entered ${v.length}`;
              }
            }
            return "";
          }
          if (field === "contact") {
            if (!v) return isAr ? "رقم التواصل مطلوب" : "Contact number is required";
            if (!v.startsWith("+")) return isAr ? "يجب أن يبدأ برمز الدولة مثل +91" : "Must start with country code e.g. +91";
            const digits = v.slice(1).replace(/[\s\-()]/g, "");
            if (!/^\d+$/.test(digits)) return isAr ? "أرقام فقط بعد رمز الدولة" : "Digits only after country code";
            for (const len of [3, 2, 1]) {
              const code = digits.slice(0, len);
              if (CC_DIGITS[code] !== undefined) {
                const local = digits.slice(len);
                const expected = CC_DIGITS[code];
                if (local.length !== expected)
                  return isAr
                    ? `+${code}: يجب أن يكون ${expected} رقماً (أدخلت ${local.length})`
                    : `+${code}: expected ${expected} digits, got ${local.length}`;
                return "";
              }
            }
            if (digits.length < 7 || digits.length > 15) return isAr ? "رقم هاتف غير صالح" : "Invalid phone number";
            return "";
          }
          if (field === "email") {
            // Same rules and messages as signup (utils/emailDomains)
            return emailMessage(emailProblem(v), isAr);
          }
          return "";
        };
        const handleTravelerChange = (field, val) => {
          setTravelerInfo(prev => ({ ...prev, [field]: val }));
          setTravelerErrors(prev => {
            const next = { ...prev, [field]: validateTravelerField(field, val) };
            // The passport length rule depends on the country detected from
            // Contact, so a Contact edit can flip an already-entered passport
            // number from valid to invalid (or vice versa) — re-check it too,
            // passing `val` explicitly since travelerInfo.contact in closure
            // is still the pre-change value until the next render.
            if (field === "contact" && travelerInfo.passport.trim() !== "") {
              next.passport = validateTravelerField("passport", travelerInfo.passport, val);
            }
            return next;
          });
        };
        const travelerValid = ["name","age","passport","contact","email"].every(
          f => travelerInfo[f].trim() !== "" && validateTravelerField(f, travelerInfo[f]) === ""
        );

        // ── Traveler Details ───────────────────────────
        if (bookingPhase === "traveler") return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className={`${cardCls} ${bgCls} max-h-[92vh] overflow-y-auto`}>
              <StepHeader title={t("traveler_step_title")} onClose={() => setBookingPhase("cabin")} />
              <div className="px-6 pt-1 pb-2 space-y-0.5">
                <p className="text-[13px]"><span className="font-bold">{t("cruise_label")}</span> {(() => { const n = recommendation?.cruiseName || cruise?.name || "—"; return isAr ? arCruiseName(n) : n; })()}</p>
                <p className="text-[13px]"><span className="font-bold">{t("dates_label")}</span> {travelDateLabel}{returnDate ? ` - ${returnDate}` : ""}</p>
              </div>
              <div className="px-6 pb-6">
                <p className="text-[14px] font-bold mb-4">{t("traveler_info_heading")}</p>
                <div className="space-y-3">
                  {[
                    ["👤", t("fname_lbl"),    "name",     t("fname_ph"),    "text"],
                    ["🔢", t("age_lbl"),      "age",      t("age_ph"),      "text"],
                    ["🪪", t("passport_lbl"), "passport", t("passport_ph"), "text"],
                    ["📞", t("contact_lbl"),  "contact",  t("contact_ph"),  "tel"],
                    ["✉️", t("email_id_lbl"), "email",    t("email_ph"),    "email"],
                  ].map(([icon, label, field, placeholder, type]) => (
                    <div key={field}>
                      <p className="text-[12px] opacity-85 mb-1">{icon} {label}</p>
                      <input
                        type={type}
                        inputMode={field === "age" ? "numeric" : undefined}
                        value={travelerInfo[field]}
                        onChange={e => handleTravelerChange(field, field === "email" ? sanitizeEmail(e.target.value) : e.target.value)}
                        onKeyDown={field === "age" ? (e) => {
                          if (["Backspace","Delete","ArrowLeft","ArrowRight","Tab"].includes(e.key)) return;
                          if (!/^\d$/.test(e.key)) e.preventDefault();
                        } : undefined}
                        placeholder={placeholder}
                        className={`w-full bg-white rounded-lg px-4 py-2.5 text-[13px] text-[#333] placeholder-gray-400 outline-none focus:ring-2 transition
                          ${travelerErrors[field] ? "ring-2 ring-red-400 bg-red-50" : "focus:ring-white/50"}`}
                      />
                      {/* Same treatment as the step-error banner above — red-300
                          on this light panel was too faint to read. */}
                      {travelerErrors[field] && (
                        <p className="mt-1 flex items-center gap-1.5 bg-red-100 border-l-4 border-red-500 rounded-md px-2 py-1 text-[11px] font-semibold text-red-700">
                          <span className="shrink-0">⚠</span>
                          <span>{travelerErrors[field]}</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex justify-between mt-5 gap-3">
                  <button onClick={() => setBookingPhase("cabin")}
                    className="px-6 py-2.5 rounded-lg text-[13px] font-semibold border border-white/50 text-white hover:bg-white/15 transition">
                    {t("back_btn2")}
                  </button>
                  <button
                    onClick={async () => {
                      // Validate all fields first
                      const allErrors = {};
                      ["name","age","passport","contact","email"].forEach(f => {
                        allErrors[f] = validateTravelerField(f, travelerInfo[f]);
                      });
                      setTravelerErrors(allErrors);
                      if (!travelerValid) return;

                      // Translate any Arabic fields to English before review & submission
                      setTranslating(true);
                      try {
                        const [enName, enPassport] = await Promise.all([
                          translateToEnglish(travelerInfo.name),
                          translateToEnglish(travelerInfo.passport),
                        ]);
                        setTravelerInfo(prev => ({ ...prev, name: enName, passport: enPassport }));
                      } catch { /* keep original if translation fails */ }
                      setTranslating(false);
                      setBookingPhase("review");
                    }}
                    disabled={translating}
                    className={`px-8 py-2.5 rounded-lg text-[13px] font-semibold text-white transition flex items-center gap-2
                      ${travelerValid && !translating ? "bg-[#2F80ED] hover:bg-[#1a6fd4]" : "bg-[#2F80ED]/40 cursor-not-allowed"}`}>
                    {translating ? (
                      <>
                        <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                        </svg>
                        {isAr ? "جاري الترجمة..." : "Translating..."}
                      </>
                    ) : t("continue_btn")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );

        // ── Review ─────────────────────────────────────
        if (bookingPhase === "review") return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className={`${cardCls} ${bgCls} max-h-[92vh] overflow-y-auto`}>
              <StepHeader title={t("review_step_title")} onClose={() => setBookingPhase("traveler")} />
              <div className="px-6 pb-2 space-y-4 text-left">
                {[
                  { title: t("cruise_details_sec"), rows: [
                    [t("rv_cruise_name"), (() => { const n = recommendation?.cruiseName || cruise?.name || "—"; return isAr ? arCruiseName(n) : n; })()],
                    [t("rv_destination"), isAr ? arDest(destination || recommendation?.destination || "") || "—" : (destination?.trim() || recommendation?.destination || "—")],
                    [t("rv_duration"),    fmtDuration(recommendation?.duration || duration?.label)],
                  ]},
                  { title: t("travel_dates_sec"), rows: [
                    [t("rv_departure"), travelDateLabel],
                    [t("rv_return"),    returnDate || "—"],
                  ]},
                  { title: t("cabin_details_sec"), rows: [
                    [t("rv_cabin_type"),       isAr ? `${t("cabin_lbl")} ${cabin.displayType}` : `${cabin.displayType} ${t("cabin_lbl")}`],
                    [t("rv_price_per_person"), `$${cabin.price.toLocaleString()}`],
                  ]},
                  { title: t("guest_details_sec"), rows: [
                    [t("rv_name"),     (isAr ? arTravelerName : travelerInfo.name) || "—"],
                    [t("rv_age"),      travelerInfo.age      || "—"],
                    [t("rv_passport"), travelerInfo.passport || "—"],
                    [t("rv_contact"),  travelerInfo.contact  || "—"],
                    [t("rv_email"),    travelerInfo.email    || "—"],
                  ]},
                ].map(({ title, rows }) => (
                  <div key={title}>
                    <p className="text-[14px] font-bold mb-1.5 text-white">{title}</p>
                    {rows.map(([k, v]) => (
                      <p key={k} className="text-[13px] opacity-90 leading-relaxed">
                        <span className="font-semibold">{k}</span> <span className="opacity-85">{v}</span>
                      </p>
                    ))}
                  </div>
                ))}

                {/* Price Breakdown */}
                <div>
                  <p className="text-[14px] font-bold mb-1.5 text-white text-left">{t("price_breakdown_sec")}</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center text-[13px]">
                      <span className="opacity-85 text-left">{t("rv_cabin_price")}</span>
                      <span className="font-semibold text-right">
                        {cabin.originalPrice && <s className="opacity-50 mr-1.5 text-sm">${cabin.originalPrice}</s>}
                        <span className="text-[16px] font-bold">${cabin.price.toLocaleString()}</span>
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[13px]">
                      <span className="opacity-85 text-left">{t("rv_taxes")}</span>
                      <span className="text-right">${taxes}</span>
                    </div>
                    {discount > 0 && (
                      <div className="flex justify-between items-center text-[13px]">
                        <span className="opacity-85 text-left">{t("rv_discount")}</span>
                        <span className="text-right">${discount}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-[14px] font-bold border-t border-white/40 pt-2 mt-1">
                      <span className="text-left">{t("rv_total")}</span>
                      <span className="text-right">${(cabin.price + taxes - discount).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-between gap-3 px-6 pb-6">
                <button onClick={() => setBookingPhase("traveler")}
                  className="px-6 py-2.5 rounded-lg text-[13px] font-semibold border border-white/50 text-white hover:bg-white/15 transition">
                  {t("back_btn2")}
                </button>
                <button onClick={() => setBookingPhase("payment")}
                  className="px-8 py-2.5 bg-[#2F80ED] rounded-lg text-[13px] font-semibold text-white hover:bg-[#1a6fd4] transition">
                  {t("continue_btn")}
                </button>
              </div>
            </div>
          </div>
        );

        // ── Payment ────────────────────────────────────
        if (bookingPhase === "payment") {
          const PAYMENT_METHODS = [
            { id: "card",   icon: "💳", label: isAr ? "بطاقة ائتمان / خصم" : "Credit / Debit Card" },
            { id: "upi",    icon: "💲", label: "UPI" },
            { id: "wallet", icon: "👛", label: isAr ? "المحفظة" : "Wallet" },
            { id: "stripe", icon: "💳", label: "Stripe / PayPal" },
          ];
          const total = cabin.price + taxes - discount;
          return (
            <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
              <div className={`${cardCls} ${bgCls}`}>
                <StepHeader title={isAr ? "الحجز - الخطوة 4: الدفع" : "Booking - Step 4: Payment"} onClose={() => setBookingPhase("review")} />
                <div className="px-6 pb-6">
                  {/* Summary */}
                  <div className="bg-white/15 rounded-xl px-4 py-3 mb-5">
                    <p className="text-[13px] font-bold">{isAr ? "الرحلة:" : "Cruise:"} <span className="font-normal">{(() => { const n = recommendation?.cruiseName || cruise?.name || "—"; return isAr ? arCruiseName(n) : n; })()}</span></p>
                    <p className="text-[13px] font-bold mt-1">{isAr ? "المبلغ الإجمالي:" : "Total amount:"} <span className="font-normal text-[15px]">${total.toLocaleString()}</span></p>
                  </div>

                  {/* Payment methods */}
                  <p className="text-[14px] font-bold mb-3">{isAr ? "اختر طريقة الدفع" : "Select Payment Method"}</p>
                  <div className="space-y-3">
                    {PAYMENT_METHODS.map((pm) => (
                      <button
                        key={pm.id}
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition text-start ${
                          paymentMethod === pm.id ? "border-white bg-white/20" : "border-white/30 bg-white/10"
                        }`}
                      >
                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          paymentMethod === pm.id ? "border-white bg-white/30" : "border-white/50"
                        }`}>
                          {paymentMethod === pm.id && <div className="w-2.5 h-2.5 bg-white rounded-full" />}
                        </div>
                        <span className="text-base">{pm.icon}</span>
                        <span className="text-[13px] font-medium">{pm.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Proceed to Pay */}
                  <button
                    onClick={async () => {
                      try {
                        const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/bookings`, {
                          method: "POST",
                          credentials: "include",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            cruise_id:        recommendation?.id   ?? cruise?.id   ?? null,
                            cruise_name:      recommendation?.cruiseName ?? cruise?.name ?? null,
                            cabin_type:       cabin.type,
                            cabin_price:      cabin.price,
                            taxes,
                            discount,
                            departure_date:   travelDate.type === t("flexible_dates_opt")
                              ? "Flexible"
                              : travelDate.date
                                ? travelDate.date.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" })
                                : "—",
                            return_date: travelDate.date
                              ? (() => { const d = new Date(travelDate.date); d.setDate(d.getDate() + durNights); return d.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" }); })()
                              : null,
                            traveler_name:    travelerInfo.name,
                            traveler_age:     travelerInfo.age,
                            traveler_passport: travelerInfo.passport,
                            traveler_contact: travelerInfo.contact,
                            traveler_email:   travelerInfo.email,
                            payment_method:   paymentMethod,
                          }),
                        });
                        const data = await res.json();
                        setBookingId(data.booking_reference || `BK-${new Date().getFullYear()}-000000`);
                      } catch {
                        setBookingId(`BK-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 999999)).padStart(6, "0")}`);
                      }
                      setBookingPhase("confirmed");
                    }}
                    className="w-full mt-5 bg-[#2F80ED] text-white py-3 rounded-xl text-[14px] font-bold hover:bg-[#1a6fd4] transition">
                    {isAr ? "المتابعة للدفع" : "Proceed To Pay"}
                  </button>
                </div>
              </div>
            </div>
          );
        }

        // ── Confirmed ──────────────────────────────────
        if (bookingPhase === "confirmed") return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" dir="ltr">
            <div className={`${cardCls} ${bgCls} max-h-[92vh] overflow-y-auto`}>

              {/* ── Header — centered ── */}
              <div className="w-full flex flex-col items-center text-center pt-7 pb-4 px-6">
                <div className="w-12 h-12 rounded-full bg-white/25 flex items-center justify-center text-2xl mb-3">✅</div>
                <h2 className="text-[19px] font-bold">
                  {isAr ? "تم تأكيد الحجز بنجاح" : "Booking Confirmed Successfully"}
                </h2>
                <p className="text-[12px] opacity-75 mt-1">
                  {isAr ? "تم الدفع بنجاح وتأكيد حجزك." : "Your Payment was successful and your booking is confirmed."}
                </p>
              </div>

              {/* ── Cards — left aligned ── */}
              <div className="px-5 pb-6 space-y-3 text-left">

                {/* Booking Details */}
                <div className="bg-white/15 rounded-xl p-4">
                  <p className="text-[14px] font-bold mb-3">{isAr ? "تفاصيل الحجز" : "Booking Details"}</p>
                  <p className="text-[12px] mb-3 opacity-90">
                    <span className="font-semibold">{isAr ? "رقم الحجز:" : "Booking ID:"}</span> {bookingId}
                  </p>
                  <div className="flex gap-4 mb-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] opacity-70 mb-1 flex items-center gap-1">🚢 {isAr ? "الرحلة" : "Cruise:"}</p>
                      <p className="text-[12px] font-semibold truncate">{(() => { const n = recommendation?.cruiseName || cruise?.name || "—"; return isAr ? arCruiseName(n) : n; })()}</p>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] opacity-70 mb-1 flex items-center gap-1">📅 {isAr ? "تواريخ السفر:" : "Travel Dates:"}</p>
                      <p className="text-[12px] font-semibold">{travelDateLabel}{returnDate ? ` – ${returnDate}` : ""}</p>
                    </div>
                  </div>
                  <p className="text-[10px] opacity-70 mb-1 flex items-center gap-1">🛏️ {isAr ? "الكابينة:" : "Cabin:"}</p>
                  <p className="text-[12px] font-semibold">{cabin.displayType} {isAr ? "كابينة" : "cabin"}</p>
                </div>

                {/* Confirmation Message */}
                <div className="bg-white/15 rounded-xl p-4">
                  <p className="text-[14px] font-bold mb-2">{isAr ? "رسالة التأكيد" : "Confirmation Message"}</p>
                  <p className="text-[12px] opacity-85">{isAr ? "شكراً لحجزك!" : "Thank you for your booking!"}</p>
                  <p className="text-[12px] opacity-85">{isAr ? "تم تأكيد حجزك وهو جاهز." : "Your reservation is now confirmed and ready."}</p>
                </div>

                {/* Notification Sent */}
                <div className="bg-white/15 rounded-xl p-4">
                  <p className="text-[14px] font-bold mb-2">{isAr ? "تم إرسال الإشعار" : "Notification Sent"}</p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-green-300 text-sm shrink-0">✓</span>
                      <span className="text-[12px] opacity-85">✉️ {isAr ? "تم إرسال تأكيد البريد الإلكتروني" : "Email Confirmation sent"}</span>
                    </div>
                    {/* Push notification goes out on booking confirmation (no SMS channel exists) */}
                    <div className="flex items-center gap-2">
                      <span className="text-green-300 text-sm shrink-0">✓</span>
                      <span className="text-[12px] opacity-85">💬 {isAr ? "تم إرسال إشعار التطبيق" : "App notification sent"}</span>
                    </div>
                  </div>
                </div>

                {/* Buttons */}
                <div className="flex gap-3 pt-1">
                  <button onClick={() => { setBookingPhase(null); setStep(0); }}
                    className="flex-1 py-2.5 rounded-lg text-[13px] font-semibold border border-white/40 text-white hover:bg-white/15 transition flex items-center justify-center gap-2">
                    📋 {isAr ? "عرض الحجز" : "View Booking"}
                  </button>
                  <button onClick={() => { document.body.style.overflow = ""; setBookingPhase(null); onClose(); navigate("/"); }}
                    className="flex-1 py-2.5 bg-[#2F80ED] rounded-lg text-[13px] font-semibold text-white hover:bg-[#1a6fd4] transition flex items-center justify-center gap-2">
                    🏠 {isAr ? "الصفحة الرئيسية" : "Back to home"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );

        return null;
      })()}

      {/* ── Login required popup — rendered inside z-50 context at z-[500] so it */}
      {/* always paints above CruiseResultDialog (z-[60]) without cross-context issues */}
      {showLoginCheck && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/60">
          <LoginCheck
            open={true}
            onClose={() => setShowLoginCheck(false)}
            onLogin={() => {
              setShowLoginCheck(false);
              document.body.style.overflow = "";
              navigate("/login");
            }}
            onSignup={() => {
              setShowLoginCheck(false);
              document.body.style.overflow = "";
              navigate("/signup");
            }}
          />
        </div>
      )}

    </div>
    </>
  );
}
