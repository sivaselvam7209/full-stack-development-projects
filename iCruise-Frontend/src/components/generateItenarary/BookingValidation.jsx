import { useState, useEffect, useRef, useCallback, Fragment } from "react";
import { useTranslation } from "react-i18next";
import { X, User, Calendar, IdCard, Phone, Mail, Home, FileText,
         CreditCard, Smartphone, Wallet, Download, Printer, Share2,
         RotateCcw, MapPin, Ship, AlertCircle, CheckCircle } from "lucide-react";

import bvCruise     from "../../assets/bv_cruise.png";
import bvInterior   from "../../assets/bv_interior.png";
import bvDeluxe     from "../../assets/bv_deluxe.png";
import bvRoyal      from "../../assets/bv_royal.png";
import PaymentFlow, { StepIndicator } from "./PaymentFlow";
import { formatDuration } from "./ETicket";
import CountdownBadge from "./CountdownBadge";
import CabinSeatPicker from "../seatmap/CabinSeatPicker";
import { useBookingCountdown } from "../../hooks/useBookingCountdown";
import { useMultiInventoryHold } from "../../hooks/useMultiInventoryHold";
import { releaseAllHolds } from "../../utils/cabinInventory";
import { seshatPopupStyle } from "./seshatTheme";
import PriceBreakdown from "@/components/PriceBreakdown";
import { activeDiscount, computeBookingPrice } from "@/utils/bookingPrice";
import { childFareAdultProblem, childFaresOf, childFareText, hasChildFares } from "@/utils/childFares";
import { emailMessage, emailProblem, sanitizeEmail } from "@/utils/emailDomains";
import { useArList } from "@/utils/liveTranslate";
import { viewLocationAr } from "@/utils/viewLocations";

const NO_DISCOUNT = { discountType: null, discountValue: 0 };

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
  fullName:        "الاسم (كما في جواز السفر):",
  age:             "العمر:",
  passportId:      "رقم جواز السفر / الهوية:",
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
  passport:        "جواز السفر:",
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
  upi:             "يو بي آي",
  wallet:          "محفظة إلكترونية",
  stripe:          "سترايب / باي بال",
  proceedToPay:    "تقدم للدفع",
  upiPayment:      "الدفع عبر يو بي آي",
  enterUpi:        "أدخل معرّف يو بي آي: [مثال@upi]",
  payViaUpi:       "الدفع عبر يو بي آي",
  walletPayment:   "الدفع عبر المحفظة",
  walletBalance:   "رصيد المحفظة",
  payViaWallet:    "الدفع عبر المحفظة",
  stripeTitle:     "سترايب / باي بال",
  redirectMsg:     "سيتم تحويلك لإتمام الدفع بشكل آمن.",
  amountToPay:     "المبلغ المطلوب دفعه",
  continueStripe:  "المتابعة إلى سترايب",
  enterPayDetails: "أدخل بيانات الدفع",
  cardNumber:      "رقم البطاقة:",
  cardHolder:      "اسم حامل البطاقة:",
  expiryDate:      "تاريخ الانتهاء:",
  cvv:             "رمز الأمان:",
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
  // Multi-traveler booking flow
  bookYourCruise:  "احجز رحلتك",
  chooseCabin:     "اختر كابينتك",
  chooseCabinSub:  "اختر نوع كابينة واحدة لرحلتك البحرية",
  childFareNote:   (offer) => `أسعار الأطفال في هذه الرحلة: ${offer}. أدخل عمر كل مسافر — تظهر الأسعار المخفّضة في تفاصيل السعر.`,
  viewLocation:    "الإطلالة / الموقع",
  soldOut:         "نفدت الكبائن",
  cabinsLeft:      (n) => `${n} متاح`,
  cabinSoldOut:    (t) => `كابينة ${t} محجوزة بالكامل. يرجى اختيار كابينة أخرى.`,
  perPerson:       "/للشخص",
  travelerDetails: "بيانات المسافرين",
  addAllTravelers: "أضف بيانات جميع المسافرين",
  addTraveler:     "إضافة مسافر",
  numPassengers:   "عدد المسافرين",
  passengerSing:   "مسافر",
  passengerPlur:   "مسافرين",
  traveler:        "المسافر",
  remove:          "إزالة",
  gender:          "الجنس:",
  male:            "ذكر",
  female:          "أنثى",
  primaryBadge:    "أساسي",
  reviewBooking:   "مراجعة الحجز",
  reviewSub:       "تحقق من جميع التفاصيل قبل متابعة الدفع",
  portsOfCall:     "موانئ الرحلة",
  arrival:         "الوصول",
  days:            "أيام",
  cabinSelection:  "اختيار الكابينة",
  edit:            "تعديل",
  travelers:       "المسافرون",
  proceedPayment:  "متابعة الدفع",
  // Ship seat map (step 2, above the traveler details)
  seatPrompt:      (selected, count) => `اختر كابينة لكل مسافر من خريطة السفينة قبل المتابعة (تم اختيار ${selected} من ${count}).`,
  cabinNumbers:    "أرقام الكبائن:",
  // Booking timer ran out (the traveler stays signed in)
  expiredTitle:    "انتهى وقت الحجز",
  expiredMsg:      "انتهت مهلة جلسة الحجز وتم إلغاء حجز الكبائن التي اخترتها. يمكنك بدء الحجز من جديد.",
  startAgain:      "ابدأ من جديد",
  close:           "إغلاق",
};

// ── Cabin card metadata (image / badge / description) by cabin type ─────────
const CABIN_META = {
  suite: { title: "Royal Suite", image: bvRoyal, badge: "Suite", typeAr: AR.suite,
           desc:   "Luxurious suite with butler service and exclusive lounge access.",
           descAr: "جناح فاخر مع خدمة خادم شخصي ودخول حصري إلى الصالة." },
  deluxe: { title: "Deluxe Balcony", image: bvDeluxe, badge: "Deluxe", typeAr: AR.deluxe,
            desc:   "Private Balcony with panoramic ocean views and premium amenities.",
            descAr: "شرفة خاصة بإطلالات بانورامية ووسائل راحة مميزة." },
  standard: { title: "Interior Cabin", image: bvInterior, badge: "Standard", typeAr: AR.standard,
              desc:   "Cozy and comfortable cabin perfect for budget-conscious travellers.",
              descAr: "كابينة مريحة ومثالية للمسافرين ذوي الميزانية المحدودة." },
};
const getCabinMeta = (type) => {
  const t = (type || "").toLowerCase();
  if (t.includes("suite") || t.includes("royal"))    return CABIN_META.suite;
  if (t.includes("deluxe") || t.includes("balcony")) return CABIN_META.deluxe;
  return CABIN_META.standard;
};

// Shown when the cruise has no cabins configured in the listing.
// Prices match CABIN_PRICES_FALLBACK (the price actually charged).
const FALLBACK_CABINS = [
  { type:"Standard", title:"Interior Cabin", typeAr: AR.standard, defaultPrice:1200, image: bvInterior,
    desc: CABIN_META.standard.desc, descAr: CABIN_META.standard.descAr, badgeLabel: "Standard",
    items:["Queen Bed","En-Suite Bathroom","In-Cabin TV","Climate Control"],
    itemsAr:[AR.basicRoom, AR.stdMeals, AR.commonAreas] },
  { type:"Deluxe",   title:"Deluxe Balcony", typeAr: AR.deluxe,   defaultPrice:1400, image: bvDeluxe,
    desc: CABIN_META.deluxe.desc, descAr: CABIN_META.deluxe.descAr, badgeLabel: "Deluxe",
    items:["King Bed","Private Balcony","Ocean View","Mini Bar","Priority Boarding"],
    itemsAr:[AR.seaView, AR.premiumRoom, AR.freeWifi] },
  { type:"Suite",    title:"Royal Suite",    typeAr: AR.suite,    defaultPrice:1800, image: bvRoyal,
    desc: CABIN_META.suite.desc, descAr: CABIN_META.suite.descAr, badgeLabel: "Suite",
    items:["King Bed","Living Area","Butler Service","Spa access","Fine Dining","VIP lounge"],
    itemsAr:[AR.luxSuite, AR.privBalcony, AR.vipServices] },
];

// ── Traveler helpers ──────────────────────────────────────────────────────────
const emptyTraveler = (isPrimary = 0) => ({
  full_name: "", age: "", gender: "Male", passport_id_no: "",
  contact_number: "", email_id: "", is_primary: isPrimary,
});

// Restores the travelers list saved by the session / Stripe-return snapshot.
// Older snapshots stored a single traveler as { name, age, passport, contact, email }.
const initialTravelers = (init) => {
  if (Array.isArray(init?.travelers) && init.travelers.length > 0) {
    return init.travelers.map((t, i) => ({ ...emptyTraveler(i === 0 ? 1 : 0), ...t }));
  }
  return [{
    ...emptyTraveler(1),
    full_name:      init?.name     || "",
    age:            init?.age      || "",
    passport_id_no: init?.passport || "",
    contact_number: init?.contact  || "",
    email_id:       init?.email    || "",
  }];
};

const TRAVELER_FIELDS = ["full_name", "age", "passport_id_no", "contact_number", "email_id"];
// Error keys the validators use, keyed by traveler field name
const ERR_KEY = { full_name: "name", age: "age", passport_id_no: "passport", contact_number: "contact", email_id: "email" };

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

// ── Booking step header with progress bar ──────────────────────────────────────
// Phases 2/3/4 map to steps 1/2/3; step 4 (Payment) is rendered by PaymentFlow.
// Extra top margin in Arabic only: the close button (top-4 right-4) and
// countdown badge (top-5 right-14) are absolutely positioned in that same
// top-right corner, and a longer Arabic title otherwise sits right against them.
function StepHeader({ phase, isAr }) {
  const { t } = useTranslation();
  const currentStep = phase === 1 ? 1 : phase - 1;
  return (
    <div className={`mb-5 ${isAr ? "mt-4" : ""}`} dir={isAr ? "rtl" : "ltr"}>
      <h2 className="text-white text-[26px] sm:text-[32px] font-bold leading-tight mb-6">
        {isAr ? AR.bookYourCruise : "Book Your Cruise"}
      </h2>
      <StepIndicator
        currentStep={currentStep}
        steps={[{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]}
        labels={{
          1: t("pf_step1_label", "Cabin Selection"),
          2: t("pf_step2_label", "Traveller Details"),
          3: t("pf_step3_label", "Review"),
          4: t("pf_step4_label", "Payment"),
        }}
      />
    </div>
  );
}

// ── Cruise summary card ────────────────────────────────────────────────────────
function CruiseSummary({ cruiseName, dates, nights, duration, destination, isAr }) {
  const durLabel = duration ? formatDuration(duration, isAr) : (nights ? `${nights} ${isAr ? AR.nights : "Nights"}` : "");
  return (
    <div className="bg-[#6f9ff2] rounded-xl p-4 flex gap-3 mb-6 items-center shadow-sm border border-white/10" dir={isAr ? "rtl" : "ltr"}>
      <img src={bvCruise} alt="Cruise" className="w-10 h-10 rounded-lg object-contain shrink-0" />
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
        <div className="flex justify-between items-start gap-2">
          <p className="text-white font-bold text-[14px] leading-tight">{cruiseName}</p>
          {destination && (
            <div className="bg-white/30 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap">
              {destination}
            </div>
          )}
        </div>
        <p className="text-white text-[11px] leading-tight">
          {isAr ? "التواريخ:" : "Travel Dates:"} {dates} {durLabel ? <><span className="mx-1">·</span> {durLabel}</> : null}
        </p>
      </div>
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

// ── Field error chip ───────────────────────────────────────────────────────────
// Solid light-red chip with dark red text — a plain red-300 message was almost
// unreadable against the light blue panel. Matches the errored input's own
// bg-red-100/text-red-700 treatment.
function ErrChip({ msg }) {
  if (!msg) return null;
  return (
    <p className="flex items-center gap-1.5 bg-red-100 border-l-4 border-red-500 rounded-md px-2 py-1 text-[11px] font-semibold text-red-700">
      <span className="shrink-0">⚠</span>
      <span>{msg}</span>
    </p>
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
// Every step uses the same SeShat popup background (see seshatTheme.js).
function Wrap({ children, wide = false, seatMap = false, countdown, scrollRef }) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const width = seatMap ? "w-[95%] max-w-3xl" : wide ? "w-[95%] max-w-2xl" : "w-[95%] max-w-xl";
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 font-sans">
      <div ref={scrollRef} className={`relative z-10 rounded-2xl px-6 py-5 ${width} max-h-[90vh] overflow-y-auto custom-scrollbar shadow-xl text-left text-white`}
        style={seshatPopupStyle}>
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
  if (!s) return isAr ? "الاسم كما في جواز السفر مطلوب" : "Name as per passport is required";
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
  // Same rules as signup (utils/emailDomains): "@", format, allowed email providers
  return emailMessage(emailProblem(s), isAr);
}

function vPassport(v, isAr, contactVal) {
  const s = v.trim();
  if (!s) return isAr ? "جواز السفر / الهوية مطلوب" : "Passport / ID is required";
  if (/[؀-ۿ]/.test(s))
    return isAr ? "رقم الجواز يجب أن يكون بالإنجليزية والأرقام فقط" : "Passport / ID must be in English only (no Arabic)";
  if (!/^[A-Za-z0-9\s\-\.]+$/.test(s))
    return isAr ? "يُسمح فقط بحروف إنجليزية وأرقام وشرطات" : "Only English letters, numbers and hyphens allowed";
  if (s.length < 4)
    return isAr ? "رقم الجواز على الأقل 4 أحرف" : "Passport / ID must be at least 4 characters";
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

  // ── All state declarations ─────────────────────────────────────────────────
  const [phase, setPhase]             = useState(initialPhase);
  // Restore selected cabin from cruiseData when coming back from Stripe topup
  const [pickedCabin, setSelectedCabin] = useState(cruiseData.selectedCabin || "Deluxe");

  // Travelers — one entry per guest; the first is the primary contact. Hydrated
  // from travelerDataInitial when returning from Stripe topup / hard refresh.
  const [travelers, setTravelers] = useState(() => initialTravelers(travelerDataInitial));

  // Live ship seat map (cruises with cabin inventory): one cabin per traveler,
  // picked in step 2 above the traveler details. Cruises without inventory
  // have no map and book as before.
  const inventory = useMultiInventoryHold({
    cruiseId: cruiseData.cruise_id,
    requiredCount: travelers.length,
    enabled: open && phase >= 2 && phase < 8,
  });
  // The cabins on the map decide the cabin type of the booking; without any,
  // it is the cabin card the traveler chose.
  const selectedCabin = inventory.holds[0]?.cabin_type || pickedCabin;
  const seatsMissing = inventory.hasInventory && !inventory.isComplete;
  // The traveler tried to continue before picking a cabin for every passenger
  const [seatPrompt, setSeatPrompt] = useState(false);
  // Step 1: the chosen cabin type sold out before Continue
  const [cabinError, setCabinError] = useState("");
  const stepScrollRef = useRef(null);

  // Back to step 2 with the seat map (at its top) in view
  const askForSeats = () => {
    setSeatPrompt(true);
    setPhase(3);
    setTimeout(() => stepScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" }), 80);
  };

  // Fewer travelers than cabins picked → give the surplus cabins back
  const releaseSurplusSeats = (count) => {
    inventory.holds.slice(count).forEach((h) => { inventory.release(h.hold_id).catch(() => {}); });
  };

  const MAX_TRAVELERS = 15;
  const MIN_TRAVELERS = 1;

  // Directly resizes the travelers array to match a chosen passenger count —
  // growing appends empty rows, shrinking truncates from the end. Every other
  // screen (Review, Payment, e-ticket, booking summary, confirmation email)
  // derives its passenger count from `travelers.length`/the saved booking's
  // passenger rows, so resizing here is the single source of truth that
  // propagates everywhere else automatically.
  const setPassengerCount = (count) => {
    const n = Math.min(MAX_TRAVELERS, Math.max(MIN_TRAVELERS, count));
    releaseSurplusSeats(n);
    setTravelers(prev => {
      if (n === prev.length) return prev;
      if (n > prev.length) return [...prev, ...Array.from({ length: n - prev.length }, () => emptyTraveler(0))];
      return prev.slice(0, n);
    });
    setTravelerErrors(prev => prev.slice(0, n));
    setTouched(prev => new Set([...prev].filter(id => Number(id.split("-")[0]) < n)));
  };

  const addTraveler = () => setPassengerCount(travelers.length + 1);

  const removeTraveler = (index) => {
    releaseSurplusSeats(travelers.length - 1);
    setTravelers(prev => prev
      .filter((_, i) => i !== index)
      .map((t, i) => ({ ...t, is_primary: i === 0 ? 1 : 0 })));
    // Keep per-traveler errors / touched flags aligned with the remaining rows
    setTravelerErrors(prev => prev.filter((_, i) => i !== index));
    setTouched(prev => {
      const next = new Set();
      prev.forEach(id => {
        const [i, key] = id.split("-");
        const n = Number(i);
        if (n < index) next.add(id);
        else if (n > index) next.add(`${n - 1}-${key}`);
      });
      return next;
    });
  };

  // Traveler validation errors — one object per traveler
  const [travelerErrors, setTravelerErrors]   = useState([]);
  const [travelerSubmitted, setTravelerSubmitted] = useState(false);
  const [touched, setTouched] = useState(new Set()); // tracks which fields user has typed in, e.g. "0-name"
  const [authFailed, setAuthFailed] = useState(false);

  // Closing the booking never signs the traveler out — only Logout or 3
  // minutes of inactivity do (hooks/useSessionGuard.js).
  const handleClose = () => {
    if (onClose) onClose();
  };

  // Auto-translation loading state (Arabic name/phone → English)
  const [translating, setTranslating] = useState(false);

  // Real booking reference from API (replaces the hardcoded fallback)
  const [realBookingRef, setRealBookingRef] = useState(cruiseData.realBookingRef || null);

  // Whether the detailed "Booking Confirmed Successfully" modal is open (Phase 8)
  const [showConfirmation, setShowConfirmation] = useState(initialShowConfirmation);

  // The booking timer ran out — the traveler stays signed in and can start over
  const [bookingExpired, setBookingExpired] = useState(false);
  // Bumped to restart the booking timer from the beginning
  const [countdownKey, setCountdownKey] = useState(0);

  // ── 4-minute global booking countdown (active from Phase 2 until success/close) ──
  const handleCountdownExpire = useCallback(() => {
    // Cabins picked but not paid for go back on sale
    if (cruiseData.cruise_id) releaseAllHolds(cruiseData.cruise_id).catch(() => {});
    sessionStorage.removeItem("booking_deadline");
    setBookingExpired(true);
  }, [cruiseData.cruise_id]);

  const countdownMs = useBookingCountdown({
    // Phases 7+ are post-payment (Stripe processing / confirmation) — no countdown
    active: open && phase >= 2 && phase < 7 && !bookingExpired,
    onExpire: handleCountdownExpire,
    resetKey: countdownKey,
  });

  const restartBooking = () => {
    sessionStorage.removeItem("booking_deadline");
    setBookingExpired(false);
    setSeatPrompt(false);
    // A booking created before the timer ran out was never paid — the next
    // attempt creates a fresh one with the cabins picked this time.
    setRealBookingRef(null);
    setCountdownKey((key) => key + 1);
    setPhase(2);
    inventory.refresh();
  };

  // ── Auto-fill traveler email/mobile from logged-in account (Phase 2 onward) ──
  useEffect(() => {
    if (!open || phase < 2) return;
    fetch(`${BASE}/auth/me`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return;
        const accountName = (isAr && data.full_name_ar) || data.full_name;
        // Pre-fill only the primary traveler (the account holder)
        setTravelers(prev => {
          if (prev.length === 0) return prev;
          const primary = { ...prev[0] };
          if (!primary.full_name && accountName) primary.full_name = accountName;
          if (!primary.email_id && data.email) primary.email_id = data.email;
          if (!primary.contact_number && data.mobile_number) primary.contact_number = data.mobile_number;
          return [primary, ...prev.slice(1)];
        });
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
      if (wasOpen) {
        sessionStorage.removeItem("active_booking");
        // Cabins that were picked but never paid for go back on sale (a paid
        // booking's cabins are booked and are not affected).
        if (cruiseData.cruise_id) releaseAllHolds(cruiseData.cruise_id, { keepalive: true }).catch(() => {});
      }
      return;
    }
    // Persist booking state for all active phases (2+) so a hard refresh
    // restores the booking flow at the same step the user was on.
    if (phase >= 2) {
      sessionStorage.setItem("active_booking", JSON.stringify({
        open: true,
        phase,
        selectedCabin,
        travelerInfo: { travelers },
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
  }, [open, phase, selectedCabin, travelers, cruiseData, realBookingRef, showConfirmation]);

  // card/UPI/ticket state now lives in PaymentFlow component

  // Discount % and fixed USD amount from admin's Discount Management table
  // The cruise's active discount, by the server's rule (see utils/bookingPrice)
  const [discountRule, setDiscountRule] = useState(NO_DISCOUNT);

  // Cabin prices fetched from the cruise listing (by cruise_id)
  const [liveCabinPrices, setLiveCabinPrices] = useState({});
  // Full cabin rows from the listing — drive the cabin cards in Phase 2
  const [liveCabinsList, setLiveCabinsList] = useState([]);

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
  // The cruise's child fares (free / half price up to an age)
  const [childFares, setChildFares] = useState({ free: null, half: null });

  // Derived booking data
  const bookingRef   = realBookingRef || cruiseData.bookingId || "BK-2026-000123";
  const cruiseName   = cruiseData.cruiseName   || "Nile Explorer Premium";
  const cruiseName_ar = cruiseData.cruiseName_ar || "";
  const cruiseImage  = cruiseData.image || null;
  const travelDates  = cruiseData.travelDates  || "July 18 - July 23";
  const destination  = cruiseData.destination  || "Nile River";
  const destination_ar = cruiseData.destination_ar || "";
  const nights       = cruiseData.nights;
  const duration     = cruiseData.Duration || cruiseData.duration;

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

  // ── Cabin cards: live cabins from the listing, else the fallback set ─────────
  // The partner's / admin's cabin description (Add/Edit Cruise form) replaces the
  // generic text for that cabin type; Arabic gets a live translation of it
  const cabinDescriptionsAr = useArList(liveCabinsList.map(c => c.description || ""), isAr, (v) => v, { transliterate: false });
  // …and its View / Location choices (Arabic: the standard names, else live translation)
  const cabinViewsAr = useArList(liveCabinsList.flatMap(c => c.view_locations || []), isAr, viewLocationAr, { transliterate: false });
  const CABINS = liveCabinsList.length > 0
    ? liveCabinsList.map((c, idx) => {
        const meta  = getCabinMeta(c.cabin_type);
        const items = c.inclusions
          ? c.inclusions.split(",").map(s => s.trim()).filter(Boolean)
          : ["Standard Amenities"];
        const views = c.view_locations || [];
        const viewsFrom = liveCabinsList.slice(0, idx).reduce((sum, x) => sum + (x.view_locations || []).length, 0);
        return {
          type:         c.cabin_type,
          title:        c.cabin_type || meta.title,
          typeAr:       meta.typeAr,
          defaultPrice: Number(c.price) || 1200,
          image:        meta.image,
          desc:         c.description || meta.desc,
          descAr:       c.description ? (cabinDescriptionsAr[idx] || c.description) : meta.descAr,
          views,
          viewsAr:      views.map((v, k) => cabinViewsAr[viewsFrom + k] || v),
          badgeLabel:   meta.badge,
          items,
          itemsAr:      items, // listing stores inclusions in English only
          listTotal:     c.total,
          listAvailable: c.available,
        };
      })
    : FALLBACK_CABINS;

  // Cabins left of a type — from the live seat map once it has loaded (a cabin
  // this traveler holds still counts as theirs), else the counts that came
  // with the cabin list. 0 = sold out, shown and blocked like the non-AI
  // booking's Cabins tab; null = no seat inventory for this type.
  const cabinsLeft = (cabin) => {
    const units = (inventory.availability?.cabins || []).filter((u) => u.cabin_type === cabin.type);
    if (units.length) return units.filter((u) => u.status === "available" || u.held_by_current_requester).length;
    return cabin.listTotal != null && cabin.listAvailable != null ? Number(cabin.listAvailable) : null;
  };
  const selectedCabinCfg = CABINS.find(c => c.type === selectedCabin);

  // Cabin label (computed at component level for reuse across phases)
  const cabinLabel = isAr
    ? (selectedCabinCfg?.typeAr || getCabinMeta(selectedCabin).typeAr)
    : (selectedCabinCfg?.title || selectedCabin);

  const CABIN_PRICES_FALLBACK = { Standard:1200, Deluxe:1400, Suite:1800 };
  const cabinPrice = liveCabinPrices[selectedCabin]
    ?? CABIN_PRICES_FALLBACK[selectedCabin]
    ?? 1400;
  // Every traveler pays base + cabin price — the same calculation (and the
  // same breakdown, below) as the booking page: utils/bookingPrice +
  // components/PriceBreakdown, so the two can never drift apart again.
  const guestCount = Math.max(1, travelers.length);
  const price = computeBookingPrice({
    basePrice: cruiseBasePrice ?? 0,
    cabinPrice,
    passengers: guestCount,
    ...discountRule,
    ages: travelers.map((t) => t.age),
    childFares,
  });
  // A child fare needs at least one adult (18+) on the booking
  const adultProblem = childFareAdultProblem(travelers.map((t) => t.age), childFares, isAr);
  const discountAmount = price.discount;
  const tax            = price.tax;
  // originalTotal (set by App.jsx after a Stripe/wallet-topup return, from the
  // exact total that was already shown before the redirect) always wins over
  // recomputing from scratch here — this recalculation uses this component's
  // own cabin/discount lookups, which don't necessarily match the total a
  // booking originally showed if it was created through a different flow
  // (e.g. CruiseBooking.jsx's own pricing, or admin discount config changing
  // between when the booking was made and when this screen re-renders).
  const total = cruiseData.originalTotal ?? price.total;

  const PAYMENT_METHODS = [
    { id:"fawry",    Icon:CreditCard, label: "Fawry" },
    { id:"razorpay", Icon:CreditCard, label: "Razorpay" },
    { id:"wallet",   Icon:Wallet,     label: isAr ? AR.wallet : "Wallet" },
    { id:"stripe",   Icon:CreditCard, label: isAr ? AR.stripe : "Stripe" },
  ];

  // ── Base price (with today's price override) + active discount ─────────────
  // From the same traveler cruise API the booking page uses, so the two flows
  // always price a booking identically (and match what the server charges).
  useEffect(() => {
    if (!open || !cruiseData.cruise_id) return undefined;
    let alive = true;
    fetch(`${BASE}/traveler/cruises/${cruiseData.cruise_id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (!alive || !c) return;
        if (c.base_price != null) setCruiseBasePrice(Number(c.base_price));
        setDiscountRule({ discountType: c.discount_type || null, discountValue: Number(c.discount_value) || 0 });
        setChildFares(childFaresOf(c));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [open, cruiseData.cruise_id]);

  // ── Fetch cabin prices from cruise listing ───────────────────────────────────
  useEffect(() => {
    if (!open || !cruiseData.cruise_id) { setLiveCabinPrices({}); setLiveCabinsList([]); return; }
    fetch(`${BASE}/cabins/by-cruise/${cruiseData.cruise_id}`)
      .then(r => r.ok ? r.json() : [])
      .then(list => {
        const rows = Array.isArray(list) ? list.filter(c => c.cabin_type) : [];
        const map = {};
        rows.forEach(c => { if (c.price) map[c.cabin_type] = Number(c.price); });
        setLiveCabinPrices(map);
        setLiveCabinsList(rows);
        // On a fresh booking the default cabin may not exist on this cruise —
        // select its first cabin instead (restored bookings keep their choice).
        if (rows.length > 0 && initialPhase <= 2) {
          const withSpace = rows.filter(c => !(c.total != null && c.available != null && Number(c.available) <= 0));
          setSelectedCabin(prev => withSpace.some(c => c.cabin_type === prev) ? prev : (withSpace[0] || rows[0]).cabin_type);
        }
      })
      .catch(() => { setLiveCabinPrices({}); setLiveCabinsList([]); });
    // initialPhase is the mount-time phase prop — intentionally not a dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cruiseData.cruise_id]);


  // ── Fetch discount % AND cruise base_price from Discount Management ───────────
  // Single call to /discount/get_all — extracts both discount % and base_price.
  useEffect(() => {
    if (!open) { setDiscountRule(NO_DISCOUNT); return; }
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

        // Price comes from the traveler cruise API below whenever the cruise id
        // is known; this entry is only the fallback for a name-only match.
        if (!cid) {
          setDiscountRule(activeDiscount(entry));
          if (entry?.base_price != null) setCruiseBasePrice(Number(entry.base_price));
          else if (cruiseData.base_price != null) setCruiseBasePrice(Number(cruiseData.base_price));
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
      .catch(() => setDiscountRule(NO_DISCOUNT));
  }, [open, cruiseData.cruise_id, cruiseData.cruiseName]);

  // ── Always restore scroll on unmount (guards against parent closing without open→false) ─
  // Same for the cabins picked on the seat map: a parent that removes this
  // component instead of passing open=false (e.g. the refresh-recovery popup)
  // must still give unpaid cabins back. Paid bookings' cabins are not affected.
  const seatCruiseId = cruiseData.cruise_id;
  useEffect(() => {
    return () => {
      document.body.style.overflow = "";
      if (seatCruiseId) releaseAllHolds(seatCruiseId, { keepalive: true }).catch(() => {});
    };
  }, [seatCruiseId]);

  // ── Auto-advance phase 1 → 2 with JWT Auth Check ────────────────────────
  useEffect(() => {
    if (!open) {
      document.body.style.overflow = "";
      setTimeout(() => { 
        setPhase(1); 
        setTouched(new Set());
        setTravelerErrors([]);
        setTravelerSubmitted(false); 
        setAuthFailed(false);
        setSeatPrompt(false);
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
  // Only the primary traveler (idx 0) has contact number + email — the booking
  // confirmation/e-ticket goes to them, so travelers 2+ are identity-only.
  // Passport length is inferred from a contact number's country code, so
  // additional travelers use the primary's number for that rule.
  // `list` defaults to current state; Array.map passes the array as 3rd arg.
  const validateOneTraveler = (t, idx = 0, list = travelers) => {
    const errs = {};
    const ne = vName(t.full_name,           isAr); if (ne) errs.name     = ne;
    const ae = vAge(t.age,                  isAr); if (ae) errs.age      = ae;
    if (idx === 0) {
      const pe = vPhone(t.contact_number, isAr); if (pe) errs.contact = pe;
      const ee = vEmail(t.email_id,       isAr); if (ee) errs.email   = ee;
    }
    const primaryContact = idx === 0 ? t.contact_number : list[0]?.contact_number;
    const xe = vPassport(t.passport_id_no, isAr, primaryContact); if (xe) errs.passport = xe;
    return errs;
  };
  const validateTraveler = () => travelers.map(validateOneTraveler);

  // Every traveler has their own passport: a number an earlier traveler
  // already gave is flagged on the later one, live as they type (alongside the
  // number's own checks), and stops Continue until it's changed.
  const duplicatePassports = (() => {
    const firstAt = new Map();
    return travelers.map((t, idx) => {
      const v = String(t.passport_id_no || "").replace(/\s+/g, "").toUpperCase();
      if (!v) return "";
      if (firstAt.has(v)) {
        const n = firstAt.get(v) + 1;
        if (n === 1) {
          return isAr
            ? "رقم جواز السفر / الهوية هذا مستخدم بالفعل للمسافر 1 (الرئيسي) — يحتاج كل مسافر إلى رقمه الخاص."
            : "This passport / ID number is already used by Traveler 1 (primary) — each traveler needs their own.";
        }
        return isAr
          ? `رقم جواز السفر / الهوية هذا مستخدم بالفعل للمسافر ${n} — يحتاج كل مسافر إلى رقمه الخاص.`
          : `This passport / ID number is already used by Traveler ${n} — each traveler needs their own.`;
      }
      firstAt.set(v, idx);
      return "";
    });
  })();

  // Auto-translate Arabic names to English before proceeding (for DB storage)
  const handleTravelerContinue = async () => {
    setTravelerSubmitted(true);
    const errsArray = validateTraveler();
    setTravelerErrors(errsArray);
    if (errsArray.some(errs => Object.keys(errs).length > 0)) return;
    if (duplicatePassports.some(Boolean)) return;
    if (adultProblem) return;

    if (travelers.some(t => /[؀-ۿ]/.test(t.full_name.trim()))) {
      setTranslating(true);
      const translated = await Promise.all(travelers.map(async (t) =>
        /[؀-ۿ]/.test(t.full_name.trim()) ? { ...t, full_name: await arToEn(t.full_name) } : t
      ));
      setTravelers(translated);
      setTranslating(false);
    }

    // The passenger count may have changed on this step — every traveler
    // needs a cabin on the ship map before the review.
    if (seatsMissing) { askForSeats(); return; }
    setPhase(4);
  };

  // A cabin card was chosen: cabins of another type that are on hold no longer
  // fit the booking (one cabin type per booking), so they are released.
  const chooseCabinType = (type) => {
    const cfg = CABINS.find(c => c.type === type);
    if (cfg && cabinsLeft(cfg) === 0) return;   // sold out
    setCabinError("");
    setSelectedCabin(type);
    if (inventory.holds.length > 0 && inventory.holds[0].cabin_type !== type) {
      inventory.releaseAll().catch(() => {});
    }
  };

  const handleCabinContinue = () => {
    // The chosen type may have sold out while the traveler was on this step
    if (selectedCabinCfg && cabinsLeft(selectedCabinCfg) === 0) {
      const name = isAr ? (selectedCabinCfg.typeAr || selectedCabinCfg.title) : selectedCabinCfg.title;
      setCabinError(isAr ? AR.cabinSoldOut(name) : `The ${name} cabin is sold out. Please choose another cabin.`);
      return;
    }
    setCabinError("");
    setSelectedCabin(selectedCabin);   // keep the type once its cabins are paid for
    setSeatPrompt(false);
    setPhase(3);
  };

  const handleProceedToPayment = () => {
    if (seatsMissing) { askForSeats(); return; }   // e.g. the hold ran out
    setSelectedCabin(selectedCabin);
    setPhase(5);
  };


  if (!open) return null;

  // Booking timer ran out — start again (still signed in) or close
  if (bookingExpired) return (
    <Wrap>
      <CloseBtn onClose={handleClose}/>
      <div className="flex flex-col items-center text-center gap-4 py-8 px-2" dir={isAr ? "rtl" : "ltr"}>
        <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center">
          <AlertCircle size={34} className="text-white"/>
        </div>
        <h2 className="text-[22px] font-bold">{isAr ? AR.expiredTitle : "Booking time expired"}</h2>
        <p className="text-[14px] text-white/90 max-w-sm">
          {isAr ? AR.expiredMsg : "Your booking session timed out and the cabins you picked were released. You can start your booking again."}
        </p>
        <div className="flex flex-wrap justify-center gap-3 mt-2">
          <button onClick={handleClose}
            className="px-6 py-2.5 rounded-xl text-[14px] font-semibold text-white border border-white/50 hover:bg-white/10 transition cursor-pointer">
            {isAr ? AR.close : "Close"}
          </button>
          <button onClick={restartBooking}
            className="px-6 py-2.5 rounded-xl text-[14px] font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] transition cursor-pointer">
            {isAr ? AR.startAgain : "Start Again"}
          </button>
        </div>
      </div>
    </Wrap>
  );

  // ──────────────────────────────────────────────────────────────────────────
  // PHASE 1 – Validating
  // ──────────────────────────────────────────────────────────────────────────
  if (phase === 1) return (
    <Wrap>
      <div className="flex flex-col gap-4 my-10" dir={isAr ? "rtl" : "ltr"}>
        <h2 className="text-[18px] font-semibold">{isAr ? AR.validating : "Validating your booking"}</h2>
        
        {authFailed ? (
          <div className="bg-red-500/20 border border-red-500 rounded-xl p-5 text-center mt-2">
            <AlertCircle className="mx-auto mb-3 text-red-400" size={36} />
            <p className="text-white font-medium mb-5 text-[14px]">
               {isAr ? "يجب تسجيل الدخول بحسابك (JWT) لمتابعة الحجز." : "JWT Authentication Failed. You must be logged in to continue booking."}
            </p>
            <button onClick={handleClose} className="px-8 py-2.5 bg-red-600 hover:bg-red-700 rounded-lg text-white font-semibold transition cursor-pointer">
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
  // PHASE 2 – Select Cabin  (CABINS is built at component level above)
  // ──────────────────────────────────────────────────────────────────────────
  if (phase === 2) return (
    <Wrap countdown={countdownMs}>
      <CloseBtn onClose={handleClose}/>
      <StepHeader phase={phase} isAr={isAr}/>
      <CruiseSummary cruiseName={dispCruise} dates={arDate(travelDates)} nights={nights} duration={duration} destination={dispDest} isAr={isAr}/>

      <h3 className="text-white text-[22px] sm:text-[24px] font-bold mt-5" dir={isAr?"rtl":"ltr"}>{isAr ? AR.chooseCabin : "Choose Your Cabin"}</h3>
      <p className="text-white/90 text-[14px] mb-6" dir={isAr?"rtl":"ltr"}>{isAr ? AR.chooseCabinSub : "Select One Cabin Type for your Cruise Journey"}</p>

      <div className="flex flex-col gap-4" dir={isAr?"rtl":"ltr"}>
        {CABINS.map((cabin) => {
          const { type, title, typeAr, defaultPrice, image, desc, descAr, badgeLabel, items, itemsAr } = cabin;
          const views = (isAr ? cabin.viewsAr : cabin.views) || [];
          const left         = cabinsLeft(cabin);
          const soldOut      = left === 0;
          const isSelected   = selectedCabin === type && !soldOut;
          const displayPrice = liveCabinPrices[type] ?? defaultPrice;
          return (
            <div key={type}
              role="button"
              aria-disabled={soldOut}
              aria-pressed={isSelected}
              className={`flex flex-col gap-3 rounded-xl p-4 sm:p-5 transition border ${
                soldOut ? "bg-[#6f9ff2] border-transparent opacity-60 cursor-not-allowed"
                : isSelected ? "bg-[#7db1ff] border-white cursor-pointer"
                : "bg-[#6f9ff2] border-transparent hover:bg-[#78a8fa] cursor-pointer"}`}
              onClick={() => { if (!soldOut) chooseCabinType(type); }}>
              <div className="flex gap-4">
                <img src={image} alt={type} className="w-10 h-10 object-contain shrink-0 mt-1" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap justify-between items-start gap-2">
                    <div className="flex items-center gap-3">
                      <p className="text-white text-[18px] font-bold">{isAr ? typeAr : title}</p>
                      <span className="bg-white/30 text-white text-[11px] font-semibold px-3 py-1 rounded-full">{isAr ? typeAr : badgeLabel}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <p className={`text-white font-bold text-[16px] ${soldOut ? "line-through decoration-white/70" : ""}`}>${Number(displayPrice).toLocaleString()}{isAr ? AR.perPerson : "/Person"}</p>
                      {soldOut ? (
                        <span className="bg-white text-[#1E3A8A] text-[11px] font-bold px-3 py-1 rounded-full uppercase tracking-wide">
                          {isAr ? AR.soldOut : "Sold out"}
                        </span>
                      ) : (
                        <div className={`w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center shrink-0 ${isSelected ? "border-white":"border-white/60"}`}>
                          {isSelected && <div className="w-2.5 h-2.5 rounded-full bg-white"/>}
                        </div>
                      )}
                    </div>
                  </div>
                  {left !== null && (
                    <p className="text-white/90 text-[12px] font-semibold mt-1">
                      {soldOut ? (isAr ? AR.soldOut : "Sold out") : (isAr ? AR.cabinsLeft(left) : `${left} available`)}
                    </p>
                  )}
                  <p className="text-white text-[13px] mt-1.5 leading-snug [overflow-wrap:anywhere]"><bdi>{isAr ? descAr : desc}</bdi></p>
                  {views.length > 0 && (
                    <p className="flex items-start gap-1.5 text-white text-[12.5px] mt-1.5 leading-snug">
                      <svg className="w-3.5 h-3.5 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2"
                        viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                        <circle cx="12" cy="12" r="2.75" />
                      </svg>
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        <span className="font-semibold">{isAr ? AR.viewLocation : "View / Location"}:</span> {views.join(" · ")}
                      </span>
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 mt-4">
                    {(isAr ? itemsAr : items).map(i => (
                      <span key={i} className="bg-[#91bbf7] text-white text-[11px] font-medium px-4 py-1 rounded-full">{i}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {cabinError && (
        <p className="mt-4 flex items-start gap-1.5 bg-amber-100 border-l-4 border-amber-500 rounded-md px-3 py-2 text-[12px] font-semibold text-amber-800" role="alert" dir={isAr?"rtl":"ltr"}>
          <span className="shrink-0">⚠</span><span>{cabinError}</span>
        </p>
      )}
      <div className="mt-8 flex justify-end">
        <button onClick={handleCabinContinue}
          className="px-10 py-3 rounded-xl text-[14px] font-bold text-white cursor-pointer transition bg-[#2563EB] hover:bg-[#1D4ED8]">
          {isAr ? `${AR.continue} ←` : "Continue →"}
        </button>
      </div>
    </Wrap>
  );

  // ──────────────────────────────────────────────────────────────────────────
  // PHASE 3 – Traveler Details
  // ──────────────────────────────────────────────────────────────────────────
  if (phase === 3) {
    const handleFieldChange = (index, key, val) => {
      const next = travelers.map((t, i) => (i === index ? { ...t, [key]: val } : t));
      setTravelers(next);
      if (!TRAVELER_FIELDS.includes(key)) return; // e.g. gender — nothing to validate

      // Mark this field as touched (user has started typing in it)
      const nowTouched = new Set([...touched, `${index}-${ERR_KEY[key]}`]);
      setTouched(nowTouched);

      // Run all validators for a traveler; show an error only for fields the
      // user has already interacted with, OR all fields if they tried to submit.
      const visibleErrs = (i) => {
        const allErrs = validateOneTraveler(next[i], i, next);
        const visible = {};
        for (const [k, v] of Object.entries(allErrs)) {
          if (travelerSubmitted || nowTouched.has(`${i}-${k}`)) visible[k] = v;
        }
        return visible;
      };
      const nextErrs = [...travelerErrors];
      nextErrs[index] = visibleErrs(index);
      // Additional travelers' passport rule follows the primary's contact
      // country code — re-check them when that number changes.
      if (index === 0 && key === "contact_number") {
        for (let i = 1; i < next.length; i++) nextErrs[i] = visibleErrs(i);
      }
      setTravelerErrors(nextErrs);
    };

    const inputCls = (hasErr) =>
      `w-full h-[40px] rounded-lg px-3 outline-none text-[13px] transition ${hasErr
        ? "bg-red-100 text-red-700 ring-2 ring-red-400 placeholder:text-red-300"
        : "bg-[#f4f7fb] text-[#333] focus:ring-2 focus:ring-white placeholder:text-[#A3A3A3]"}`;

    return (
      <Wrap countdown={countdownMs} seatMap={inventory.hasInventory} scrollRef={stepScrollRef}>
        <CloseBtn onClose={handleClose}/>
        <StepHeader phase={phase} isAr={isAr}/>
        <CruiseSummary cruiseName={dispCruise} dates={arDate(travelDates)} nights={nights} duration={duration} destination={dispDest} isAr={isAr}/>

        {/* Ship seat map — one cabin per passenger, above the traveler details */}
        {inventory.hasInventory && (
          <div className="mt-5 mb-6" dir={isAr ? "rtl" : "ltr"}>
            {seatPrompt && seatsMissing && (
              <p className="mb-3 flex items-start gap-1.5 bg-amber-100 border-l-4 border-amber-500 rounded-md px-3 py-2 text-[12px] font-semibold text-amber-800" role="alert">
                <span className="shrink-0">⚠</span>
                <span>{isAr
                  ? AR.seatPrompt(inventory.selectedCount, travelers.length)
                  : `Select a cabin for each passenger on the ship map before continuing (${inventory.selectedCount} of ${travelers.length} selected).`}</span>
              </p>
            )}
            <CabinSeatPicker
              inventory={inventory}
              isAr={isAr}
              preferredCabinType={selectedCabin}
              onCabinTypeChange={(type) => setSelectedCabin(type)}
              onSelected={(cabin, result) => { if (result?.action === "held") setSelectedCabin(cabin.cabin_type); }}
            />
          </div>
        )}

        <div className="mb-5 mt-5 text-white flex flex-wrap justify-between items-start gap-3" dir={isAr ? "rtl" : "ltr"}>
          <div>
            <h2 className="text-[22px] sm:text-[24px] font-bold leading-tight">{isAr ? AR.travelerDetails : "Traveler Details"}</h2>
            <p className="text-[14px] opacity-90 mt-1">{isAr ? AR.addAllTravelers : "Add details for all travelers"}</p>
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <label className="flex items-center gap-2 text-[13px] font-semibold">
              {isAr ? AR.numPassengers : "Number of Passengers"}
              <select
                value={travelers.length}
                onChange={e => setPassengerCount(Number(e.target.value))}
                className="bg-white text-[#1E293B] text-[13px] font-semibold rounded-lg px-3 py-2 outline-none cursor-pointer"
              >
                {Array.from({ length: MAX_TRAVELERS }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>{n} {n === 1 ? (isAr ? AR.passengerSing : "Passenger") : (isAr ? AR.passengerPlur : "Passengers")}</option>
                ))}
              </select>
            </label>
            {travelers.length < MAX_TRAVELERS && (
              <button onClick={addTraveler} className="flex items-center gap-1 bg-[#7cb0fc] hover:bg-[#8ebdfc] text-white px-4 py-2 rounded-xl text-[14px] font-bold transition cursor-pointer">
                <span>+</span> {isAr ? AR.addTraveler : "Add Traveler"}
              </button>
            )}
          </div>
        </div>

        {hasChildFares(childFares) && (
          // The cruise's child fares — the fare follows each traveler's age
          <div className="mb-4 rounded-xl bg-white/15 border border-white/30 px-4 py-3 text-white text-[13px] space-y-1.5" dir={isAr ? "rtl" : "ltr"}>
            <p className="flex items-start gap-2">
              <svg className="w-4 h-4 shrink-0 mt-px" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" d="M12 11v5M12 8h.01" /></svg>
              <span>{isAr
                ? AR.childFareNote(childFareText(childFares, true))
                : `Child fares on this cruise: ${childFareText(childFares)}. Enter each traveler's age — the reduced fares show in the price breakdown.`}</span>
            </p>
            {adultProblem && (
              <p className="flex items-start gap-1.5 bg-amber-100 border-l-4 border-amber-500 rounded-md px-3 py-2 text-[12px] font-semibold text-amber-800" role="alert">
                <span className="shrink-0">⚠</span><span>{adultProblem}</span>
              </p>
            )}
          </div>
        )}

        <div className="flex flex-col gap-4" dir={isAr ? "rtl" : "ltr"}>
          {travelers.map((t, idx) => {
            const errs = travelerErrors[idx] || {};
            return (
              <div key={idx} className="bg-[#6f9ff2] rounded-xl p-4 sm:p-5 shadow-sm border border-transparent">
                <div className="flex justify-between items-center mb-4">
                  <span className="text-white font-bold text-[18px]">{isAr ? `${AR.traveler} ${idx + 1}` : `Traveler ${idx + 1}`}</span>
                  {idx > 0 && (
                    <button onClick={() => removeTraveler(idx)} className="text-white hover:text-white/80 flex items-center gap-1 text-[13px] cursor-pointer font-medium">
                      <X size={14}/> {isAr ? AR.remove : "Remove"}
                    </button>
                  )}
                </div>

                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-white text-[12px] font-semibold flex items-center gap-1.5"><User size={14}/> {isAr ? AR.fullName : "Name (as per Passport):"}</label>
                    <input type="text" placeholder={isAr ? "أدخل الاسم كما هو مكتوب في جواز السفر" : "Enter name exactly as on passport"} value={t.full_name}
                      onChange={e => handleFieldChange(idx, "full_name", e.target.value)} className={inputCls(errs.name)} />
                    <ErrChip msg={errs.name}/>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="flex flex-col gap-1.5 flex-1">
                      <label className="text-white text-[12px] font-semibold flex items-center gap-1.5"><Calendar size={14}/> {isAr ? AR.age : "Age:"}</label>
                      <input type="text" inputMode="numeric" placeholder={isAr ? "أدخل عمرك" : "Enter your age"} value={t.age}
                        onChange={e => handleFieldChange(idx, "age", e.target.value)} className={inputCls(errs.age)} />
                      <ErrChip msg={errs.age}/>
                    </div>
                    <div className="flex flex-col gap-1.5 flex-1">
                      <label className="text-white text-[12px] font-semibold flex items-center gap-1.5"><User size={14}/> {isAr ? AR.gender : "Gender:"}</label>
                      <select value={t.gender} onChange={e => handleFieldChange(idx, "gender", e.target.value)}
                        className="w-full h-[40px] rounded-lg px-3 outline-none text-[13px] transition bg-[#f4f7fb] text-[#333] cursor-pointer">
                        <option value="Male">{isAr ? AR.male : "Male"}</option>
                        <option value="Female">{isAr ? AR.female : "Female"}</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-white text-[12px] font-semibold flex items-center gap-1.5"><IdCard size={14}/> {isAr ? AR.passportId : "Passport / ID No:"}</label>
                    <input type="text" placeholder={isAr ? "رقم جواز السفر أو الهوية" : "Enter passport or ID number"} value={t.passport_id_no}
                      onChange={e => handleFieldChange(idx, "passport_id_no", e.target.value)} className={inputCls(errs.passport || duplicatePassports[idx])} />
                    <ErrChip msg={errs.passport || duplicatePassports[idx]}/>
                  </div>

                  {/* Contact number + email are primary-only — the booking
                      confirmation and e-ticket go to Traveler 1. */}
                  {idx === 0 && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <label className="text-white text-[12px] font-semibold flex items-center gap-1.5"><Phone size={14}/> {isAr ? AR.contactNum : "Contact Number:"}</label>
                        <input type="tel" placeholder="+91 9876543210" value={t.contact_number}
                          onChange={e => handleFieldChange(idx, "contact_number", e.target.value)} className={inputCls(errs.contact)} />
                        <ErrChip msg={errs.contact}/>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-white text-[12px] font-semibold flex items-center gap-1.5"><Mail size={14}/> {isAr ? AR.emailId : "Email ID:"}</label>
                        <input type="email" placeholder="your@email.com" value={t.email_id}
                          onChange={e => handleFieldChange(idx, "email_id", sanitizeEmail(e.target.value))} className={inputCls(errs.email)} />
                        <ErrChip msg={errs.email}/>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-8 flex justify-between gap-4" dir={isAr ? "rtl" : "ltr"}>
          <button onClick={() => setPhase(2)} className="w-32 sm:w-36 py-3 rounded-xl text-[14px] font-semibold text-white cursor-pointer transition bg-[#6FA4F8] hover:bg-[#72A5F8] flex justify-center items-center gap-2">
            <span>{isAr ? "→" : "←"}</span> {isAr ? AR.back : "Back"}
          </button>
          <button
            onClick={handleTravelerContinue}
            disabled={translating}
            className={`flex-1 py-3 rounded-xl text-[14px] font-semibold text-white transition flex justify-center items-center gap-2 bg-[#2563EB] hover:bg-[#1D4ED8] ${translating ? "opacity-70 cursor-not-allowed" : "cursor-pointer"}`}>
            {translating
              ? <><Spinner size={14} color="white"/> {isAr ? "جارٍ الترجمة..." : "Translating..."}</>
              : (isAr ? `${AR.continue} ←` : "Continue →")}
          </button>
        </div>
      </Wrap>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // PHASE 4 – Review
  // ──────────────────────────────────────────────────────────────────────────
  if (phase === 4) {
    const [depDate, retDate] = travelDates.split(" - ");
    return (
    <Wrap countdown={countdownMs}>
      <CloseBtn onClose={handleClose}/>
      <StepHeader phase={phase} isAr={isAr}/>

      <div className="mb-5 mt-5 text-white" dir={isAr ? "rtl" : "ltr"}>
        <h2 className="text-[22px] sm:text-[24px] font-bold leading-tight">{isAr ? AR.reviewBooking : "Review Your Booking"}</h2>
        <p className="text-[14px] opacity-90 mt-1">{isAr ? AR.reviewSub : "Verify all details before proceeding to payment"}</p>
      </div>

      <div className="flex flex-col gap-4" dir={isAr ? "rtl" : "ltr"}>
        {/* Cruise Details */}
        <section className="bg-[#6FA4F8] rounded-xl p-4 sm:p-5 shadow-sm border border-transparent">
          <p className="text-[15px] font-bold text-white mb-4">{isAr ? AR.cruiseDetails : "Cruise Details"}</p>
          <div className="flex gap-4 mb-4 items-center">
            <div className="w-12 h-12 flex items-center justify-center shrink-0">
              <img src={bvCruise} alt="Cruise" className="w-full h-full object-contain" />
            </div>
            <div className="flex flex-col justify-center gap-1">
              <p className="text-white font-bold text-[16px] leading-tight">{dispCruise}</p>
              <p className="text-white/90 text-[13px] leading-tight">{nights} {isAr ? AR.nights : "Nights"} • {dispDest}</p>
            </div>
          </div>

          {livePorts.length > 0 && (
            <>
              <p className="text-white/90 text-[12px] font-semibold mb-2">{isAr ? AR.portsOfCall : "Ports of Call"}</p>
              <div className="flex items-center gap-2 flex-wrap">
                {livePorts.map((p, idx) => (
                  <Fragment key={idx}>
                    <div className="bg-[#8ebdfc] px-4 py-1.5 rounded-full text-white text-[12px] font-semibold shadow-sm">
                      {arPort(p)}
                    </div>
                    {idx < livePorts.length - 1 && (
                      <span className="text-white font-bold text-[12px]">{isAr ? "←" : "➔"}</span>
                    )}
                  </Fragment>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Travel Dates */}
        <section className="bg-[#6FA4F8] rounded-xl p-4 sm:p-5 shadow-sm border border-transparent">
          <p className="text-[15px] font-bold text-white mb-4">{isAr ? AR.travelDates : "Travel Dates"}</p>
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <div className="flex-1 bg-[#8ebdfc] rounded-xl p-4 shadow-sm">
              <p className="text-white/90 text-[11px] font-bold uppercase mb-1">{isAr ? AR.departure.replace(":", "") : "Departure"}</p>
              <p className="text-white font-bold text-[15px]">{arDate(depDate || travelDates)}</p>
              {liveDeparturePort && <p className="text-white/90 text-[12px] mt-1">{arPort(liveDeparturePort)}</p>}
            </div>
            <div className="flex-1 bg-[#8ebdfc] rounded-xl p-4 shadow-sm">
              <p className="text-white/90 text-[11px] font-bold uppercase mb-1">{isAr ? AR.arrival : "Arrival"}</p>
              <p className="text-white font-bold text-[15px]">{arDate(retDate || "—")}</p>
              {liveReturnPort && <p className="text-white/90 text-[12px] mt-1">{arPort(liveReturnPort)}</p>}
            </div>
          </div>
          <div className="bg-[#8ebdfc] rounded-lg p-3 text-center text-white text-[13px] font-bold shadow-sm">
            {isAr ? AR.duration : "Duration:"} {formatDuration(duration || (nights != null ? `${nights} Nights` : ""), isAr)}
          </div>
        </section>

        {/* Cabin Selection */}
        <section className="bg-[#6FA4F8] rounded-xl p-4 sm:p-5 shadow-sm border border-transparent">
          <div className="flex justify-between items-center mb-3">
            <p className="text-[15px] font-bold text-white">{isAr ? AR.cabinSelection : "Cabin Selection"}</p>
            <button onClick={() => setPhase(2)} className="text-[13px] text-white/90 hover:text-white underline cursor-pointer">{isAr ? AR.edit : "Edit"}</button>
          </div>
          <div className="flex items-center gap-4">
            <img src={selectedCabinCfg?.image || getCabinMeta(selectedCabin).image} alt={selectedCabin} className="w-10 h-10 object-contain shrink-0 mt-1" />
            <div className="flex flex-col gap-1">
              <p className="text-white font-bold text-[16px] leading-tight">{cabinLabel}</p>
              <p className="text-white text-[13px] leading-tight">
                {isAr ? cabinLabel : (selectedCabinCfg?.badgeLabel || getCabinMeta(selectedCabin).badge)} • ${cabinPrice.toLocaleString()}{isAr ? AR.perPerson : "/person"}
              </p>
              {inventory.holds.length > 0 && (
                <p className="text-white text-[13px] leading-tight">
                  {isAr ? AR.cabinNumbers : "Cabin No:"}{" "}
                  <span className="font-semibold" dir="ltr">{inventory.holds.map(h => h.cabin_code).join(", ")}</span>
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Travelers */}
        <section className="bg-[#6FA4F8] rounded-xl p-4 sm:p-5 shadow-sm border border-transparent">
          <div className="flex justify-between items-center mb-4">
            <p className="text-[15px] font-bold text-white">{isAr ? `${AR.travelers} (${travelers.length})` : `Travelers (${travelers.length})`}</p>
            <button onClick={() => setPhase(3)} className="text-[13px] text-white/90 hover:text-white underline cursor-pointer">{isAr ? AR.edit : "Edit"}</button>
          </div>
          <div className="flex flex-col gap-3">
            {travelers.map((t, idx) => {
              // Labeled fields — primary also shows the contact details (only
              // the primary has them); everyone else is identity only.
              const fields = [
                { label: isAr ? AR.age : "Age",                value: t.age },
                { label: isAr ? AR.gender : "Gender",          value: isAr ? (t.gender === "Female" ? AR.female : AR.male) : t.gender },
                { label: isAr ? AR.passportId : "Passport ID", value: t.passport_id_no, ltr: true },
                ...(idx === 0 ? [
                  { label: isAr ? AR.contactNum : "Mobile Number", value: t.contact_number, ltr: true },
                  { label: isAr ? AR.emailId : "Email ID",         value: t.email_id, ltr: true, wide: true },
                ] : []),
              ];
              return (
                <div key={idx} className="bg-[#8ebdfc] rounded-xl p-4 shadow-sm">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-6 h-6 rounded-full bg-white/25 text-white text-[12px] font-bold flex items-center justify-center shrink-0">{idx + 1}</span>
                    <p className="text-white font-bold text-[14px] break-words min-w-0">{t.full_name || "—"}</p>
                    {idx === 0 && (
                      <span className="ms-auto shrink-0 rounded-full bg-white/25 px-2.5 py-0.5 text-[10px] font-bold text-white">{isAr ? AR.primaryBadge : "Primary"}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                    {fields.map((f) => (
                      <div key={f.label} className={`min-w-0 ${f.wide ? "col-span-2" : ""}`}>
                        <p className="text-white/75 text-[11px] leading-tight">{f.label.replace(/:\s*$/, "")}</p>
                        <p className="text-white text-[13px] font-semibold leading-snug break-all">
                          <span dir={f.ltr ? "ltr" : undefined}>{f.value || "—"}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Price Breakdown — shared with the booking page (components/PriceBreakdown) */}
        <section className="bg-[#6FA4F8] rounded-xl p-4 sm:p-5 shadow-sm border border-transparent">
          <p className="text-[15px] font-bold text-white mb-4">{isAr ? AR.priceBreakdown : "Price Breakdown"}</p>
          <PriceBreakdown
            price={price}
            cabinLabel={cabinLabel}
            cabinCodes={inventory.holds.map((h) => h.cabin_code).filter(Boolean)}
            variant="blue"
            total={total}
          />
        </section>
      </div>

      <div className="mt-8 flex justify-between gap-4" dir={isAr ? "rtl" : "ltr"}>
        <button onClick={() => setPhase(3)} className="w-32 sm:w-36 py-3 rounded-xl text-[14px] font-semibold text-white cursor-pointer transition bg-[#6FA4F8] hover:bg-[#72A5F8] flex justify-center items-center gap-2">
          <span>{isAr ? "→" : "←"}</span> {isAr ? AR.back : "Back"}
        </button>
        <button onClick={handleProceedToPayment} className="flex-1 py-3 rounded-xl text-[14px] font-semibold text-white transition flex justify-center items-center gap-2 cursor-pointer bg-[#2563EB] hover:bg-[#1D4ED8]">
          {isAr ? `${AR.proceedPayment} ←` : "Proceed to Payment →"}
        </button>
      </div>
    </Wrap>
    );
  }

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
        // Backend stores total_amount = cabin_price × travelers + taxes - discount.
        // This `taxes` field carries the base price (for every traveler) PLUS the
        // 8% tax so the stored total matches the tax-inclusive amount actually
        // charged (Stripe/wallet use `total`).
        taxes:          (cruiseBasePrice || 0) * guestCount + tax,
        // The discount plus the child fares (free / half price by age)
        discount:       discountAmount + price.childDiscount,
        departure_date: travelDates?.split(" - ")[0] || null,
        return_date:    travelDates?.split(" - ")[1] || null,
        duration:       duration || cruiseData.Duration || cruiseData.duration || (nights ? `${nights} Nights` : null),
        duration_text:  duration || cruiseData.Duration || cruiseData.duration || (nights ? `${nights} Nights` : null),
        session_key:    cruiseData.sessionKey  || null,
        adults_count:   travelers.filter(t => parseInt(t.age, 10) >= 18).length,
        children_count: travelers.filter(t => parseInt(t.age, 10) < 18).length,
        travelers:      travelers.map((t, i) => ({
          full_name:      t.full_name,
          age:            t.age,
          gender:         t.gender,
          passport_id_no: t.passport_id_no,
          // Contact + email are primary-only (see validateOneTraveler)
          contact_number: i === 0 ? t.contact_number : null,
          email_id:       i === 0 ? t.email_id : null,
          passenger_type: parseInt(t.age, 10) < 18 ? "Child" : "Adult",
          is_primary:     t.is_primary,
        })),
      }}
      travelerData={{
        name:     travelers[0]?.full_name,
        age:      travelers[0]?.age,
        passport: travelers[0]?.passport_id_no,
        contact:  travelers[0]?.contact_number,
        email:    travelers[0]?.email_id,
        passengers: guestCount,
      }}
      cruiseName={dispCruise}
      image={cruiseImage}
      destination={destination}
      nights={nights}
      duration={duration}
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
      onClose={handleClose}
      onBack={() => setPhase(4)}
      countdown={countdownMs}
      onPaymentSuccess={() => setPhase(8)}
      onSeatConflict={() => { inventory.refresh(); askForSeats(); }}
      showStepIndicator
    />
  );

  return null;
}
