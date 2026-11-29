import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { X, User, Calendar, IdCard, Phone, Mail, Home, FileText,
         CreditCard, Smartphone, Wallet, Download, Printer, Share2,
         RotateCcw, MapPin, Ship, AlertCircle, CheckCircle } from "lucide-react";

import validationBg from "../../assets/curiseImageHD.png";
import bookingBg    from "../../assets/LuxuryCruise.png";
import PaymentFlow  from "./PaymentFlow";
import CountdownBadge from "./CountdownBadge";
import LoginCheck from "../LoginCheck";
import { useBookingCountdown } from "../../hooks/useBookingCountdown";

const BASE = import.meta.env.VITE_API_BASE_URL;

// ── Arabic text map ───────────────────────────────────────────────────────────
const AR = {
  validating:      "التحقق من حجزك",
  checking:        "جارٍ التحقق:",
  cruiseAvail:     "توفر الرحلة البحرية",
  dateValidity:    "صحة تاريخ السفر",
  pleaseWait:      "يرجى الانتظار",
  step1Title:      "الحجز – الخطوة 1: اختيار الكابينة",
  cruise:          "الرحلة:",
  dates:           "التواريخ:",
  availCabins:     "الكابينات المتاحة:",
  standard:        "قياسي",
  deluxe:          "ديلوكس",
  suite:           "جناح",
  inclusions:      "المميزات:",
  basicRoom:       "غرفة أساسية",
  stdMeals:        "وجبات قياسية",
  commonAreas:     "الوصول إلى المناطق المشتركة",
  seaView:         "غرفة بإطلالة على البحر",
  premiumRoom:     "غرفة متميزة",
  freeWifi:        "واي فاي مجاني",
  luxSuite:        "جناح فاخر",
  privBalcony:     "شرفة خاصة",
  vipServices:     "خدمات VIP",
  continue:        "متابعة",
  back:            "رجوع",
  step2Title:      "الحجز – الخطوة 2: بيانات المسافر",
  travelerInfo:    "معلومات المسافر",
  fullName:        "الاسم الكامل:",
  age:             "العمر:",
  passportId:      "رقم جواز السفر:",
  contactNum:      "رقم التواصل:",
  emailId:         "البريد الإلكتروني:",
  step3Title:      "الحجز – الخطوة 3: مراجعة",
  cruiseDetails:   "تفاصيل الرحلة",
  cruiseName:      "اسم الرحلة:",
  destination:     "الوجهة:",
  duration:        "المدة:",
  nights:          "ليالٍ",
  travelDates:     "تواريخ السفر",
  departure:       "المغادرة:",
  return:          "العودة:",
  cabinDetails:    "تفاصيل الكابينة",
  cabinType:       "نوع الكابينة:",
  pricePerPerson:  "السعر للشخص:",
  guestDetails:    "بيانات الضيف",
  name:            "الاسم:",
  passport:        "رقم جواز السفر:",
  contact:         "التواصل:",
  email:           "البريد:",
  priceBreakdown:  "تفصيل السعر",
  basePrice:       "السعر الأساسي:",
  cabinPrice:      "سعر الكابينة:",
  taxes:           "الضرائب والرسوم:",
  discount:        "خصم:",
  total:           "الإجمالي:",
  step4Title:      "الحجز – الخطوة 4: الدفع",
  totalAmount:     "المبلغ الإجمالي:",
  selectPayment:   "اختر طريقة الدفع",
  creditCard:      "بطاقة ائتمان / مدين",
  upi:             "UPI",
  wallet:          "محفظة إلكترونية",
  stripe:          "Stripe / PayPal",
  proceedToPay:    "تقدم للدفع",
  upiPayment:      "الدفع عبر UPI",
  enterUpi:        "أدخل معرف UPI: [مثال@upi]",
  payViaUpi:       "الدفع عبر UPI",
  walletPayment:   "الدفع عبر المحفظة",
  walletBalance:   "رصيد المحفظة",
  payViaWallet:    "الدفع عبر المحفظة",
  stripeTitle:     "Stripe / PayPal",
  redirectMsg:     "سيتم تحويلك لإتمام الدفع بشكل آمن.",
  amountToPay:     "المبلغ المطلوب دفعه",
  continueStripe:  "المتابعة إلى Stripe",
  enterPayDetails: "أدخل بيانات الدفع",
  cardNumber:      "رقم البطاقة:",
  cardHolder:      "اسم حامل البطاقة:",
  expiryDate:      "تاريخ الانتهاء:",
  cvv:             "CVV:",
  securePayment:   "دفعك آمن",
  payNow:          "ادفع الآن",
  processingPay:   "جارٍ معالجة الدفع",
  doNotRefresh:    "يرجى عدم التحديث أو الرجوع",
  validatingPay:   "التحقق من بيانات الدفع",
  otp3d:           "إجراء مصادقة OTP / ثلاثية الأبعاد",
  paySuccess:      "تم الدفع بنجاح",
  payCompleted:    "تم إتمام دفعك.",
  bookingId:       "رقم الحجز:",
  viewBooking:     "عرض الحجز",
  downloadTicket:  "تحميل التذكرة",
  eTicket:         "تذكرة إلكترونية",
  ticketId:        "رقم التذكرة:",
  cruiseInfo:      "تفاصيل الرحلة",
  ship:            "السفينة:",
  portsCovered:    "الموانئ المشمولة:",
  passenger:       "بيانات المسافر",
  travelDatesPort: "تواريخ السفر والموانئ",
  qrCode:          "رمز QR / الباركود",
  scanBoarding:    "(مسح عند الصعود)",
  cabinNo:         "رقم الكابينة:",
  downloadPdf:     "تحميل PDF",
  print:           "طباعة",
  share:           "مشاركة",
  payFailed:       "فشل الدفع",
  payFailedMsg:    "حدث خطأ في عملية الدفع",
  possibleReasons: "الأسباب المحتملة:",
  insufficientBal: "• رصيد غير كافٍ",
  networkIssue:    "• مشكلة في الشبكة",
  retryPayment:    "إعادة المحاولة",
  changeMethod:    "تغيير الطريقة",
  cabin:           "كابينة",
};

// ── Shared card background ────────────────────────────────────────────────────
// Uploaded filenames can contain spaces/commas — unescaped in a CSS url(), that's
// invalid syntax and the browser silently drops the whole background-image
// declaration. Quote + encodeURI to keep it valid regardless of the filename.
const cardStyle = (bg = validationBg) => ({
  backgroundImage: `linear-gradient(rgba(119,191,255,0.88),rgba(119,191,255,0.88)),url("${encodeURI(bg)}")`,
  backgroundSize: "cover", backgroundPosition: "center",
});

// ── Blinking Star Rating (Flipkart style) ─────────────────────────────────────
export function StarRating({ rating = 0, max = 5 }) {
  return (
    <div style={{ display:"flex", gap:"4px", alignItems:"center" }}>
      {Array.from({ length: max }, (_, i) => {
        const filled = i < Math.round(rating);
        return (
          <svg key={i} width="18" height="18" viewBox="0 0 24 24"
            fill={filled ? "#FFD700" : "none"}
            stroke={filled ? "#FFD700" : "rgba(255,255,255,0.4)"}
            strokeWidth="1.5"
            style={filled ? {
              animation:`starBlink 1.4s ease-in-out infinite`,
              animationDelay:`${i * 0.15}s`,
              filter:"drop-shadow(0 0 4px #FFD700)",
            } : {}}>
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
        );
      })}
      {rating > 0 && <span style={{ color:"#FFD700", fontSize:"13px", fontWeight:600, marginLeft:"4px" }}>{Number(rating).toFixed(1)}</span>}
      <style>{`@keyframes starBlink{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.6;transform:scale(1.15)}}`}</style>
    </div>
  );
}

// ── Spinner ────────────────────────────────────────────────────────────────────
function Spinner({ size = 36, color = "white" }) {
  return (
    <>
      <div style={{ width:size, height:size, borderRadius:"50%", border:`3px solid rgba(255,255,255,0.3)`, borderTopColor:color, animation:"bvspin 0.9s linear infinite" }}/>
      <style>{`@keyframes bvspin{to{transform:rotate(360deg)}}`}</style>
    </>
  );
}

// ── Circle icon wrapper ───────────────────────────────────────────────────────
function CircleWrap({ children, bg = "rgba(255,255,255,0.25)" }) {
  return (
    <div style={{ width:64, height:64, borderRadius:"50%", background:bg, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 16px" }}>
      {children}
    </div>
  );
}

// ── Inline small icons ─────────────────────────────────────────────────────────
const TickSm  = () => <div style={{ width:18,height:18,borderRadius:"50%",border:"2px solid #4CAF50",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0 }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#4CAF50" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg></div>;
const CrossSm = () => <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>;
const CheckSm = () => <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>;

// ── Close button ───────────────────────────────────────────────────────────────
function CloseBtn({ onClose }) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  return (
    <button onClick={onClose} className={`absolute top-4 w-7 h-7 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/35 text-white transition shrink-0 ${isAr ? "left-4" : "right-4"}`}>
      <X size={16}/>
    </button>
  );
}

// ── Booking step header ────────────────────────────────────────────────────────
// Extra top margin in Arabic only: the close button (top-4 right-4) and
// countdown badge (top-5 right-14) are absolutely positioned in that same
// top-right corner, and a longer Arabic title otherwise sits right against them.
function StepHeader({ title, isAr }) {
  return (
    <div className={`flex items-center gap-3 mb-3 ${isAr ? "mt-4" : ""}`}>
      <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
        <Ship size={18} className="text-white"/>
      </div>
      <h2 className="text-white text-[17px] font-semibold leading-tight">{title}</h2>
    </div>
  );
}

// ── Cruise summary line ────────────────────────────────────────────────────────
function CruiseSummary({ cruiseName, dates, isAr }) {
  return (
    <div className="text-white text-[12px] mb-4 flex flex-col gap-0.5" dir={isAr ? "rtl" : "ltr"}>
      {cruiseName && <p><span className="font-semibold">{isAr ? "الرحلة: " : "Cruise: "}</span>{cruiseName}</p>}
      {dates      && <p><span className="font-semibold">{isAr ? "التواريخ: " : "Dates: "}</span>{dates}</p>}
    </div>
  );
}

// ── Payment radio option ───────────────────────────────────────────────────────
function PayOption({ Icon, label, selected, onClick }) {
  return (
    <button onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition text-start ${selected ? "border-white bg-white/20" : "border-white/30 bg-white/10 hover:bg-white/15"}`}>
      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${selected ? "border-white bg-white/30" : "border-white/50"}`}>
        {selected && <div className="w-2.5 h-2.5 bg-white rounded-full"/>}
      </div>
      <Icon size={16} className="text-white shrink-0"/>
      <span className="text-[13px] font-medium text-white">{label}</span>
    </button>
  );
}

// ── Text input ─────────────────────────────────────────────────────────────────
function BInput({ label, placeholder, type = "text", value, onChange }) {
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-white/90 text-[12px] font-medium">{label}</label>}
      <input type={type} placeholder={placeholder} value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full h-[38px] rounded-xl bg-white/90 text-[#333] px-4 outline-none focus:ring-2 focus:ring-white placeholder:text-[#A3A3A3] text-[13px]"/>
    </div>
  );
}

// ── Inline QR pattern (no external lib needed) ────────────────────────────────
function QrCode({ data }) {
  return (
    <div style={{ background:"#fff", borderRadius:10, padding:12, display:"inline-block" }}>
      <svg width="120" height="120" viewBox="0 0 100 100">
        {/* corners */}
        <rect x="5"  y="5"  width="30" height="30" fill="none" stroke="#000" strokeWidth="3"/>
        <rect x="10" y="10" width="20" height="20" fill="#000"/>
        <rect x="65" y="5"  width="30" height="30" fill="none" stroke="#000" strokeWidth="3"/>
        <rect x="70" y="10" width="20" height="20" fill="#000"/>
        <rect x="5"  y="65" width="30" height="30" fill="none" stroke="#000" strokeWidth="3"/>
        <rect x="10" y="70" width="20" height="20" fill="#000"/>
        {/* data pattern */}
        <rect x="40" y="5"  width="6" height="6" fill="#000"/>
        <rect x="48" y="5"  width="6" height="6" fill="#000"/>
        <rect x="40" y="13" width="6" height="6" fill="#000"/>
        <rect x="48" y="21" width="6" height="6" fill="#000"/>
        <rect x="40" y="40" width="6" height="6" fill="#000"/>
        <rect x="48" y="48" width="6" height="6" fill="#000"/>
        <rect x="65" y="40" width="6" height="6" fill="#000"/>
        <rect x="73" y="48" width="6" height="6" fill="#000"/>
        <rect x="65" y="56" width="6" height="6" fill="#000"/>
        <rect x="73" y="64" width="6" height="6" fill="#000"/>
        <rect x="81" y="56" width="6" height="6" fill="#000"/>
        <rect x="40" y="56" width="6" height="6" fill="#000"/>
        <rect x="48" y="65" width="6" height="6" fill="#000"/>
        <rect x="40" y="73" width="6" height="6" fill="#000"/>
        <rect x="56" y="73" width="6" height="6" fill="#000"/>
        <rect x="56" y="40" width="6" height="6" fill="#000"/>
        <rect x="56" y="56" width="6" height="6" fill="#000"/>
        <rect x="56" y="13" width="6" height="6" fill="#000"/>
      </svg>
    </div>
  );
}

// ── Shared overlay wrapper ─────────────────────────────────────────────────────
function Wrap({ children, bg, wide = false, countdown }) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60">
      <div className={`relative z-10 rounded-2xl px-6 py-5 ${wide ? "w-[95%] max-w-2xl" : "w-[95%] max-w-xl"} max-h-[90vh] overflow-y-auto shadow-xl text-left text-white`}
        style={cardStyle(bg)}>
        <CountdownBadge remainingMs={countdown} position={isAr ? "top-5 left-14" : "top-5 right-14"}/>
        {children}
      </div>
    </div>
  );
}

// ── shorthand text helper ─────────────────────────────────────────────────────
const tx = (isAr, key, en) => isAr ? (AR[key] || en) : en;

// ── Country code → [local digits required, country name] ─────────────────────
const PHONE_RULES = {
  "1":["10","USA / Canada"],"7":["10","Russia"],"20":["10","Egypt"],
  "27":["9","South Africa"],"30":["10","Greece"],"31":["9","Netherlands"],
  "32":["9","Belgium"],"33":["9","France"],"34":["9","Spain"],
  "36":["9","Hungary"],"39":["10","Italy"],"40":["9","Romania"],
  "41":["9","Switzerland"],"43":["10","Austria"],"44":["10","UK"],
  "45":["8","Denmark"],"46":["9","Sweden"],"47":["8","Norway"],
  "48":["9","Poland"],"49":["11","Germany"],"51":["9","Peru"],
  "52":["10","Mexico"],"54":["10","Argentina"],"55":["11","Brazil"],
  "56":["9","Chile"],"57":["10","Colombia"],"58":["10","Venezuela"],
  "60":["9","Malaysia"],"61":["9","Australia"],"62":["10","Indonesia"],
  "63":["10","Philippines"],"64":["9","New Zealand"],"65":["8","Singapore"],
  "66":["9","Thailand"],"81":["10","Japan"],"82":["10","South Korea"],
  "84":["9","Vietnam"],"86":["11","China"],"90":["10","Turkey"],
  "91":["10","India"],"92":["10","Pakistan"],"93":["9","Afghanistan"],
  "94":["9","Sri Lanka"],"95":["9","Myanmar"],"98":["10","Iran"],
  "212":["9","Morocco"],"213":["9","Algeria"],"216":["8","Tunisia"],
  "218":["9","Libya"],"220":["7","Gambia"],"221":["9","Senegal"],
  "222":["8","Mauritania"],"223":["8","Mali"],"224":["9","Guinea"],
  "225":["10","Ivory Coast"],"226":["8","Burkina Faso"],"227":["8","Niger"],
  "228":["8","Togo"],"229":["8","Benin"],"230":["8","Mauritius"],
  "231":["8","Liberia"],"232":["8","Sierra Leone"],"233":["9","Ghana"],
  "234":["10","Nigeria"],"237":["9","Cameroon"],"249":["9","Sudan"],
  "250":["9","Rwanda"],"251":["9","Ethiopia"],"252":["9","Somalia"],
  "254":["9","Kenya"],"255":["9","Tanzania"],"256":["9","Uganda"],
  "260":["9","Zambia"],"261":["9","Madagascar"],"263":["9","Zimbabwe"],
  "264":["9","Namibia"],"265":["9","Malawi"],"267":["8","Botswana"],
  "291":["7","Eritrea"],"297":["7","Aruba"],"351":["9","Portugal"],
  "352":["9","Luxembourg"],"353":["9","Ireland"],"354":["7","Iceland"],
  "355":["9","Albania"],"356":["8","Malta"],"357":["8","Cyprus"],
  "358":["9","Finland"],"359":["9","Bulgaria"],"370":["8","Lithuania"],
  "371":["8","Latvia"],"372":["8","Estonia"],"374":["8","Armenia"],
  "375":["9","Belarus"],"380":["9","Ukraine"],"381":["9","Serbia"],
  "385":["9","Croatia"],"386":["8","Slovenia"],"387":["8","Bosnia"],
  "420":["9","Czech Republic"],"421":["9","Slovakia"],"501":["7","Belize"],
  "502":["8","Guatemala"],"503":["8","El Salvador"],"504":["8","Honduras"],
  "505":["8","Nicaragua"],"506":["8","Costa Rica"],"507":["8","Panama"],
  "509":["8","Haiti"],"591":["8","Bolivia"],"592":["7","Guyana"],
  "593":["9","Ecuador"],"595":["9","Paraguay"],"598":["8","Uruguay"],
  "670":["8","Timor-Leste"],"673":["7","Brunei"],"675":["8","Papua New Guinea"],
  "679":["7","Fiji"],"850":["9","North Korea"],"852":["8","Hong Kong"],
  "853":["8","Macau"],"855":["9","Cambodia"],"856":["10","Laos"],
  "880":["10","Bangladesh"],"886":["9","Taiwan"],"960":["7","Maldives"],
  "961":["8","Lebanon"],"962":["9","Jordan"],"963":["9","Syria"],
  "964":["10","Iraq"],"965":["8","Kuwait"],"966":["9","Saudi Arabia"],
  "967":["9","Yemen"],"968":["8","Oman"],"971":["9","UAE"],
  "972":["9","Israel"],"973":["8","Bahrain"],"974":["8","Qatar"],
  "975":["8","Bhutan"],"977":["10","Nepal"],"992":["9","Tajikistan"],
  "993":["8","Turkmenistan"],"994":["9","Azerbaijan"],"995":["9","Georgia"],
  "996":["9","Kyrgyzstan"],"998":["9","Uzbekistan"],
};

// Real-world passport-number length per country, keyed by the same dial
// codes as PHONE_RULES — [minLen, maxLen]. Most countries land in the 8–9
// alphanumeric-character range (ICAO standard); a handful (like India's
// 1-letter+7-digit format) are a single fixed length. Country name for the
// error message is reused straight from PHONE_RULES so it isn't duplicated.
const PASSPORT_LEN = {
  "1":[8,9],"7":[9,9],"20":[9,9],"27":[9,9],"30":[8,9],"31":[9,9],"32":[8,9],
  "33":[9,9],"34":[9,9],"36":[8,9],"39":[9,9],"40":[8,9],"41":[8,9],"43":[8,9],
  "44":[9,9],"45":[9,9],"46":[8,9],"47":[8,9],"48":[9,9],"49":[9,9],"51":[9,9],
  "52":[9,10],"54":[8,9],"55":[8,9],"56":[9,9],"57":[9,9],"58":[9,9],"60":[8,9],
  "61":[8,9],"62":[8,9],"63":[9,9],"64":[8,9],"65":[8,9],"66":[8,9],"81":[9,9],
  "82":[9,9],"84":[8,9],"86":[9,9],"90":[9,9],"91":[8,8],"92":[9,9],"93":[8,9],
  "94":[8,9],"95":[8,9],"98":[8,9],"212":[8,9],"213":[9,9],"216":[8,9],
  "218":[8,9],"220":[8,9],"221":[8,9],"222":[8,9],"223":[8,9],"224":[8,9],
  "225":[8,9],"226":[8,9],"227":[8,9],"228":[8,9],"229":[8,9],"230":[8,9],
  "231":[8,9],"232":[8,9],"233":[8,9],"234":[9,9],"237":[8,9],"249":[8,9],
  "250":[8,9],"251":[8,9],"252":[8,9],"254":[8,9],"255":[8,9],"256":[8,9],
  "260":[8,9],"261":[8,9],"263":[8,9],"264":[8,9],"265":[8,9],"267":[8,9],
  "291":[8,9],"297":[8,9],"351":[8,9],"352":[8,9],"353":[8,9],"354":[8,9],
  "355":[8,9],"356":[8,9],"357":[8,9],"358":[8,9],"359":[8,9],"370":[8,9],
  "371":[8,9],"372":[8,9],"374":[8,9],"375":[8,9],"380":[8,9],"381":[8,9],
  "385":[8,9],"386":[8,9],"387":[8,9],"420":[8,9],"421":[8,9],"501":[8,9],
  "502":[8,9],"503":[8,9],"504":[8,9],"505":[8,9],"506":[8,9],"507":[8,9],
  "509":[8,9],"591":[8,9],"592":[8,9],"593":[8,9],"595":[8,9],"598":[8,9],
  "670":[8,9],"673":[8,9],"675":[8,9],"679":[8,9],"850":[8,9],"852":[8,9],
  "853":[8,9],"855":[8,9],"856":[8,9],"880":[9,9],"886":[8,9],"960":[8,9],
  "961":[8,9],"962":[8,9],"963":[8,9],"964":[8,9],"965":[8,9],"966":[8,9],
  "967":[8,9],"968":[8,9],"971":[8,9],"972":[8,9],"973":[8,9],"974":[8,9],
  "975":[8,9],"977":[8,9],"992":[8,9],"993":[8,9],"994":[8,9],"995":[8,9],
  "996":[8,9],"998":[8,9],
};

// Reads the dial code already typed into the Contact field and returns
// [min, max, countryName] for that country's passport length, without ever
// surfacing "phone code" to the traveler — it's just how the country is
// inferred.
const detectPassportRule = (contactVal) => {
  const raw = (contactVal || "").trim();
  if (!raw.startsWith("+")) return null;
  const digits = raw.slice(1).replace(/[\s\-()]/g, "");
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    if (PASSPORT_LEN[code] && PHONE_RULES[code]) {
      const [min, max] = PASSPORT_LEN[code];
      return [min, max, PHONE_RULES[code][1]];
    }
  }
  return null;
};

// ── Field validators (return error string or "") ──────────────────────────────
function vName(v, isAr) {
  const s = v.trim();
  if (!s) return isAr ? "الاسم الكامل مطلوب" : "Full name is required";
  if (s.length < 3)  return isAr ? "الاسم على الأقل 3 أحرف" : "Name must be at least 3 characters";
  if (s.length > 50) return isAr ? "الاسم على الأكثر 50 حرفًا" : "Name must be at most 50 characters";
  if (!/^[؀-ۿa-zA-Z\s]+$/.test(s))
    return isAr ? "الاسم يجب أن يحتوي على حروف فقط" : "Name must contain letters only (no numbers or symbols)";
  if (/(.)\1{2,}/.test(s))
    return isAr ? "الاسم لا يمكن أن يحتوي على 3 أحرف متكررة متتالية" : "Name cannot have 3+ repeated consecutive letters";
  return "";
}

function vAge(v, isAr) {
  const s = v.trim();
  if (!s) return isAr ? "العمر مطلوب" : "Age is required";
  if (!/^\d+$/.test(s)) return isAr ? "العمر يجب أن يكون رقمًا" : "Age must be a number";
  if (s.length > 3)  return isAr ? "العمر لا يتجاوز 3 أرقام" : "Age must be at most 3 digits";
  const n = Number(s);
  if (n < 1 || n > 120) return isAr ? "العمر يجب أن يكون بين 1 و 120" : "Age must be between 1 and 120";
  return "";
}

function vPhone(v, isAr) {
  const s = v.trim();
  if (!s) return isAr ? "رقم التواصل مطلوب" : "Contact number is required";
  if (!s.startsWith("+")) return isAr ? "يجب أن يبدأ برمز الدولة مثل +91" : "Must start with country code e.g. +91";
  const digits = s.slice(1).replace(/[\s\-]/g, "");
  if (!/^\d+$/.test(digits)) return isAr ? "أرقام فقط بعد +" : "Only digits allowed after +";
  // Try longest match first: 3-digit code → 2-digit → 1-digit
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    if (PHONE_RULES[code]) {
      const [expected, country] = PHONE_RULES[code];
      const local = digits.slice(len);
      const exp = Number(expected);
      if (local.length < exp)
        return isAr
          ? `${country} (+${code}): مطلوب ${exp} أرقام، أدخلت ${local.length}`
          : `${country} (+${code}): needs ${exp} digits after code, entered ${local.length}`;
      if (local.length > exp)
        return isAr
          ? `${country} (+${code}): مطلوب ${exp} أرقام فقط، أدخلت ${local.length}`
          : `${country} (+${code}): needs ${exp} digits after code, too many entered (${local.length})`;
      return "";
    }
  }
  return isAr ? "رمز دولة غير معروف" : "Unrecognized country code";
}

function vEmail(v, isAr) {
  const s = v.trim();
  if (!s) return isAr ? "البريد الإلكتروني مطلوب" : "Email is required";
  if (/[؀-ۿ]/.test(s))
    return isAr ? "البريد الإلكتروني يجب أن يكون بالإنجليزية فقط" : "Email must be in English only";
  if (s.length > 50) return isAr ? "البريد الإلكتروني على الأكثر 50 حرفًا" : "Email must be at most 50 characters";
  if (!/^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(s))
    return isAr ? "صيغة البريد الإلكتروني غير صحيحة" : "Invalid email format";
  return "";
}

function vPassport(v, isAr, contactVal) {
  const s = v.trim();
  if (!s) return isAr ? "رقم جواز السفر مطلوب" : "Passport ID is required";
  if (/[؀-ۿ]/.test(s))
    return isAr ? "رقم جواز السفر يجب أن يكون بالإنجليزية والأرقام فقط" : "Passport ID must be in English only (no Arabic)";
  if (!/^[A-Za-z0-9\s\-\.]+$/.test(s))
    return isAr ? "يُسمح فقط بحروف إنجليزية وأرقام وشرطات" : "Only English letters, numbers and hyphens allowed";
  if (s.length < 4)
    return isAr ? "رقم جواز السفر على الأقل 4 أحرف" : "Passport ID must be at least 4 characters";
  const rule = detectPassportRule(contactVal);
  if (rule) {
    const [min, max, countryName] = rule;
    if (s.length < min || s.length > max) {
      const lenText = min === max ? `${min}` : `${min}-${max}`;
      return isAr
        ? (min === max ? `يجب أن يكون رقم جواز السفر ${min} أحرف بالضبط` : `يجب أن يكون رقم جواز السفر بين ${min} و ${max} حرفًا`)
        : `${countryName} passport numbers are ${lenText} characters — you entered ${s.length}`;
    }
  }
  return "";
}

// ── Translate Arabic text → English via MyMemory (free API) ──────────────────
async function arToEn(text) {
  if (!text?.trim() || !/[؀-ۿ]/.test(text)) return text;
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.trim())}&langpair=ar|en`;
    const res  = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return text;
    const data = await res.json();
    const tr   = data?.responseData?.translatedText?.trim();
    return (tr && !/[؀-ۿ]/.test(tr)) ? tr : text;
  } catch { return text; }
}

// ═════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT — all useState at TOP LEVEL (no conditional hooks)
// ═════════════════════════════════════════════════════════════════════════════
export default function BookingValidation({ open, onClose, cruiseData = {}, initialPhase = 1, travelerDataInitial = null, initialFailed = false, initialShowConfirmation = false }) {
  const { i18n } = useTranslation();
  const isAr = i18n.language?.startsWith("ar");
  const navigate = useNavigate();

  // ── All state declarations ─────────────────────────────────────────────────
  const [phase, setPhase]             = useState(initialPhase);
  // Restore selected cabin from cruiseData when coming back from Stripe topup
  const [selectedCabin, setSelectedCabin] = useState(cruiseData.selectedCabin || "Deluxe");

  // Traveler fields — hydrated from travelerDataInitial when returning from Stripe topup
  const [travelerName, setTravelerName]           = useState(travelerDataInitial?.name     || "");
  const [travelerAge, setTravelerAge]             = useState(travelerDataInitial?.age      || "");
  const [travelerPassport, setTravelerPassport]   = useState(travelerDataInitial?.passport || "");
  const [travelerContact, setTravelerContact]     = useState(travelerDataInitial?.contact  || "");
  const [travelerEmail, setTravelerEmail]         = useState(travelerDataInitial?.email    || "");
  const [passengers]                              = useState(travelerDataInitial?.passengers || 1);
  // Traveler validation errors
  const [travelerErrors, setTravelerErrors]   = useState({});
  const [travelerSubmitted, setTravelerSubmitted] = useState(false);
  const [touched, setTouched] = useState(new Set()); // tracks which fields user has typed in
  const [authFailed, setAuthFailed] = useState(false);

  const handleCloseAndLogout = () => {
    fetch(`${BASE}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
    if (onClose) onClose();
  };

  useEffect(() => {
    if (!open) return;
    const handleUnload = () => {
      if (window.isRedirectingToStripe) return; // Do not log out if redirecting to Stripe
      if (phase === 8) return; // Keep session alive on the booking confirmation page so a refresh still shows full details
      fetch(`${BASE}/auth/logout`, { method: "POST", credentials: "include", keepalive: true }).catch(() => {});
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [open, phase]);

  // Auto-translation loading state (Arabic name/phone → English)
  const [translating, setTranslating] = useState(false);

  // Real booking reference from API (replaces the hardcoded fallback)
  const [realBookingRef, setRealBookingRef] = useState(cruiseData.realBookingRef || null);

  // Whether the detailed "Booking Confirmed Successfully" modal is open (Phase 8)
  const [showConfirmation, setShowConfirmation] = useState(initialShowConfirmation);

  // Shown in place of the booking flow once the 10-minute countdown expires
  const [showLoginCheck, setShowLoginCheck] = useState(false);

  // ── 4-minute global booking countdown (active from Phase 2 until success/close) ──
  const handleCountdownExpire = useCallback(async () => {
    // If the timer expires on the payment screens (Phase 5+), resume back at
    // Phase 4 (Booking - Step 3: Review) instead of dropping the user back
    // into the payment/wallet screen.
    const resumePhase = phase >= 5 ? 4 : phase;
    // Preserve the in-progress booking so it can resume after the user logs back in
    sessionStorage.setItem("active_booking", JSON.stringify({
      open: true,
      phase: resumePhase,
      selectedCabin,
      travelerInfo: {
        name: travelerName,
        age: travelerAge,
        passport: travelerPassport,
        contact: travelerContact,
        email: travelerEmail,
      },
      cruiseData,
      realBookingRef,
      showConfirmation,
      savedAt: Date.now(),
    }));
    // Clear the expired deadline so the resumed booking gets a fresh countdown
    // instead of immediately re-expiring on remount.
    sessionStorage.removeItem("booking_deadline");
    await fetch(`${BASE}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
    setShowLoginCheck(true);
  }, [phase, selectedCabin, travelerName, travelerAge, travelerPassport, travelerContact, travelerEmail, cruiseData, realBookingRef, showConfirmation]);

  const countdownMs = useBookingCountdown({
    // Phases 7+ are post-payment (Stripe processing / confirmation) — no countdown
    active: open && phase >= 2 && phase < 7,
    onExpire: handleCountdownExpire,
  });

  // ── Auto-fill traveler email/mobile from logged-in account (Phase 2 onward) ──
  useEffect(() => {
    if (!open || phase < 2) return;
    fetch(`${BASE}/auth/me`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return;
        const accountName = (isAr && data.full_name_ar) || data.full_name;
        if (!travelerName && accountName) setTravelerName(accountName);
        if (!travelerEmail && data.email) setTravelerEmail(data.email);
        if (!travelerContact && data.mobile_number) setTravelerContact(data.mobile_number);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phase >= 2]);

  // ── Session persistence for Hard Refresh ────────────────────────────────────
  const prevOpenRef = useRef(open);
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (!open) {
      // Only clear on a genuine open -> closed transition. On initial mount
      // (wasOpen === open === false) leave any persisted booking alone so
      // the App-level restoration effect can still read it after a refresh.
      if (wasOpen) sessionStorage.removeItem("active_booking");
      return;
    }
    // Persist booking state for all active phases (2+) so a hard refresh
    // restores the booking flow at the same step the user was on.
    if (phase >= 2) {
      sessionStorage.setItem("active_booking", JSON.stringify({
        open: true,
        phase,
        selectedCabin,
        travelerInfo: {
          name: travelerName,
          age: travelerAge,
          passport: travelerPassport,
          contact: travelerContact,
          email: travelerEmail
        },
        cruiseData,
        realBookingRef,
        // For Phase 8, always reopen the detailed "Booking Confirmed" popup
        // with full details on refresh.
        showConfirmation: phase === 8 ? true : showConfirmation,
        savedAt: Date.now(),
      }));
    } else {
      sessionStorage.removeItem("active_booking");
    }
  }, [open, phase, selectedCabin, travelerName, travelerAge, travelerPassport, travelerContact, travelerEmail, cruiseData, realBookingRef, showConfirmation]);

  // card/UPI/ticket state now lives in PaymentFlow component

  // Discount % and fixed USD amount from admin's Discount Management table
  const [discountPercent,    setDiscountPercent]    = useState(0);
  const [discountAmountUSD,  setDiscountAmountUSD]  = useState(0);

  // Cabin prices fetched from the cruise listing (by cruise_id)
  const [liveCabinPrices, setLiveCabinPrices] = useState({});

  // Ship name from discount API join
  const [liveShipName,    setLiveShipName]    = useState(cruiseData.shipName || "");
  // Ports from cruise_port column
  const [livePorts,       setLivePorts]       = useState([]);
  const [liveDeparturePort, setLiveDeparturePort] = useState("");
  const [liveReturnPort,    setLiveReturnPort]    = useState("");

  // Base price from cruise listing table
  const [cruiseBasePrice, setCruiseBasePrice] = useState(
    cruiseData.base_price != null ? Number(cruiseData.base_price) : null
  );

  // Derived booking data
  const bookingRef   = realBookingRef || cruiseData.bookingId || "BK-2026-000123";
  const cruiseName   = cruiseData.cruiseName   || "Nile Explorer Premium";
  const cruiseName_ar = cruiseData.cruiseName_ar || "";
  const cruiseImage  = cruiseData.image || null;
  const travelDates  = cruiseData.travelDates  || "July 18 - July 23";
  const destination  = cruiseData.destination  || "Nile River";
  const destination_ar = cruiseData.destination_ar || "";
  const nights       = cruiseData.nights       || 5;

  // Arabic display helpers
  const dispCruise = isAr ? (cruiseName_ar || cruiseName) : cruiseName;
  const dispDest   = isAr ? (destination_ar || destination) : destination;

  const MONTHS_AR = {
    january:"يناير",february:"فبراير",march:"مارس",april:"أبريل",
    may:"مايو",june:"يونيو",july:"يوليو",august:"أغسطس",
    september:"سبتمبر",october:"أكتوبر",november:"نوفمبر",december:"ديسمبر"
  };
  const arDate = (s) => {
    if (!s || !isAr) return s;
    return s.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/gi,
      m => MONTHS_AR[m.toLowerCase()] || m);
  };

  const PORT_AR = {
    "Luxor":"الأقصر","Aswan":"أسوان","Edfu":"إدفو","Kom Ombo":"كوم أمبو",
    "Cairo":"القاهرة","Alexandria":"الإسكندرية","Hurghada":"الغردقة",
    "Karnak":"الكرنك","Philae":"فيلة","Esna":"إسنا","Dendera":"دندرة",
  };
  const arPort = (p) => isAr ? (PORT_AR[p] || p) : p;

  // Cabin Arabic label (computed at component level for reuse across phases)
  const cabinLabel = isAr
    ? (selectedCabin === "Standard" ? AR.standard : selectedCabin === "Deluxe" ? AR.deluxe : AR.suite)
    : selectedCabin;

  const CABIN_PRICES_FALLBACK = { Standard:1200, Deluxe:1400, Suite:1800 };
  const cabinPrice = liveCabinPrices[selectedCabin]
    ?? CABIN_PRICES_FALLBACK[selectedCabin]
    ?? 1400;
  // Discount applied to (Base Price + Cabin Price) combined, per passenger
  const combinedPrice       = (cabinPrice + (cruiseBasePrice != null ? cruiseBasePrice : 0)) * passengers;
  const discountByPercent   = discountPercent > 0 ? Math.round(combinedPrice * discountPercent / 100) : 0;
  const discountAmount      = discountByPercent + (discountAmountUSD || 0); // percent + fixed USD
  const discountedPrice     = cabinPrice - discountAmount; // used for cabin_price in booking payload
  // Total = (Base Price + Cabin Price − Total Discount) + 8% tax
  // Same tax logic as the non-AI booking flow (CruiseBooking.jsx) so both flows charge consistently.
  const TAX_RATE      = 0.08;
  const taxableAmount = Math.max(0, combinedPrice - discountAmount);
  const tax           = Math.round(taxableAmount * TAX_RATE);
  // originalTotal (set by App.jsx after a Stripe/wallet-topup return, from the
  // exact total that was already shown before the redirect) always wins over
  // recomputing from scratch here — this recalculation uses this component's
  // own cabin/discount lookups, which don't necessarily match the total a
  // booking originally showed if it was created through a different flow
  // (e.g. CruiseBooking.jsx's own pricing, or admin discount config changing
  // between when the booking was made and when this screen re-renders).
  const total         = cruiseData.originalTotal ?? (taxableAmount + tax);

  const PAYMENT_METHODS = [
    { id:"fawry",    Icon:CreditCard, label: "Fawry" },
    { id:"razorpay", Icon:CreditCard, label: "Razorpay" },
    { id:"wallet",   Icon:Wallet,     label: isAr ? AR.wallet : "Wallet" },
    { id:"stripe",   Icon:CreditCard, label: isAr ? AR.stripe : "Stripe" },
  ];

  // ── Fetch cabin prices from cruise listing ───────────────────────────────────
  useEffect(() => {
    if (!open || !cruiseData.cruise_id) { setLiveCabinPrices({}); return; }
    fetch(`${BASE}/cabins/by-cruise/${cruiseData.cruise_id}`)
      .then(r => r.ok ? r.json() : [])
      .then(list => {
        const map = {};
        list.forEach(c => { if (c.cabin_type && c.price) map[c.cabin_type] = Number(c.price); });
        setLiveCabinPrices(map);
      })
      .catch(() => setLiveCabinPrices({}));
  }, [open, cruiseData.cruise_id]);


  // ── Fetch discount % AND cruise base_price from Discount Management ───────────
  // Single call to /discount/get_all — extracts both discount % and base_price.
  useEffect(() => {
    if (!open) { setDiscountPercent(0); setDiscountAmountUSD(0); return; }
    fetch(`${BASE}/discount/get_all`)
      .then(r => r.ok ? r.json() : [])
      .then(list => {
        const cid  = Number(cruiseData.cruise_id) || 0;
        const name = (cruiseData.cruiseName || "").toLowerCase().trim();

        // Find the active discount entry for this cruise
        const entry = list.find(d => {
          if (cid) return Number(d.cruise_id) === cid;
          return (d.cruise_name || "").toLowerCase().trim() === name;
        });

        // Set discount % and fixed USD amount (only when status is active)
        const activeDiscount = entry && entry.status === "active";
        setDiscountPercent(activeDiscount && Number(entry.discount) > 0 ? Number(entry.discount) : 0);
        setDiscountAmountUSD(activeDiscount && Number(entry.discount_amount) > 0 ? Number(entry.discount_amount) : 0);

        // Set base_price from same entry
        if (entry?.base_price != null) {
          setCruiseBasePrice(Number(entry.base_price));
        } else if (cruiseData.base_price != null) {
          setCruiseBasePrice(Number(cruiseData.base_price));
        }

        // Ship name
        if (entry?.ship_name) setLiveShipName(entry.ship_name);

        // Ports — parse cruise_port JSON array
        if (entry?.cruise_port) {
          try {
            const raw = entry.cruise_port;
            let parsed = typeof raw === "string" && raw.trim().startsWith("[")
              ? JSON.parse(raw)
              : [raw];
            // Flatten comma-separated values inside each element
            const ports = parsed.flatMap(p => p.split(",").map(s => s.trim()).filter(Boolean));
            if (ports.length > 0) {
              setLivePorts(ports);
              setLiveDeparturePort(ports[0]);
              setLiveReturnPort(ports[ports.length - 1]);
            }
          } catch (_) {}
        }
      })
      .catch(() => setDiscountPercent(0));
  }, [open, cruiseData.cruise_id, cruiseData.cruiseName]);

  // ── Always restore scroll on unmount (guards against parent closing without open→false) ─
  useEffect(() => {
    return () => { document.body.style.overflow = ""; };
  }, []);

  // ── Auto-advance phase 1 → 2 with JWT Auth Check ────────────────────────
  useEffect(() => {
    if (!open) {
      document.body.style.overflow = "";
      setTimeout(() => { 
        setPhase(1); 
        setTouched(new Set()); 
        setTravelerErrors({}); 
        setTravelerSubmitted(false); 
        setAuthFailed(false);
      }, 300);
      return;
    }
    document.body.style.overflow = "hidden";
    if (phase !== 1) return;

    let isMounted = true;
    
    // Simulate validation time and strictly check JWT auth
    Promise.all([
      fetch(`${BASE}/auth/session-check`, { credentials: "include" }).then(r => {
         if (!r.ok) throw new Error("Not authenticated");
      }),
      new Promise(res => setTimeout(res, 3000))
    ]).then(() => {
      if (isMounted) setPhase(2);
    }).catch(() => {
      if (isMounted) setAuthFailed(true);
    });

    return () => { isMounted = false; };
  }, [open, phase]);

  // ── Traveler validation ────────────────────────────────────────────────────
  const validateTraveler = () => {
    const errs = {};
    const ne = vName(travelerName,      isAr); if (ne) errs.name     = ne;
    const ae = vAge(travelerAge,        isAr); if (ae) errs.age      = ae;
    const pe = vPhone(travelerContact,  isAr); if (pe) errs.contact  = pe;
    const ee = vEmail(travelerEmail,    isAr); if (ee) errs.email    = ee;
    const xe = vPassport(travelerPassport, isAr, travelerContact); if (xe) errs.passport = xe;
    return errs;
  };

  // Auto-translate Arabic name to English before proceeding (for DB storage)
  const handleTravelerContinue = async () => {
    setTravelerSubmitted(true);
    const errs = validateTraveler();
    setTravelerErrors(errs);
    if (Object.keys(errs).length > 0) return;

    if (/[؀-ۿ]/.test(travelerName.trim())) {
      setTranslating(true);
      const enName = await arToEn(travelerName);
      setTravelerName(enName);
      setTranslating(false);
    }

    setPhase(4);
  };


  // 10-minute countdown expired — show the "please login" popup over the
  // current page instead of redirecting anywhere.
  if (showLoginCheck) {
    return (
      <LoginCheck
        open={true}
        onClose={() => { setShowLoginCheck(false); onClose?.(); }}
        onLogin={() => { setShowLoginCheck(false); onClose?.(); navigate("/login"); }}
        onSignup={() => { setShowLoginCheck(false); onClose?.(); navigate("/signup"); }}
      />
    );
  }

  if (!open) return null;

  // ──────────────────────────────────────────────────────────────────────────
  // PHASE 1 – Validating
  // ──────────────────────────────────────────────────────────────────────────
  if (phase === 1) return (
    <Wrap bg={validationBg}>
      <div className="flex flex-col gap-4 my-10" dir={isAr ? "rtl" : "ltr"}>
        <h2 className="text-[18px] font-semibold">{isAr ? AR.validating : "Validating your booking"}</h2>
        
        {authFailed ? (
          <div className="bg-red-500/20 border border-red-500 rounded-xl p-5 text-center mt-2">
            <AlertCircle className="mx-auto mb-3 text-red-400" size={36} />
            <p className="text-white font-medium mb-5 text-[14px]">
               {isAr ? "يجب تسجيل الدخول بحسابك (JWT) لمتابعة الحجز." : "JWT Authentication Failed. You must be logged in to continue booking."}
            </p>
            <button onClick={handleCloseAndLogout} className="px-8 py-2.5 bg-red-600 hover:bg-red-700 rounded-lg text-white font-semibold transition cursor-pointer">
              {isAr ? "إغلاق" : "Close"}
            </button>
          </div>
        ) : (
          <>
            <p className="text-[14px] font-medium text-white/90">{isAr ? AR.checking : "Checking:"}</p>
            <div className="space-y-3">
              <div className="flex items-center gap-2"><TickSm/><span className="text-[12px]">{isAr ? AR.cruiseAvail : "Cruise Availability"}</span></div>
              <div className="flex items-center gap-2"><TickSm/><span className="text-[12px]">{isAr ? AR.dateValidity : "Travel Date Validity"}</span></div>
              <div className="flex items-center gap-2 mt-1">
                <div className="shrink-0"><Spinner size={16} color="white"/></div>
                <span className="text-[12px] font-medium">{isAr ? AR.pleaseWait : "Please Wait"}</span>
              </div>
            </div>
          </>
        )}
      </div>
    </Wrap>
  );

  // ──────────────────────────────────────────────────────────────────────────
  // PHASE 2 – Select Cabin
  // ──────────────────────────────────────────────────────────────────────────
  const CABINS = [
    { type:"Standard", typeAr: AR.standard, price:1200, items:["Basic room","Standard meals","Access to common areas"], itemsAr:[AR.basicRoom, AR.stdMeals, AR.commonAreas] },
    { type:"Deluxe",   typeAr: AR.deluxe,   price:1400, items:["Sea view room","Premium room","Free WiFi"],              itemsAr:[AR.seaView, AR.premiumRoom, AR.freeWifi] },
    { type:"Suite",    typeAr: AR.suite,    price:1800, items:["Luxury Suite","Private balcony","VIP services"],         itemsAr:[AR.luxSuite, AR.privBalcony, AR.vipServices] },
  ];

  if (phase === 2) return (
    <Wrap bg={bookingBg} countdown={countdownMs}>
      <CloseBtn onClose={handleCloseAndLogout}/>
      <StepHeader title={isAr ? AR.step1Title : "Booking – Step 1: Select Cabin"} isAr={isAr}/>
      <CruiseSummary cruiseName={dispCruise} dates={arDate(travelDates)} isAr={isAr}/>
      <p className="text-white text-[14px] font-medium mb-3" dir={isAr?"rtl":"ltr"}>{isAr ? AR.availCabins : "Available Cabins:"}</p>
      <div className="flex flex-col gap-4" dir={isAr?"rtl":"ltr"}>
        {CABINS.map(({ type, typeAr, price, items, itemsAr }) => (
          <div key={type} className="flex items-start gap-3 cursor-pointer" onClick={() => setSelectedCabin(type)}>
            <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${selectedCabin===type ? "border-white":"border-white/50"}`}>
              {selectedCabin===type && <div className="w-2 h-2 rounded-full bg-white"/>}
            </div>
            <div>
              <p className="text-white text-[14px] font-medium">{isAr ? typeAr : type} – ${price.toLocaleString()}</p>
              <p className="text-white/80 text-[12px] mt-0.5">{isAr ? AR.inclusions : "Inclusions:"}</p>
              {(isAr ? itemsAr : items).map(i => <p key={i} className="text-white/70 text-[12px] ml-2">• {i}</p>)}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 flex justify-end">
        <button onClick={() => setPhase(3)}
          className="px-8 py-2.5 rounded-xl text-[13px] font-semibold text-white cursor-pointer"
          style={{ background:"linear-gradient(to right,#2563EB,#60A5FA)" }}>
          {isAr ? AR.continue : "Continue"}
        </button>
      </div>
    </Wrap>
  );

  // ──────────────────────────────────────────────────────────────────────────
  // PHASE 3 – Traveler Details
  // ──────────────────────────────────────────────────────────────────────────
  if (phase === 3) {
    const fields = [
      { key:"name",     label:<span className="flex items-center gap-1"><User size={11}/> {isAr ? AR.fullName : "Full Name:"}</span>,             placeholder: isAr ? "أدخل اسمك الكامل"       : "Enter your full name",     value:travelerName,     set:setTravelerName,     type:"text" },
      { key:"age",      label:<span className="flex items-center gap-1"><Calendar size={11}/> {isAr ? AR.age : "Age:"}</span>,                   placeholder: isAr ? "أدخل عمرك"              : "Enter your age",           value:travelerAge,      set:setTravelerAge,      type:"text" },
      { key:"passport", label:<span className="flex items-center gap-1"><IdCard size={11}/> {isAr ? AR.passportId : "Passport ID:"}</span>, placeholder: isAr ? "أدخل رقم جواز السفر" : "Enter passport ID",    value:travelerPassport, set:setTravelerPassport, type:"text" },
      { key:"contact",  label:<span className="flex items-center gap-1"><Phone size={11}/> {isAr ? AR.contactNum : "Contact Number:"}</span>,    placeholder: "+91 9876543210",                                              value:travelerContact,  set:setTravelerContact,  type:"tel" },
      { key:"email",    label:<span className="flex items-center gap-1"><Mail size={11}/> {isAr ? AR.emailId : "Email ID:"}</span>,              placeholder: "your@email.com",                                              value:travelerEmail,    set:setTravelerEmail,    type:"email" },
    ];
    const handleChange = (key, setter, val) => {
      setter(val);
      // Mark this field as touched (user has started typing in it)
      const nowTouched = new Set([...touched, key]);
      setTouched(nowTouched);

      const live = {
        name:     key === "name"     ? val : travelerName,
        age:      key === "age"      ? val : travelerAge,
        passport: key === "passport" ? val : travelerPassport,
        contact:  key === "contact"  ? val : travelerContact,
        email:    key === "email"    ? val : travelerEmail,
      };
      // Run all validators
      const allErrs = {};
      const ne = vName(live.name,         isAr); if (ne) allErrs.name     = ne;
      const ae = vAge(live.age,           isAr); if (ae) allErrs.age      = ae;
      const pe = vPhone(live.contact,     isAr); if (pe) allErrs.contact  = pe;
      const ee = vEmail(live.email,       isAr); if (ee) allErrs.email    = ee;
      const xe = vPassport(live.passport, isAr, live.contact); if (xe) allErrs.passport = xe;

      // Show error only for fields the user has already interacted with,
      // OR all fields if they already tried to submit
      const visible = {};
      for (const [k, v] of Object.entries(allErrs)) {
        if (travelerSubmitted || nowTouched.has(k)) visible[k] = v;
      }
      setTravelerErrors(visible);
    };

    return (
      <Wrap bg={bookingBg} countdown={countdownMs}>
        <CloseBtn onClose={handleCloseAndLogout}/>
        <StepHeader title={isAr ? AR.step2Title : "Booking – Step 2: Traveler Details"} isAr={isAr}/>
        <CruiseSummary cruiseName={dispCruise} dates={arDate(travelDates)} isAr={isAr}/>
        <p className="text-white text-[14px] font-medium mb-3" dir={isAr?"rtl":"ltr"}>{isAr ? AR.travelerInfo : "Traveler Information"}</p>
        <div className="flex flex-col gap-3">
          {fields.map(({ key, label, placeholder, value, set, type }) => (
            <div key={key} className="flex flex-col gap-1">
              <label className="text-white/90 text-[12px] font-medium">{label}</label>
              <input
                type={type}
                placeholder={placeholder}
                value={value}
                onChange={e => handleChange(key, set, e.target.value)}
                className={`w-full h-[38px] rounded-xl px-4 outline-none text-[13px] transition
                  ${travelerErrors[key]
                    ? "bg-red-100 text-red-700 ring-2 ring-red-400 placeholder:text-red-300"
                    : "bg-white/90 text-[#333] focus:ring-2 focus:ring-white placeholder:text-[#A3A3A3]"
                  }`}
              />
              {/* Solid light-red chip with dark red text — a plain red-300 message
                  was almost unreadable against this light blue panel. Matches the
                  errored input's own bg-red-100/text-red-700 treatment. */}
              {travelerErrors[key] && (
                <p className="flex items-center gap-1.5 bg-red-100 border-l-4 border-red-500 rounded-md px-2 py-1 text-[11px] font-semibold text-red-700">
                  <span className="shrink-0">⚠</span>
                  <span>{travelerErrors[key]}</span>
                </p>
              )}
            </div>
          ))}
        </div>
        <div className="mt-6 flex justify-between gap-3">
          <button onClick={() => setPhase(2)} className="px-6 py-2.5 rounded-xl text-[13px] font-semibold text-white border border-white/50 cursor-pointer" style={{ background:"rgba(255,255,255,0.15)" }}>{isAr ? AR.back : "Back"}</button>
          <button
            onClick={handleTravelerContinue}
            disabled={translating}
            className={`px-8 py-2.5 rounded-xl text-[13px] font-semibold text-white flex items-center gap-2 ${translating ? "opacity-70 cursor-not-allowed" : "cursor-pointer"}`}
            style={{ background:"linear-gradient(to right,#2563EB,#60A5FA)" }}>
            {translating
              ? <><Spinner size={14} color="white"/> {isAr ? "جارٍ الترجمة..." : "Translating..."}</>
              : (isAr ? AR.continue : "Continue")}
          </button>
        </div>
      </Wrap>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // PHASE 4 – Review
  // ──────────────────────────────────────────────────────────────────────────
  if (phase === 4) return (
    <Wrap bg={bookingBg} countdown={countdownMs}>
      <CloseBtn onClose={handleCloseAndLogout}/>
      <StepHeader title={isAr ? AR.step3Title : "Booking - Step 3: Review Your Booking"} isAr={isAr}/>
      <div className="space-y-3 text-[12px]" dir={isAr ? "rtl" : "ltr"}>
        <section>
          <p className="text-[14px] font-semibold mb-1">{isAr ? AR.cruiseDetails : "Cruise Details"}</p>
          <p>{isAr ? AR.cruiseName : "Cruise Name:"} <strong>{dispCruise}</strong></p>
          <p>{isAr ? AR.destination : "Destination:"} <strong>{dispDest}</strong></p>
          <p>{isAr ? AR.duration : "Duration:"} <strong>{nights} {isAr ? AR.nights : "Nights"}</strong></p>
        </section>
        <div className="border-t border-white/20"/>
        <section>
          <p className="text-[14px] font-semibold mb-1">{isAr ? AR.travelDates : "Travel Dates"}</p>
          <p>{isAr ? AR.departure : "Departure:"} <strong>{arDate(travelDates.split(" - ")[0])}</strong></p>
          <p>{isAr ? AR.return : "Return:"} <strong>{arDate(travelDates.split(" - ")[1] || "—")}</strong></p>
        </section>
        <div className="border-t border-white/20"/>
        <section>
          <p className="text-[14px] font-semibold mb-1">{isAr ? AR.cabinDetails : "Cabin Details"}</p>
          <p>{isAr ? AR.cabinType : "Cabin type:"} <strong>{cabinLabel} {isAr ? AR.cabin : "Cabin"}</strong></p>
          <p>{isAr ? AR.pricePerPerson : "Price per person:"} <strong>${(discountAmount > 0 ? discountedPrice : cabinPrice).toLocaleString()}</strong></p>
        </section>
        <div className="border-t border-white/20"/>
        <section>
          <p className="text-[14px] font-semibold mb-1">{isAr ? AR.guestDetails : "Guest Details"}</p>
          <p>{isAr ? AR.name : "Name:"} <strong>{travelerName || "—"}</strong></p>
          <p>{isAr ? AR.age : "Age:"} <strong>{travelerAge || "—"}</strong></p>
          <p>{isAr ? AR.passport : "Passport ID:"} <strong>{travelerPassport || "—"}</strong></p>
          <p>{isAr ? AR.contact : "Contact:"} <strong>{travelerContact || "—"}</strong></p>
          <p>{isAr ? AR.email : "Email:"} <strong>{travelerEmail || "—"}</strong></p>
        </section>
        <div className="border-t border-white/20"/>
        <section>
          <p className="text-[14px] font-semibold mb-2">{isAr ? AR.priceBreakdown : "Price Breakdown"}</p>

          {/* Base Price — from cruise listing table */}
          {cruiseBasePrice != null && (
            <div className="flex justify-between">
              <span>{isAr ? AR.basePrice : "Base Price:"}</span>
              <span>${Number(cruiseBasePrice).toLocaleString()}</span>
            </div>
          )}
          {/* Cabin Price */}
          <div className="flex justify-between">
            <span>{isAr ? AR.cabinPrice : "Cabin Price:"}</span>
            <span>${cabinPrice.toLocaleString()}</span>
          </div>
          {/* Discount — percentage or fixed USD amount */}
          {discountAmount > 0 && (
            <div className="flex justify-between">
              <span>{isAr ? AR.discount : "Discount Amount:"}</span>
              <span>${discountAmount.toLocaleString()}</span>
            </div>
          )}
          {/* Tax (8%) — same rate as the non-AI booking flow */}
          <div className="flex justify-between">
            <span>{isAr ? AR.taxes : "Tax (8%):"}</span>
            <span>${tax.toLocaleString()}</span>
          </div>
          {/* Total = (Base + Cabin − Discount) + Tax */}
          <div className="border-t border-white/40 mt-1 pt-1 flex justify-between text-[14px] font-bold">
            <span>{isAr ? AR.total : "Total Price:"}</span>
            <span>${total.toLocaleString()}</span>
          </div>
        </section>
      </div>
      <div className="mt-6 flex justify-between gap-3">
        <button onClick={() => setPhase(3)} className="px-6 py-2.5 rounded-xl text-[13px] font-semibold text-white border border-white/50 cursor-pointer" style={{ background:"rgba(255,255,255,0.15)" }}>{isAr ? AR.back : "Back"}</button>
        <button onClick={() => setPhase(5)} className="px-8 py-2.5 rounded-xl text-[13px] font-semibold text-white cursor-pointer" style={{ background:"linear-gradient(to right,#2563EB,#60A5FA)" }}>{isAr ? AR.continue : "Continue"}</button>
      </div>
    </Wrap>
  );

  // ── phase 5+ → PaymentFlow handles all payment screens ──────────────────
  if (phase >= 5) return (
    <PaymentFlow
      total={total}
      bookingRef={bookingRef}
      realBookingRef={realBookingRef}
      setRealBookingRef={setRealBookingRef}
      bookingPayload={{
        cruise_id:      cruiseData.cruise_id   || null,
        cruise_name:    cruiseName,
        cabin_type:     selectedCabin,
        cabin_price:    cabinPrice,
        // Backend stores total_amount = cabin_price + taxes - discount. This `taxes`
        // field carries the base price PLUS the 8% tax so the stored total matches
        // the tax-inclusive amount actually charged (Stripe/wallet use `total`).
        taxes:          (cruiseBasePrice || 0) + tax,
        discount:       discountAmount,
        departure_date: travelDates?.split(" - ")[0] || null,
        return_date:    travelDates?.split(" - ")[1] || null,
        session_key:    cruiseData.sessionKey  || null,
      }}
      travelerData={{
        name:     travelerName,
        age:      travelerAge,
        passport: travelerPassport,
        contact:  travelerContact,
        email:    travelerEmail,
      }}
      cruiseName={dispCruise}
      image={cruiseImage}
      destination={destination}
      nights={nights}
      travelDates={travelDates}
      selectedCabin={selectedCabin}
      livePorts={livePorts}
      liveShipName={liveShipName}
      liveDeparturePort={liveDeparturePort}
      liveReturnPort={liveReturnPort}
      initialPhase={phase}
      initialFailed={initialFailed}
      showConfirmation={showConfirmation}
      setShowConfirmation={setShowConfirmation}
      onClose={handleCloseAndLogout}
      onBack={() => setPhase(4)}
      countdown={countdownMs}
      onPaymentSuccess={() => setPhase(8)}
    />
  );

  return null;
}
