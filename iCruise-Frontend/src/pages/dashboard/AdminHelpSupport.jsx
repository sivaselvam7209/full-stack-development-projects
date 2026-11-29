// src/pages/dashboard/AdminHelpSupport.jsx
import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation } from "react-router-dom";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import {
  Search,
  Eye,
  ChevronDown,
  TicketCheck,
  CircleCheck,
  TriangleAlert,
  MailCheck,
  Hourglass,
  X,
  Loader2,
  Pencil,
  Trash2,
  Plus,
  Send,
  ThumbsUp,
  HelpCircle,
  Laptop,
  Wrench,
} from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import icAction from "@/assets/ic_action.png";
import MobileSupportTicketCard from "@/components/mobile_screens/MobileSupportTicketCard";
import MobileFaqCard from "@/components/mobile_screens/MobileFaqCard";
import MobileAnnouncementCard from "@/components/mobile_screens/MobileAnnouncementCard";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const TICKET_SEARCH_FIELDS = [
  { kind: "Ticket", get: (t) => t.ticket_id },
  { kind: "User", get: (t) => t.user_name || t.customer_name },
];
const FAQ_SEARCH_FIELDS = [
  { kind: "Question", get: (f) => f.question },
];

const BASE = import.meta.env.VITE_API_BASE_URL || "";

async function apiRequest(path, { method = "GET", body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || "Request failed");
    err.response = { status: res.status, data };
    throw err;
  }
  return data;
}

// Readable message out of an apiRequest error. `detail` is a string for our own
// HTTPExceptions and a list for FastAPI validation errors; a 500 has no JSON body
// at all, so fall back to the caller's message.
function getErrorDetail(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail.map((d) => d?.msg).filter(Boolean).join(", ") || fallback;
  }
  return fallback;
}

// Screwdriver — lucide ships a Wrench but no screwdriver, so it's drawn here in
// the same line-art style (24x24 grid, 2px round strokes).
function ScrewdriverIcon({ size = 20, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <g transform="rotate(-40 12 12)">
        <rect x="8.5" y="2" width="7" height="7" rx="2" />
        <path d="M12 9v9" />
        <path d="M10.3 18h3.4L12 22z" />
      </g>
    </svg>
  );
}

// Laptop under maintenance, with a spanner and screwdriver — the announcement
// rules are a "platform maintenance" concern, so the popup wears that face.
function MaintenanceIllustration() {
  return (
    <div className="relative w-28 h-28 mx-auto mb-5">
      <div className="absolute inset-0 rounded-full bg-[#EAF1FE]" />
      <Laptop
        size={64}
        strokeWidth={1.6}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[#2563EB]"
      />
      <span className="animate-tool-pop absolute -right-1 bottom-0 w-11 h-11 rounded-full bg-white shadow-md ring-1 ring-[#E5EAF3] flex items-center justify-center">
        <Wrench size={20} className="text-[#F59E0B]" />
      </span>
      <span className="animate-tool-pop-late absolute -left-1 top-0 w-10 h-10 rounded-full bg-white shadow-md ring-1 ring-[#E5EAF3] flex items-center justify-center">
        <ScrewdriverIcon size={19} className="text-[#2563EB]" />
      </span>
    </div>
  );
}

// Shown only when the admin actually tries to activate a second announcement —
// publishing one as Active, or hitting "Set Active" on another row.
function activeAnnouncementAlert(active) {
  return {
    title: "Another announcement is already Active",
    message: `${active.announcement_id} ("${active.title}") is currently Active. Only one announcement can be Active at a time — set it Inactive first, then activate this one.`,
  };
}

// --- FOCUS TRAP HOOK ---
function useFocusTrap(active, containerRef) {
  useEffect(() => {
    if (!active || !containerRef.current) return;
    const container = containerRef.current;
    const focusableSelector =
      'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

    const getFocusable = () =>
      Array.from(container.querySelectorAll(focusableSelector)).filter(
        (el) => el.offsetParent !== null
      );

    const handleKeyDown = (e) => {
      if (e.key !== "Tab") return;
      const items = getFocusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    container.addEventListener("keydown", handleKeyDown);
    return () => container.removeEventListener("keydown", handleKeyDown);
  }, [active, containerRef]);
}

// --- INITIAL CONTAINER FOCUS HOOK ---
function useInitialContainerFocus(active, containerRef) {
  useEffect(() => {
    if (!active || !containerRef.current) return;
    const t = setTimeout(() => containerRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [active, containerRef]);
}

// Status colors
const statusColors = {
  open: { bg: "bg-[#DFFFF4]", text: "text-[#10B981]" },
  pending: { bg: "bg-[#FFEDD5]", text: "text-[#EA580C]" },
  resolved: { bg: "bg-[#E3F2FD]", text: "text-[#1565C0]" },
};

// No Escalate step any more: a ticket escalated earlier still needs action, so
// it's shown, counted and filtered as Pending.
const adminStatus = (status) => (status === "escalated" ? "pending" : status || "open");

// Pending = an admin is working on it / waiting on something (still open for action)
const STATUS_OPTIONS = ["All", "open", "pending", "resolved"];

// Allowed characters for FAQ/announcement text + search: letters (any language),
// numbers, currency symbols (\p{Sc}), spaces, and _ - ? & % $ ( ) @ / \ [ ] plus
// common sentence punctuation. Numbers, letters, and letter+number mixes are fine.
// Typographic punctuation is included too — Word, Teams and phone keyboards
// autocorrect ' to ’ and - to —, so blocking those rejects normal wording like
// "I didn't receive my e-ticket — what should I do?".
const SMART_PUNCTUATION = "‐-―‘’‚‛“”„′″…";
const ALLOWED_TEXT = new RegExp(
  `^[\\p{L}\\p{N}\\p{Sc}\\s_\\-?&%$()@/\\\\[\\].,'"!:;#+=*${SMART_PUNCTUATION}]*$`,
  "u"
);
const ALLOWED_MSG = "Only letters, numbers, currency and _ - ? & % $ ( ) @ / \\ [ ] symbols are allowed.";

// Real-time validator: required, allowed characters, and a min/max length.
// Above max is allowed to be typed but flagged with an error.
const validateText = (val, min, max, label) => {
  const v = val || "";
  if (!v.trim()) return `${label} is required.`;
  if (!ALLOWED_TEXT.test(v)) return `${label}: ${ALLOWED_MSG}`;
  const len = v.trim().length;
  if (len < min) return `${label} must be at least ${min} characters.`;
  if (len > max) return `${label} cannot exceed ${max} characters (currently ${len}).`;
  return "";
};

// Input / textarea that underlines every misspelled word in red, the way Word
// and Teams do. A mirror layer sits exactly under the field rendering the same
// text invisibly; only the wavy underlines show through, and the real field is
// transparent on top so the caret and selection behave normally.
function SpellMarkedField({
  multiline = false,
  value,
  hits = [],
  wrapperClassName = "",
  fieldClassName = "",
  onChange,
  ...fieldProps
}) {
  const mirrorRef = useRef(null);
  const fieldRef = useRef(null);
  // The misspelling the caret is currently sitting in, if any.
  const [activeHit, setActiveHit] = useState(null);

  const syncScroll = () => {
    if (!mirrorRef.current || !fieldRef.current) return;
    mirrorRef.current.scrollTop = fieldRef.current.scrollTop;
    mirrorRef.current.scrollLeft = fieldRef.current.scrollLeft;
  };

  // Move the cursor into a flagged word -> offer its correction.
  const trackCaret = (e) => {
    const caret = e.target.selectionStart;
    if (caret == null) return;
    const hit = hits.find(
      (h) => h.suggestion && caret >= h.index && caret <= h.index + h.length
    );
    setActiveHit(hit || null);
  };

  // Keep the original word's capitalisation when replacing it.
  const matchCase = (word, replacement) =>
    word && word[0] === word[0].toUpperCase()
      ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
      : replacement;

  const applySuggestion = () => {
    if (!activeHit?.suggestion) return;
    const text = value || "";
    const fixed = matchCase(activeHit.word, activeHit.suggestion);
    const next = text.slice(0, activeHit.index) + fixed + text.slice(activeHit.index + activeHit.length);
    onChange?.({ target: { value: next } });
    setActiveHit(null);
    // Put the caret just after the corrected word.
    const caret = activeHit.index + fixed.length;
    requestAnimationFrame(() => {
      fieldRef.current?.focus();
      fieldRef.current?.setSelectionRange?.(caret, caret);
    });
  };

  // Split the text into plain runs and misspelled runs.
  const text = value || "";
  const segments = [];
  let cursor = 0;
  [...hits]
    .filter((h) => h.index >= 0 && h.length > 0)
    .sort((a, b) => a.index - b.index)
    .forEach((h, i) => {
      if (h.index < cursor) return; // overlapping match — keep the first
      if (h.index > cursor) segments.push({ text: text.slice(cursor, h.index), bad: false, key: `p${i}` });
      segments.push({ text: text.substr(h.index, h.length), bad: true, key: `b${i}` });
      cursor = h.index + h.length;
    });
  segments.push({ text: text.slice(cursor), bad: false, key: "tail" });

  const Field = multiline ? "textarea" : "input";
  // The mirror must lay out identically to the field or the underlines drift.
  const shared = `px-3 py-2.5 text-sm leading-normal ${
    multiline ? "whitespace-pre-wrap break-words" : "whitespace-pre"
  }`;

  return (
    <div className={`relative ${wrapperClassName}`}>
      <div className="relative overflow-hidden h-full rounded-lg">
        <div
          ref={mirrorRef}
          aria-hidden="true"
          className={`absolute inset-0 overflow-hidden pointer-events-none text-transparent ${shared}`}
        >
          {segments.map((s) =>
            s.bad ? (
              <span key={s.key} className="spell-mark">{s.text}</span>
            ) : (
              <span key={s.key}>{s.text}</span>
            )
          )}
        </div>
        <Field
          ref={fieldRef}
          value={value}
          onChange={onChange}
          onScroll={syncScroll}
          onSelect={trackCaret}
          onClick={trackCaret}
          onKeyUp={trackCaret}
          onBlur={() => setActiveHit(null)}
          spellCheck="true"
          lang="en"
          className={`relative w-full bg-transparent border-none outline-none ${shared} ${fieldClassName}`}
          {...fieldProps}
        />
      </div>

      {/* Cursor is inside a flagged word — offer the correction */}
      {activeHit && (
        <div
          // mousedown would blur the field before the click lands
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full mt-1 z-30 flex items-center gap-2 bg-white border border-gray-200 shadow-lg rounded-lg px-3 py-2"
        >
          <span className="text-xs text-gray-500">
            <span className="line-through">{activeHit.word}</span> — did you mean
          </span>
          <button
            type="button"
            onClick={applySuggestion}
            title="Click to replace"
            className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
          >
            {matchCase(activeHit.word, activeHit.suggestion)}
          </button>
          <button
            type="button"
            onClick={() => setActiveHit(null)}
            aria-label="Dismiss suggestion"
            className="text-gray-400 hover:text-gray-700 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

// --- SPELLING CHECK ----------------------------------------------------------
// Online dictionary (LanguageTool-compatible). Set VITE_SPELLCHECK_API_URL in
// .env — e.g. https://api.languagetool.org/v2/check, or your own self-hosted
// instance. When it isn't set (or the service is unreachable) the offline word
// list below is used instead, so the field never goes unchecked.
const SPELLCHECK_API = import.meta.env.VITE_SPELLCHECK_API_URL || "";
const SPELLCHECK_LANG = import.meta.env.VITE_SPELLCHECK_LANG || "en-US";

// Brand, product and place names the dictionary doesn't know — never flagged.
const SPELL_IGNORE = new Set([
  "icruise", "cruise", "cruises", "eticket", "etickets", "faq", "faqs", "otp",
  "egypt", "egyptian", "nile", "aswan", "luxor", "cairo", "giza", "felucca",
  "dahabiya", "stripe", "razorpay", "whatsapp", "seshat", "smarttrip", "stackly",
]);

// A token is skipped when it's an allowlisted name, has an inner capital
// (iCruise, eTicket — brand casing), or contains digits (BK-2026-123456).
const skipSpellWord = (word) => {
  const w = (word || "").trim();
  if (!w) return true;
  if (SPELL_IGNORE.has(w.toLowerCase())) return true;
  if (/\d/.test(w)) return true;
  if (/.[A-Z]/.test(w)) return true;
  return false;
};

// Every misspelling the service reports: [{ word, suggestion, index, length }]
async function checkSpellingOnline(text) {
  if (!SPELLCHECK_API || !(text || "").trim()) return [];
  const body = new URLSearchParams({ text, language: SPELLCHECK_LANG });
  const res = await fetch(SPELLCHECK_API, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`Spellcheck failed (${res.status})`);
  const data = await res.json();
  return (data.matches || [])
    .filter((m) => m.rule?.issueType === "misspelling" || m.rule?.category?.id === "TYPOS")
    .map((m) => ({
      word: text.substr(m.offset, m.length),
      suggestion: m.replacements?.[0]?.value || "",
      index: m.offset,
      length: m.length,
    }))
    .filter((h) => !skipSpellWord(h.word));
}

// Offline fallback: words that show up in FAQ / support copy. A typed word is
// only flagged when it is NOT in this list but sits 1–2 edits away from one of
// them, so anything unrelated (names, references, product words) stays quiet.
const SPELL_DICTIONARY = [
  "maintenance", "scheduled", "schedule", "cancellation", "cancelled", "cancel",
  "booking", "bookings", "refund", "refunds", "refunded", "payment", "payments",
  "itinerary", "accommodation", "passenger", "passengers", "reservation",
  "confirmation", "confirmed", "available", "availability", "unavailable",
  "discount", "commission", "support", "ticket", "tickets", "transaction",
  "currency", "receipt", "voucher", "departure", "arrival", "cabin", "cruise",
  "traveler", "traveller", "partner", "dashboard", "notification", "announcement",
  "question", "answer", "category", "address", "email", "mobile", "number",
  "process", "processing", "processed", "successful", "successfully", "required",
  "contact", "customer", "service", "information", "document", "verification",
  "verify", "security", "password", "account", "profile", "upgrade", "luggage",
  "baggage", "insurance", "restaurant", "entertainment", "excursion", "onboard",
  "embarkation", "wheelchair", "accessible", "vegetarian", "allergy", "deposit",
  "balance", "invoice", "complaint", "feedback", "immediately", "temporarily",
  "permanently", "approximately", "guarantee", "recommend", "receive", "received",
  "separate", "definitely", "occurred", "necessary", "business", "calendar",
  "platform", "website", "application", "reschedule", "rescheduled", "amount",
  "charges", "additional", "please", "before", "after", "during", "between",
  "minimum", "maximum", "including", "excluded", "policy", "policies", "reason",
  // Everyday words that were close enough to the list above to be misflagged
  "current", "currently", "options", "option", "destination", "destinations",
  "various", "routes", "route", "ports", "port", "browse", "menu", "experience",
  "experiences", "focuses", "focus", "across", "should", "would", "could",
  "register", "registered", "resend", "receive", "choose", "chosen", "enter",
  "detail", "details", "select", "selected", "change", "changes", "update",
  "updated", "cabin", "cabins", "guest", "guests", "travel", "travelling",
  "arrive", "arrival", "depart", "onboard", "ashore", "package", "packages",
];
const SPELL_SET = new Set(SPELL_DICTIONARY);

const levenshtein = (a, b) => {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j];
      prev[j] = Math.min(
        prev[j] + 1,                                        // deletion
        prev[j - 1] + 1,                                    // insertion
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)          // substitution
      );
      diagonal = temp;
    }
  }
  return prev[b.length];
};

// A plural / past-tense form of a known word counts as correctly spelled.
const isKnownWord = (w) => {
  if (SPELL_SET.has(w)) return true;
  const stems = [
    w.replace(/s$/, ""), w.replace(/es$/, ""),
    w.replace(/ed$/, ""), w.replace(/ed$/, "e"),
    w.replace(/ing$/, ""), w.replace(/ing$/, "e"),
  ];
  return stems.some((s) => s !== w && SPELL_SET.has(s));
};

// Offline check — every misspelling, with where it sits in the text so the
// field can underline each one.
const checkSpellingOffline = (text) => {
  const hits = [];
  const source = text || "";
  const re = /[A-Za-z]+/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const original = m[0];
    if (skipSpellWord(original)) continue;
    const w = original.toLowerCase();
    if (w.length < 5 || isKnownWord(w)) continue;
    // Only long words tolerate two edits. At 7 chars, two edits turns correct
    // words into false alarms ("current" is 2 edits from "currency").
    const maxDist = w.length >= 9 ? 2 : 1;
    let best = "";
    let bestDist = Infinity;
    for (const dict of SPELL_DICTIONARY) {
      if (Math.abs(dict.length - w.length) > maxDist) continue;
      const dist = levenshtein(w, dict);
      if (dist < bestDist) {
        bestDist = dist;
        best = dict;
      }
    }
    if (best && bestDist >= 1 && bestDist <= maxDist) {
      // Echo the word exactly as typed, so it's easy to spot in the field.
      hits.push({ word: original, suggestion: best, index: m.index, length: original.length });
    }
  }
  return hits;
};

// Names every word that looks wrong plus its correction, the way Word / Teams
// do — "Possible spelling error: Maintenance — check "Maintance"".
const spellingMessage = (hits) => {
  const list = hits || [];
  if (list.length === 0) return "";
  const cap = (s) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : "");
  if (list.length === 1) {
    const h = list[0];
    return `Possible spelling error: ${cap(h.suggestion) || h.word} — check "${h.word}"`;
  }
  const parts = list.map((h) => (h.suggestion ? `"${h.word}" → ${cap(h.suggestion)}` : `"${h.word}"`));
  return `Possible spelling errors (${list.length}): ${parts.join(", ")}`;
};

// Online first, offline as the safety net. Always returns an array of hits.
const runSpellCheck = async (text) => {
  try {
    const online = await checkSpellingOnline(text);
    if (SPELLCHECK_API) return online;
  } catch {
    /* service down / rate-limited — fall through to the offline list */
  }
  return checkSpellingOffline(text);
};

// Resolving a ticket: a note on what was done (it goes into the traveler's
// email) and the type of resolution — checked as the admin types, in calm words
const RESOLUTION_NOTES_MIN = 10;
const RESOLUTION_NOTES_MAX = 1000;

// Letters, numbers, spaces and these marks only (same rules on the server —
// partner_support_service.resolution_note_problem)
const NOTE_MARKS = `, . & " ' -`;
const NOTE_ALLOWED = /^[A-Za-z0-9\s,.&"'-]+$/;
// Typing runs that aren't words: the alphabet (4+ in a row, or a whole word
// like "abc" / "zyx") and keyboard rows ("asdf", "qwerty")
const ALPHABET = "abcdefghijklmnopqrstuvwxyz";
const KEYBOARD_RUNS = ["qwer", "wertyu", "rtyuio", "uiop", "asdf", "sdfgh", "dfghj", "fghjk", "hjkl", "zxcv", "xcvbn", "cvbnm"];
const REAL_RUN_WORDS = new Set(["fed"]);

const isAlphabetRun = (w) => {
  const forward = ALPHABET.includes(w);
  const backward = ALPHABET.split("").reverse().join("").includes(w);
  return forward || backward;
};

function hasTypingRun(word) {
  if (word.length >= 3 && !REAL_RUN_WORDS.has(word) && isAlphabetRun(word)) return true;
  for (let i = 0; i + 4 <= word.length; i += 1) {
    if (isAlphabetRun(word.slice(i, i + 4))) return true;
  }
  return KEYBOARD_RUNS.some((run) => word.includes(run) || word.includes(run.split("").reverse().join("")));
}

// What's wrong with a resolution note, or "" — `now`: shown while typing
// (a mark or a made-up word), the rest once the field is left or Resolve is pressed
function resolutionNoteProblem(raw) {
  const notes = (raw || "").trim();
  if (!notes) {
    return { message: "Please add a short note on how this was resolved — it's included in the email to the traveler." };
  }
  if (!NOTE_ALLOWED.test(notes)) {
    const marks = [...new Set(notes.replace(/[A-Za-z0-9\s,.&"'-]/g, ""))].slice(0, 8).join(" ");
    return { now: true, message: `Please leave out ${marks} — the note can use letters, numbers, spaces and ${NOTE_MARKS}` };
  }
  if (!/[A-Za-z]/.test(notes)) {
    return { now: true, message: "Please describe what was done in words — numbers and marks alone aren't enough." };
  }
  if (/([A-Za-z])\1\1/i.test(notes)) {
    return { now: true, message: "Please avoid repeating the same letter three times in a row (like \"aaa\")." };
  }
  if (/([,&"'-])\1\1/.test(notes) || /\.{4,}/.test(notes)) {
    return { now: true, message: "Please avoid repeating the same mark over and over." };
  }
  if (/\b([A-Za-z]+)(\s+\1\b){2,}/i.test(notes)) {
    return { now: true, message: "Please avoid repeating the same word again and again." };
  }
  const words = notes.toLowerCase().match(/[a-z]+/g) || [];
  for (const word of words) {
    if (/([a-z]{2,})\1\1/.test(word)) {
      return { now: true, message: `"${word}" repeats the same letters — please write the note in real words.` };
    }
    if (hasTypingRun(word)) {
      return { now: true, message: `"${word}" looks like a typing sequence — please write the note in real words.` };
    }
    if (word.length >= 5 && !/[aeiouy]/.test(word)) {
      return { now: true, message: `"${word}" doesn't look like a real word — please check the spelling.` };
    }
  }
  if (notes.length < RESOLUTION_NOTES_MIN) {
    return { message: `Could you add a little more detail? At least ${RESOLUTION_NOTES_MIN} characters helps the traveler understand what was done.` };
  }
  if (notes.length > RESOLUTION_NOTES_MAX) {
    return { now: true, message: `That's a little long — please keep the note within ${RESOLUTION_NOTES_MAX.toLocaleString()} characters.` };
  }
  return null;
}

function resolveFormErrors(form) {
  const errors = {};
  const noteProblem = resolutionNoteProblem(form.resolution_notes);
  if (noteProblem) {
    errors.notes = noteProblem.message;
    errors.notesNow = Boolean(noteProblem.now);
  }
  if (!form.resolution_type) errors.type = "Please choose the type of resolution.";
  return errors;
}

export default function AdminHelpSupport() {
  const location = useLocation();
  const [openSidebar, setOpenSidebar] = useState(false);
  const [, setShowSmartTrip] = useState(false);

  // Scroll to a section when arriving from the Topbar search (state.scrollTo)
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
    return () => clearTimeout(t);
  }, [location.state]);

  // State
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({
    open: 0,
    resolved: 0,
    pending: 0,
  });
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [viewTicket, setViewTicket] = useState(null);
  const [modalState, setModalState] = useState("view");
  const [pendingNote, setPendingNote] = useState(""); // optional note to the traveler
  const [submitting, setSubmitting] = useState(false);
  // Resolving always emails the traveler (no notify options)
  const [resolveForm, setResolveForm] = useState({
    resolution_notes: "",
    resolution_type: "",
  });
  // Which resolve fields to check yet (touched, or a resolve was tried), and
  // why a resolve didn't go through
  const [resolveCheck, setResolveCheck] = useState({ notes: false, type: false, submitted: false });
  const [resolveApiError, setResolveApiError] = useState("");
  const resolveErrors = resolveFormErrors(resolveForm);
  const resolveErrorFor = (field) => (
    resolveCheck.submitted || resolveCheck[field] || (field === "notes" && resolveErrors.notesNow)
      ? resolveErrors[field] || "" : ""
  );
  const resolveNotesRef = useRef(null);
  // "Mail sent successfully to …" — shown for 5 seconds after a resolve
  const [mailToast, setMailToast] = useState(null);   // { ok, name, key }
  useEffect(() => {
    if (!mailToast) return undefined;
    const timer = setTimeout(() => setMailToast(null), 5000);
    return () => clearTimeout(timer);
  }, [mailToast]);

  // --- FAQ MANAGEMENT STATE ---
  const [faqs, setFaqs] = useState([]);
  const [faqLoading, setFaqLoading] = useState(true);
  const [faqError, setFaqError] = useState(null);
  const [faqModal, setFaqModal] = useState(null);
  const [selectedFaq, setSelectedFaq] = useState(null);
  const [faqForm, setFaqForm] = useState({
    category: "Booking",
    question: "",
    answer: "",
    status: "Active",
  });
  const [faqSubmitting, setFaqSubmitting] = useState(false);
  const [faqSuccessMode, setFaqSuccessMode] = useState("created");
  // Dedicated "Search By Question" box (letters only) for the FAQ table.
  const [faqSearch, setFaqSearch] = useState("");
  const [faqSearchError, setFaqSearchError] = useState("");

  // --- ANNOUNCEMENTS STATE ---
  const [announcements, setAnnouncements] = useState([]);
  const [annLoading, setAnnLoading] = useState(true);
  const [annForm, setAnnForm] = useState({ title: "", message: "", status: "Active" });
  const [annSubmitting, setAnnSubmitting] = useState(false);

  // Real-time field validation errors
  const [faqQErr, setFaqQErr] = useState("");
  const [faqAErr, setFaqAErr] = useState("");
  // Non-blocking spelling hints for the FAQ Title / Answer fields.
  const [faqQHits, setFaqQHits] = useState([]);
  const [faqAHits, setFaqAHits] = useState([]);
  const faqQSpell = spellingMessage(faqQHits);
  const faqASpell = spellingMessage(faqAHits);
  // { title, message, hint } -> animated FAQ error popup (replaces browser alert)
  const [faqAlert, setFaqAlert] = useState(null);
  const [annTitleErr, setAnnTitleErr] = useState("");
  const [annMsgErr, setAnnMsgErr] = useState("");
  // Same non-blocking spelling hints on the announcement fields.
  const [annTitleHits, setAnnTitleHits] = useState([]);
  const [annMsgHits, setAnnMsgHits] = useState([]);
  const annTitleSpell = spellingMessage(annTitleHits);
  const annMsgSpell = spellingMessage(annMsgHits);

  // Announcement delete confirm + success popup
  const [annDeleteTarget, setAnnDeleteTarget] = useState(null); // announcement pending delete
  const [annDeletedName, setAnnDeletedName] = useState(null);   // shows the success popup
  const [annDeleteBlocked, setAnnDeleteBlocked] = useState(null); // Active announcement blocked from delete
  const [annAlert, setAnnAlert] = useState(null); // { title, message } -> animated error popup

  // Only one announcement may be Active at a time — everything else can only be
  // created / kept in Inactive mode until this one is switched off.
  const activeAnnouncement = announcements.find(
    (a) => (a.status || "").toLowerCase() === "active"
  );

  // Spell-check the FAQ Title / Answer while the admin types. Debounced so the
  // online dictionary is called once the typing pauses, not on every keystroke.
  const faqFormOpen = faqModal === "add" || faqModal === "edit";

  useEffect(() => {
    if (!faqFormOpen) return;
    let stale = false;
    const t = setTimeout(async () => {
      const msg = await runSpellCheck(faqForm.question);
      if (!stale) setFaqQHits(msg);
    }, 500);
    return () => { stale = true; clearTimeout(t); };
  }, [faqForm.question, faqFormOpen]);

  useEffect(() => {
    if (!faqFormOpen) return;
    let stale = false;
    const t = setTimeout(async () => {
      const msg = await runSpellCheck(faqForm.answer);
      if (!stale) setFaqAHits(msg);
    }, 500);
    return () => { stale = true; clearTimeout(t); };
  }, [faqForm.answer, faqFormOpen]);

  // Same debounced check for the announcement Title / Message.
  useEffect(() => {
    let stale = false;
    const t = setTimeout(async () => {
      const msg = await runSpellCheck(annForm.title);
      if (!stale) setAnnTitleHits(msg);
    }, 500);
    return () => { stale = true; clearTimeout(t); };
  }, [annForm.title]);

  useEffect(() => {
    let stale = false;
    const t = setTimeout(async () => {
      const msg = await runSpellCheck(annForm.message);
      if (!stale) setAnnMsgHits(msg);
    }, 500);
    return () => { stale = true; clearTimeout(t); };
  }, [annForm.message]);

  // Esc closes the announcement / FAQ error popups.
  useEffect(() => {
    if (!annAlert && !faqAlert) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      setAnnAlert(null);
      setFaqAlert(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [annAlert, faqAlert]);

  const FAQ_CATEGORIES = [
    "Booking",
    "Payment",
    "Refund Query",
    "Account Issue",
    "E-ticket",
    "Other",
  ];

  // --- FOCUS TRAP REFS ---
  const ticketModalRef = useRef(null);
  const faqFormModalRef = useRef(null);
  const faqViewModalRef = useRef(null);
  const faqDeleteModalRef = useRef(null);
  const faqSuccessModalRef = useRef(null);

  const isFaqFormOpen = faqModal === "add" || faqModal === "edit";

  // Apply focus traps
  useFocusTrap(!!viewTicket, ticketModalRef);
  useFocusTrap(isFaqFormOpen, faqFormModalRef);
  useFocusTrap(faqModal === "view", faqViewModalRef);
  useFocusTrap(faqModal === "delete", faqDeleteModalRef);
  useFocusTrap(faqModal === "success", faqSuccessModalRef);

  // Initial container focus
  useInitialContainerFocus(!!viewTicket, ticketModalRef);
  useInitialContainerFocus(isFaqFormOpen, faqFormModalRef);
  useInitialContainerFocus(faqModal === "view", faqViewModalRef);
  useInitialContainerFocus(faqModal === "delete", faqDeleteModalRef);
  useInitialContainerFocus(faqModal === "success", faqSuccessModalRef);

  const closeFaqModal = () => {
    setFaqModal(null);
    setSelectedFaq(null);
    setFaqQHits([]);
    setFaqAHits([]);
    setFaqForm({
      category: "Booking",
      question: "",
      answer: "",
      status: "Active",
    });
  };

  // --- HELPERS ---
  const getDisplayName = (ticket) =>
    ticket.user_name || ticket.customer_name || ticket.user || "Unknown User";

  const getStatusDisplay = (status) => {
    const map = {
      open: "Open",
      pending: "Pending",
      resolved: "Resolved",
    };
    return map[status] || status || "Open";
  };

  // Resolved/closed tickets are done — no further action is possible on them.
  const isTicketClosed = (status) =>
    ["resolved", "closed"].includes((status || "").toLowerCase());

  const closeModal = () => {
    setViewTicket(null);
    setModalState("view");
    setPendingNote("");
    setResolveForm({
      resolution_notes: "",
      resolution_type: "",
    });
    setResolveCheck({ notes: false, type: false, submitted: false });
    setResolveApiError("");
  };

  // --- API CALLS ---
  const fetchDashboard = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiRequest("/admin/support/dashboard");
      if (data) {
        setTickets(data.recent_tickets || []);
        setStats({
          open: data.open_tickets || 0,
          resolved: data.resolved_tickets || 0,
          pending: (data.pending_tickets || 0) + (data.escalated_tickets || 0),
        });
      }
    } catch (err) {
      console.error("Failed to fetch dashboard:", err);
      setError(err.response?.data?.detail || "Failed to load support tickets.");
      setTickets([]);
      setStats({ open: 0, resolved: 0, pending: 0 });
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchFilteredTickets = useCallback(
    async (statusFilter, searchKeyword) => {
      try {
        if (searchKeyword) {
          return await apiRequest(
            `/admin/support/tickets/search?keyword=${encodeURIComponent(
              searchKeyword
            )}`
          );
        }
        // "Pending" also covers tickets escalated earlier (see adminStatus), so
        // fetch them all and let the list filter narrow it down.
        const qs =
          statusFilter && statusFilter !== "All" && statusFilter !== "pending"
            ? `?status=${encodeURIComponent(statusFilter)}`
            : "";
        return await apiRequest(`/admin/support/tickets${qs}`);
      } catch (err) {
        console.error("Failed to fetch filtered tickets:", err);
        return [];
      }
    },
    []
  );

  const fetchTicketDetail = useCallback(async (ticketId) => {
    return apiRequest(`/admin/support/tickets/${ticketId}`);
  }, []);

  const markPendingApi = useCallback(async (ticketId, note) => {
    return apiRequest("/admin/support/tickets/pending", {
      method: "PUT",
      body: { ticket_id: ticketId, note: note?.trim() || null },
    });
  }, []);

  const resolveTicketApi = useCallback(async (ticketId, formData) => {
    return apiRequest("/admin/support/tickets/resolve", {
      method: "PUT",
      body: {
        ticket_id: ticketId,
        resolution_notes: formData.resolution_notes,
        resolution_type: formData.resolution_type,
      },
    });
  }, []);

  // --- FAQ API CALLS ---
  const fetchFaqs = useCallback(async (keyword) => {
    try {
      setFaqLoading(true);
      setFaqError(null);
      const data = keyword
        ? await apiRequest(
            `/admin/support/faqs/search?keyword=${encodeURIComponent(keyword)}`
          )
        : await apiRequest("/admin/support/faqs");
      setFaqs(data?.faqs || []);
    } catch (err) {
      console.error("Failed to fetch FAQs:", err);
      setFaqError(err.response?.data?.detail || "Failed to load FAQs.");
      setFaqs([]);
    } finally {
      setFaqLoading(false);
    }
  }, []);

  const fetchFaqDetail = useCallback(
    async (faqId) => apiRequest(`/admin/support/faqs/${faqId}`),
    []
  );

  const createFaqApi = useCallback(
    async (payload) =>
      apiRequest("/admin/support/faqs", { method: "POST", body: payload }),
    []
  );

  const updateFaqApi = useCallback(
    async (faqId, payload) =>
      apiRequest(`/admin/support/faqs/${faqId}`, {
        method: "PUT",
        body: payload,
      }),
    []
  );

  const deleteFaqApi = useCallback(
    async (faqId) =>
      apiRequest(`/admin/support/faqs/${faqId}`, { method: "DELETE" }),
    []
  );

  // Dedicated FAQ "Search By Question" box — real-time (debounced), and only
  // searches when the input is valid (letters/spaces only).
  const handleFaqSearchChange = (val) => {
    setFaqSearch(val);
    // Letters, numbers, currency symbols and the common symbols are allowed;
    // anything else raises a validation error but is still shown in the box.
    if (val && !ALLOWED_TEXT.test(val)) {
      setFaqSearchError(ALLOWED_MSG);
    } else {
      setFaqSearchError("");
    }
  };

  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      // Skip the search while the input is invalid; keep showing current results.
      // Backend search is case-insensitive + partial, so "booking" == "BOOKING"
      // and a full question or a fragment ("bookin") both match.
      if (faqSearch && !ALLOWED_TEXT.test(faqSearch)) return;
      fetchFaqs(faqSearch.trim());
    }, 400);
    return () => clearTimeout(debounceTimer);
  }, [faqSearch, fetchFaqs]);

  const openAddFaq = () => {
    setFaqForm({
      category: "Booking",
      question: "",
      answer: "",
      status: "Active",
    });
    setFaqQErr("");
    setFaqAErr("");
    setFaqQHits([]);
    setFaqAHits([]);
    setFaqModal("add");
  };

  const openViewFaq = async (faq) => {
    try {
      const detail = await fetchFaqDetail(faq.faq_id);
      setSelectedFaq(detail);
      setFaqModal("view");
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to load FAQ.");
    }
  };

  const openEditFaq = async (faq) => {
    try {
      const detail = await fetchFaqDetail(faq.faq_id);
      setSelectedFaq(detail);
      setFaqForm({
        category: detail.category || "Booking",
        question: detail.question || "",
        answer: detail.answer || "",
        status: detail.status || "Active",
      });
      setFaqQErr(validateText(detail.question || "", 5, 100, "Question"));
      setFaqAErr(validateText(detail.answer || "", 5, 250, "Answer"));
      // The debounced effects re-check once the modal is open; clear stale hints.
      setFaqQHits([]);
      setFaqAHits([]);
      setFaqModal("edit");
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to load FAQ.");
    }
  };

  const openDeleteFaq = (faq) => {
    setSelectedFaq(faq);
    setFaqModal("delete");
  };

  // Turn a failed create/update into an explained popup. A duplicate gets its
  // own wording plus a red Title field, since that's the field to change.
  const raiseFaqError = (err, fallback) => {
    const detail = getErrorDetail(err, fallback);
    if (detail === "Duplicate FAQ not allowed") {
      setFaqQErr(detail);
      setFaqAlert({
        title: "This question already exists",
        message:
          "Another FAQ already asks this same question, so it can't be added twice — travelers would see two different answers to the same thing.",
        hint: "Reword the Title, or close this and edit the existing FAQ instead.",
      });
      return;
    }
    setFaqAlert({ title: "Couldn't save the FAQ", message: detail });
  };

  const handlePublishFaq = async () => {
    const qe = validateText(faqForm.question, 5, 100, "Question");
    const ae = validateText(faqForm.answer, 5, 250, "Answer");
    setFaqQErr(qe);
    setFaqAErr(ae);
    if (qe || ae) return;
    try {
      setFaqSubmitting(true);
      await createFaqApi(faqForm);
      setFaqSuccessMode("created");
      setFaqModal("success");
      await fetchFaqs(faqSearch.trim());
    } catch (err) {
      raiseFaqError(err, "Failed to create FAQ.");
    } finally {
      setFaqSubmitting(false);
    }
  };

  const handleUpdateFaqSubmit = async () => {
    if (!selectedFaq) return;
    const qe = validateText(faqForm.question, 5, 100, "Question");
    const ae = validateText(faqForm.answer, 5, 250, "Answer");
    setFaqQErr(qe);
    setFaqAErr(ae);
    if (qe || ae) return;
    try {
      setFaqSubmitting(true);
      await updateFaqApi(selectedFaq.faq_id, faqForm);
      setFaqSuccessMode("updated");
      setFaqModal("success");
      await fetchFaqs(faqSearch.trim());
    } catch (err) {
      raiseFaqError(err, "Failed to update FAQ.");
    } finally {
      setFaqSubmitting(false);
    }
  };

  const handleDeleteFaqConfirm = async () => {
    if (!selectedFaq) return;
    try {
      setFaqSubmitting(true);
      await deleteFaqApi(selectedFaq.faq_id);
      setFaqSuccessMode("deleted");
      setFaqModal("success");
      await fetchFaqs(faqSearch.trim());
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to delete FAQ.");
    } finally {
      setFaqSubmitting(false);
    }
  };

  // --- ANNOUNCEMENTS API ---
  const fetchAnnouncements = useCallback(async () => {
    try {
      setAnnLoading(true);
      const data = await apiRequest("/admin/support/announcements");
      setAnnouncements(data?.announcements || []);
    } catch (err) {
      console.error("Failed to fetch announcements:", err);
      setAnnouncements([]);
    } finally {
      setAnnLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const handlePublishAnnouncement = async () => {
    const te = validateText(annForm.title, 5, 100, "Title");
    const me = validateText(annForm.message, 5, 250, "Message");
    setAnnTitleErr(te);
    setAnnMsgErr(me);
    if (te || me) return;

    // Only one announcement may be Active — flag it here, at publish time.
    if (annForm.status === "Active" && activeAnnouncement) {
      setAnnAlert(activeAnnouncementAlert(activeAnnouncement));
      return;
    }

    try {
      setAnnSubmitting(true);
      await apiRequest("/admin/support/announcements", {
        method: "POST",
        body: {
          title: annForm.title.trim(),
          message: annForm.message.trim(),
          status: annForm.status,
        },
      });
      setAnnForm({ title: "", message: "", status: "Active" });
      await fetchAnnouncements();
    } catch (err) {
      setAnnAlert({
        title: "Couldn't publish announcement",
        message: getErrorDetail(err, "Failed to publish announcement. Please try again."),
      });
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleToggleAnnouncement = async (ann) => {
    const nextStatus = ann.status === "Active" ? "Inactive" : "Active";

    // Activating a second announcement while one is already Active.
    if (nextStatus === "Active" && activeAnnouncement) {
      setAnnAlert(activeAnnouncementAlert(activeAnnouncement));
      return;
    }

    try {
      await apiRequest(`/admin/support/announcements/${ann.announcement_id}`, {
        method: "PUT",
        body: { status: nextStatus },
      });
      await fetchAnnouncements();
    } catch (err) {
      setAnnAlert({
        title:
          nextStatus === "Active"
            ? "Another announcement is already Active"
            : "Couldn't update announcement",
        message: getErrorDetail(err, "Failed to update announcement. Please try again."),
      });
    }
  };

  const handleDeleteAnnouncement = (ann) => {
    // An Active announcement can't be deleted — it must be set Inactive first.
    if ((ann.status || "").toLowerCase() === "active") {
      setAnnDeleteBlocked(ann);
      return;
    }
    setAnnDeleteTarget(ann);
  };

  const setInactiveFromBlocked = async () => {
    if (!annDeleteBlocked) return;
    await handleToggleAnnouncement(annDeleteBlocked); // Active -> Inactive
    setAnnDeleteBlocked(null);
  };

  const confirmDeleteAnnouncement = async () => {
    if (!annDeleteTarget) return;
    try {
      setAnnSubmitting(true);
      await apiRequest(`/admin/support/announcements/${annDeleteTarget.announcement_id}`, {
        method: "DELETE",
      });
      const name = annDeleteTarget.title;
      setAnnDeleteTarget(null);
      setAnnDeletedName(name);
      await fetchAnnouncements();
    } catch (err) {
      setAnnDeleteTarget(null);
      setAnnAlert({
        title: "Couldn't delete announcement",
        message: getErrorDetail(err, "Failed to delete announcement. Please try again."),
      });
    } finally {
      setAnnSubmitting(false);
    }
  };

  // --- EVENT HANDLERS ---
  useEffect(() => {
    const debounceTimer = setTimeout(async () => {
      if (search) {
        const results = await fetchFilteredTickets(selectedStatus, search);
        if (Array.isArray(results)) setTickets(results);
      } else if (selectedStatus !== "All") {
        const results = await fetchFilteredTickets(selectedStatus, "");
        if (Array.isArray(results)) setTickets(results);
      } else {
        await fetchDashboard();
      }
    }, 400);
    return () => clearTimeout(debounceTimer);
  }, [search, selectedStatus, fetchFilteredTickets, fetchDashboard]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleViewTicket = async (ticket) => {
    try {
      setLoading(true);
      const detail = await fetchTicketDetail(ticket.ticket_id);
      setViewTicket({
        ...ticket,
        ...detail,
        description:
          detail.issue ||
          ticket.issue ||
          ticket.description ||
          "No description provided.",
      });
      setModalState("view");
    } catch {
      setViewTicket({
        ...ticket,
        description:
          ticket.issue || ticket.description || "No description provided.",
      });
      setModalState("view");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const hl = new URLSearchParams(window.location.search).get("highlight");
    if (hl) {
      handleViewTicket({ ticket_id: hl });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleResolveSubmit = async () => {
    if (!viewTicket) return;
    setResolveApiError("");
    setResolveCheck((prev) => ({ ...prev, submitted: true }));
    const problems = resolveFormErrors(resolveForm);
    if (problems.notes || problems.type) {
      if (problems.notes) resolveNotesRef.current?.focus();
      return;
    }

    try {
      setSubmitting(true);
      const result = await resolveTicketApi(viewTicket.ticket_id, {
        ...resolveForm,
        resolution_notes: resolveForm.resolution_notes.trim(),
      });
      setViewTicket({
        ...viewTicket,
        ...result,
        status: "resolved",
        resolved_by: result.resolved_by || "Admin",
        resolved_at: result.resolved_at || new Date().toLocaleString(),
        notification_sent: result.notification_sent || "Sent to user",
      });
      setModalState("success");
      setMailToast({
        ok: result.email_sent !== false,
        name: result.traveler_name || viewTicket.user_name || viewTicket.customer_name || "the traveler",
        key: Date.now(),
      });
      await fetchDashboard();
    } catch (err) {
      setResolveApiError(getErrorDetail(err, "We couldn't resolve this ticket just now. Please try again in a moment."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPending = async () => {
    if (!viewTicket) return;
    try {
      setSubmitting(true);
      await markPendingApi(viewTicket.ticket_id, pendingNote);
      setViewTicket({ ...viewTicket, status: "pending" });
      setPendingNote("");
      setModalState("view");
      await fetchDashboard();
    } catch (err) {
      alert(err.response?.data?.detail || err.message || "Failed to mark the ticket as pending.");
    } finally {
      setSubmitting(false);
    }
  };

  const getFilteredTickets = () => {
    let filtered = [...tickets];
    if (selectedStatus !== "All")
      filtered = filtered.filter((t) => adminStatus(t.status) === selectedStatus);
    if (search) {
      const s = search.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.ticket_id?.toLowerCase().includes(s) ||
          t.user_name?.toLowerCase().includes(s) ||
          t.customer_name?.toLowerCase().includes(s)
      );
    }
    return filtered;
  };

  const filteredTickets = getFilteredTickets();
  const displayedTickets = showAll
    ? filteredTickets
    : filteredTickets.slice(0, 3);

  if (loading && tickets.length === 0) {
    return (
      <div className="flex min-h-screen bg-[#f7f9fa]">
        <div className="hidden lg:block bg-white">
          <Sidebar setShowSmartTrip={setShowSmartTrip} />
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Loader2 className="w-12 h-12 animate-spin text-[#2563EB] mx-auto mb-4" />
            <p className="text-gray-500">Loading support tickets...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#f7f9fa]">
      <div className="hidden lg:block bg-white">
        <Sidebar setShowSmartTrip={setShowSmartTrip} />
      </div>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setOpenSidebar(false)}
          />
          <div className="relative z-50">
            <Sidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0">
        <Topbar
          setOpenSidebar={setOpenSidebar}
          setShowSmartTrip={setShowSmartTrip}
        />

        <div className="p-4 md:p-6 space-y-6 mt-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-[#000000]">
              Help &amp; Support
            </h1>
            <button
              onClick={fetchDashboard}
              className="text-sm text-[#2563EB] hover:underline flex items-center gap-1 cursor-pointer"
              disabled={loading}
            >
              {loading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                "Refresh"
              )}
            </button>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg flex items-center justify-between">
              <span>{error}</span>
              <button
                onClick={fetchDashboard}
                className="text-red-700 underline hover:text-red-900 text-sm cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* Search + Filter */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center bg-white border border-gray-200 rounded-lg px-4 py-2.5 w-full sm:w-80 shadow-sm">
              <Search size={16} className="text-gray-400 shrink-0" />
              <SearchSuggest value={search} onChange={setSearch} rows={tickets} fields={TICKET_SEARCH_FIELDS} className="flex-1 min-w-0 ml-2">
                {(input) => (
                  <input
                    type="text"
                    aria-label="Search support tickets"
                    placeholder="Search by Ticket / User Name..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="outline-none w-full text-sm text-gray-600 placeholder-gray-400 bg-transparent"
                    {...input}
                  />
                )}
              </SearchSuggest>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-gray-600 font-medium">Status:</span>
              <div className="relative">
                <button
                  onClick={() => setDropdownOpen((p) => !p)}
                  className="flex items-center gap-2 bg-white border border-[#2563EB] rounded-lg px-4 py-2 text-sm text-[#2563EB] shadow-sm hover:bg-blue-50 transition-colors min-w-[170px] justify-between cursor-pointer"
                >
                  <span className="font-medium text-base">
                    {selectedStatus === "All"
                      ? "Select an option"
                      : getStatusDisplay(selectedStatus)}
                  </span>
                  <ChevronDown
                    size={20}
                    className={`transition-transform ${
                      dropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {dropdownOpen && (
                  <div className="absolute right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-30 min-w-[170px] py-1">
                    {STATUS_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        onClick={() => {
                          setSelectedStatus(opt);
                          setDropdownOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors cursor-pointer ${
                          selectedStatus === opt
                            ? "font-semibold text-[#2563EB]"
                            : "text-gray-700"
                        }`}
                      >
                        {opt === "All" ? "All" : getStatusDisplay(opt)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-[#E8F0FF] rounded-xl p-5 flex items-center gap-4">
              <div className="w-11 h-11 rounded-lg bg-[#2563EB] flex items-center justify-center shrink-0">
                <TicketCheck size={22} className="text-white" />
              </div>
              <div>
                <p className="text-xs text-[#5a6a7a] font-medium">
                  Open Tickets
                </p>
                <p className="text-3xl font-bold text-[#0131FF] leading-tight">
                  {stats.open}
                </p>
              </div>
            </div>
            <div className="bg-[#FFF1E6] rounded-xl p-5 flex items-center gap-4">
              <div className="w-11 h-11 rounded-lg bg-[#F97316] flex items-center justify-center shrink-0">
                <Hourglass size={22} className="text-white" />
              </div>
              <div>
                <p className="text-xs text-[#5a6a7a] font-medium">Pending</p>
                <p className="text-3xl font-bold text-[#EA580C] leading-tight">
                  {stats.pending}
                </p>
              </div>
            </div>
            <div className="col-span-2 lg:col-span-1 bg-[#DFFFF4] rounded-xl p-5 flex items-center gap-4">
              <div className="w-11 h-11 rounded-lg bg-[#10B981] flex items-center justify-center shrink-0">
                <CircleCheck size={22} className="text-white" />
              </div>
              <div>
                <p className="text-xs text-[#5a6a7a] font-medium">Resolved</p>
                <p className="text-3xl font-bold text-[#10B981] leading-tight">
                  {stats.resolved}
                </p>
              </div>
            </div>
          </div>

          {/* Tickets Table */}
          <div id="sec-support-requests" className="bg-white rounded-xl shadow-sm overflow-hidden scroll-mt-24">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="text-base font-semibold text-[#141414]">
                Support Requests
              </h2>
              <button
                onClick={() => setShowAll((p) => !p)}
                className="text-sm text-[#2563EB] font-medium hover:underline cursor-pointer"
              >
                {showAll ? "Show Less" : "View All"}
              </button>
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-[#F8F8F8]">
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Ticket ID
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      User
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Issue
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Status
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading && tickets.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-10">
                        <Loader2 className="w-8 h-8 animate-spin text-[#2563EB] mx-auto" />
                      </td>
                    </tr>
                  ) : displayedTickets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="text-center py-10 text-gray-400"
                      >
                        {search || selectedStatus !== "All"
                          ? "No tickets match your filters."
                          : "No support tickets found."}
                      </td>
                    </tr>
                  ) : (
                    displayedTickets.map((ticket) => {
                      const status = adminStatus(ticket.status);
                      const sc = statusColors[status] || statusColors.open;
                      const displayName = getDisplayName(ticket);
                      return (
                        <tr
                          key={ticket.ticket_id}
                          className="border-b border-gray-50 hover:bg-gray-50 transition-colors"
                        >
                          <td className="px-6 py-4 text-gray-700 font-medium">
                            <HighlightText text={ticket.ticket_id} query={search} />
                          </td>
                          <td className="px-6 py-4 text-gray-700">
                            <HighlightText text={displayName} query={search} />
                          </td>
                          <td className="px-6 py-4 text-gray-700">
                            {ticket.category || ticket.issue || "N/A"}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${sc.bg} ${sc.text}`}
                            >
                              {getStatusDisplay(status)}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <button
                              onClick={() => handleViewTicket(ticket)}
                              title="View Ticket"
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[#dce8ff] transition-colors cursor-pointer"
                              disabled={loading}
                            >
                              <img
                                src={icAction}
                                alt="View"
                                className="w-[15px] h-[15px]"
                              />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards — shown only below md */}
            <div className="block md:hidden p-4 space-y-3">
              {loading && tickets.length === 0 ? (
                <p className="text-center py-6 text-gray-400 text-sm">Loading tickets…</p>
              ) : displayedTickets.length === 0 ? (
                <p className="text-center py-6 text-gray-400 text-sm">
                  {search || selectedStatus !== "All" ? "No tickets match your filters." : "No support tickets found."}
                </p>
              ) : (
                displayedTickets.map((ticket) => (
                  <MobileSupportTicketCard
                    key={ticket.ticket_id}
                    ticket={{ ...ticket, status: adminStatus(ticket.status) }}
                    displayName={getDisplayName(ticket)}
                    statusLabel={getStatusDisplay(adminStatus(ticket.status))}
                    onView={handleViewTicket}
                    highlight={search}
                  />
                ))
              )}
            </div>
          </div>

          {/* --- FAQ Management (placed below the Support Requests table) --- */}
          <div id="sec-faqs" className="bg-white rounded-xl shadow-sm overflow-hidden scroll-mt-24">
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-100">
              <h2 className="text-base font-semibold text-[#141414]">
                FAQ Management
              </h2>
              <button
                onClick={openAddFaq}
                className="flex items-center justify-center gap-2 bg-[#2563EB] text-white px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus size={16} /> Add New FAQ
              </button>
            </div>

            {/* Search By Question (letters only, real-time) */}
            <div className="px-6 pt-4">
              <div
                className={`flex items-center bg-white border rounded-full px-4 py-2 w-full sm:w-80 shadow-sm ${
                  faqSearchError ? "border-red-400" : "border-gray-200"
                }`}
              >
                <Search size={16} className="text-gray-400 shrink-0" />
                <SearchSuggest value={faqSearch} onChange={handleFaqSearchChange} rows={faqs} fields={FAQ_SEARCH_FIELDS} className="flex-1 min-w-0 ml-2">
                  {(input) => (
                    <input
                      type="text"
                      aria-label="Search FAQs by question"
                      placeholder="Search By Question"
                      value={faqSearch}
                      onChange={(e) => handleFaqSearchChange(e.target.value)}
                      className="outline-none w-full text-sm text-gray-600 placeholder-gray-400 bg-transparent"
                      {...input}
                    />
                  )}
                </SearchSuggest>
              </div>
              {faqSearchError && (
                <p className="text-xs text-red-500 mt-1.5">{faqSearchError}</p>
              )}
            </div>

            {faqError && (
              <div className="mx-6 mt-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg flex items-center justify-between">
                <span>{faqError}</span>
                <button
                  onClick={() => fetchFaqs(faqSearch.trim())}
                  className="text-red-700 underline hover:text-red-900 text-sm cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-[#F8F8F8]">
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      FAQ ID
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Category
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Question
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Status
                    </th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {faqLoading && faqs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-10">
                        <Loader2 className="w-8 h-8 animate-spin text-[#2563EB] mx-auto" />
                      </td>
                    </tr>
                  ) : faqs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="text-center py-10 text-gray-400"
                      >
                        {faqSearch
                          ? "No FAQs match your search."
                          : "No FAQs found."}
                      </td>
                    </tr>
                  ) : (
                    faqs.map((faq) => (
                      <tr
                        key={faq.faq_id}
                        className="border-b border-gray-50 hover:bg-gray-50 transition-colors"
                      >
                        <td className="px-6 py-4 text-gray-700 font-medium">
                          {faq.faq_id}
                        </td>
                        <td className="px-6 py-4 text-gray-700">
                          {faq.category}
                        </td>
                        <td className="px-6 py-4 text-gray-700">
                          <HighlightText text={faq.question} query={faqSearch} />
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                              faq.status === "Active"
                                ? "bg-[#DFFFF4] text-[#10B981]"
                                : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {faq.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => openEditFaq(faq)}
                              title="Edit FAQ"
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[#dce8ff] transition-colors text-gray-500 hover:text-[#2563EB] cursor-pointer"
                            >
                              <FaRegEdit size={16} />
                            </button>
                            <button
                              onClick={() => openDeleteFaq(faq)}
                              title="Delete FAQ"
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-red-50 transition-colors text-red-500 cursor-pointer"
                            >
                              <Trash2 size={16} />
                            </button>
                            <button
                              onClick={() => openViewFaq(faq)}
                              title="View FAQ"
                              className="ml-auto mr-3 px-3 py-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 transition-colors text-xs font-semibold cursor-pointer"
                            >
                              View
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards — shown only below md */}
            <div className="block md:hidden p-4 space-y-0">
              {faqLoading && faqs.length === 0 ? (
                <div className="text-center py-10">
                  <Loader2 className="w-8 h-8 animate-spin text-[#2563EB] mx-auto" />
                </div>
              ) : faqs.length === 0 ? (
                <p className="text-center py-10 text-gray-400 text-sm">
                  {faqSearch ? "No FAQs match your search." : "No FAQs found."}
                </p>
              ) : (
                faqs.map((faq) => (
                  <MobileFaqCard
                    key={faq.faq_id}
                    faq={faq}
                    highlight={faqSearch}
                    onView={openViewFaq}
                    onEdit={openEditFaq}
                    onDelete={openDeleteFaq}
                  />
                ))
              )}
            </div>
          </div>

          {/* --- Announcements (placed below FAQ Management) --- */}
          <div id="sec-announcements" className="bg-white rounded-xl shadow-sm overflow-hidden scroll-mt-24">
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="text-base font-semibold text-[#141414]">
                Announcements
              </h2>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-[#000000] mb-1.5">
                  Title
                </label>
                <SpellMarkedField
                  type="text"
                  placeholder="e.g. Scheduled maintenance"
                  value={annForm.title}
                  hits={annTitleHits}
                  onChange={(e) => {
                    setAnnForm({ ...annForm, title: e.target.value });
                    setAnnTitleErr(validateText(e.target.value, 5, 100, "Title"));
                  }}
                  wrapperClassName={`w-full bg-[#F5F6F8] rounded-lg border ${
                    annTitleErr || annTitleHits.length ? "border-red-400" : "border-transparent focus-within:border-[#2563EB]"
                  }`}
                  fieldClassName="text-[#000000] placeholder-gray-400"
                />
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-red-500">{annTitleErr}</span>
                  <span className={`text-xs ${annForm.title.trim().length > 100 ? "text-red-500" : "text-gray-400"}`}>
                    {annForm.title.trim().length}/100
                  </span>
                </div>
                {annTitleSpell && !annTitleErr && (
                  <p className="text-xs text-red-500 mt-0.5">{annTitleSpell}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-[#000000] mb-1.5">
                  Message
                </label>
                <SpellMarkedField
                  multiline
                  placeholder="e.g. Platform unavailable from 12AM - 2AM"
                  value={annForm.message}
                  hits={annMsgHits}
                  onChange={(e) => {
                    setAnnForm({ ...annForm, message: e.target.value });
                    setAnnMsgErr(validateText(e.target.value, 5, 250, "Message"));
                  }}
                  wrapperClassName={`w-full bg-[#F5F6F8] rounded-lg border h-24 ${
                    annMsgErr || annMsgHits.length ? "border-red-400" : "border-transparent focus-within:border-[#2563EB]"
                  }`}
                  fieldClassName="text-[#000000] placeholder-gray-400 resize-none h-full"
                />
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-red-500">{annMsgErr}</span>
                  <span className={`text-xs ${annForm.message.trim().length > 250 ? "text-red-500" : "text-gray-400"}`}>
                    {annForm.message.trim().length}/250
                  </span>
                </div>
                {annMsgSpell && !annMsgErr && (
                  <p className="text-xs text-red-500 mt-0.5">{annMsgSpell}</p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <label className="text-sm font-bold text-[#000000]">Status:</label>
                <select
                  value={annForm.status}
                  onChange={(e) => setAnnForm({ ...annForm, status: e.target.value })}
                  className="bg-[#F5F6F8] rounded-lg px-3 py-2.5 text-sm text-[#000000] outline-none border border-transparent focus:border-[#2563EB] cursor-pointer min-w-[160px]"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <button
                onClick={handlePublishAnnouncement}
                disabled={annSubmitting || !!annTitleErr || !!annMsgErr || !annForm.title.trim() || !annForm.message.trim()}
                className="flex items-center gap-2 bg-[#2563EB] text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {annSubmitting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                Publish
              </button>
            </div>

            {/* Existing announcements */}
            <div className="hidden md:block overflow-x-auto border-t border-gray-100">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-[#F8F8F8]">
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">ID</th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">Title</th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">Message</th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">Status</th>
                    <th className="text-left px-6 py-3 text-[#000000] font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {annLoading && announcements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-8">
                        <Loader2 className="w-7 h-7 animate-spin text-[#2563EB] mx-auto" />
                      </td>
                    </tr>
                  ) : announcements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-gray-400">
                        No announcements yet.
                      </td>
                    </tr>
                  ) : (
                    announcements.map((ann) => (
                      <tr
                        key={ann.announcement_id}
                        className="border-b border-gray-50 hover:bg-gray-50 transition-colors"
                      >
                        <td className="px-6 py-4 text-gray-700 font-medium">
                          {ann.announcement_id}
                        </td>
                        <td className="px-6 py-4 text-gray-700">{ann.title}</td>
                        <td className="px-6 py-4 text-gray-700 max-w-xs truncate">
                          {ann.message}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                              ann.status === "Active"
                                ? "bg-[#DFFFF4] text-[#10B981]"
                                : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {ann.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleToggleAnnouncement(ann)}
                              className="px-3 py-1.5 rounded-lg border border-[#2563EB] text-[#2563EB] hover:bg-blue-50 transition-colors text-xs font-semibold cursor-pointer"
                            >
                              {ann.status === "Active" ? "Set Inactive" : "Set Active"}
                            </button>
                            <button
                              onClick={() => handleDeleteAnnouncement(ann)}
                              title="Delete announcement"
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-red-50 transition-colors text-red-500 cursor-pointer"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards — shown only below md */}
            <div className="block md:hidden p-4 border-t border-gray-100">
              {annLoading && announcements.length === 0 ? (
                <div className="text-center py-8">
                  <Loader2 className="w-7 h-7 animate-spin text-[#2563EB] mx-auto" />
                </div>
              ) : announcements.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-sm">No announcements yet.</p>
              ) : (
                announcements.map((ann) => (
                  <MobileAnnouncementCard
                    key={ann.announcement_id}
                    ann={ann}
                    onToggle={handleToggleAnnouncement}
                    onDelete={handleDeleteAnnouncement}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Ticket Details Modal */}
      {viewTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div
            ref={ticketModalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Support Ticket"
            className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-full overflow-y-auto p-5 md:p-6 relative flex flex-col outline-none"
          >
            <button
              onClick={closeModal}
              className="absolute top-5 right-5 text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
              disabled={submitting}
            >
              <X size={20} />
            </button>

            {modalState === "view" && (
              <>
                <h2 className="text-xl font-bold text-[#141414] mb-4">
                  Support Ticket
                </h2>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="w-24 shrink-0 font-bold text-[#000000] text-sm">
                      Ticket ID:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {viewTicket.ticket_id}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-24 shrink-0 font-bold text-[#000000] text-sm">
                      User:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {getDisplayName(viewTicket)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-24 shrink-0 font-bold text-[#000000] text-sm">
                      Category:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {viewTicket.category || viewTicket.issue || "N/A"}
                    </div>
                  </div>
                  <div className="pt-1">
                    <h3 className="font-bold text-[#000000] text-sm mb-2">
                      Description:
                    </h3>
                    <div className="bg-[#F5F6F8] p-3 rounded-md">
                      <p className="text-[#555555] text-sm leading-relaxed">
                        {viewTicket.description ||
                          viewTicket.issue ||
                          "No description provided."}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <span className="w-24 shrink-0 font-bold text-[#000000] text-sm">
                      Status:
                    </span>
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                        statusColors[adminStatus(viewTicket.status)]?.bg ||
                        statusColors.open.bg
                      } ${
                        statusColors[adminStatus(viewTicket.status)]?.text ||
                        statusColors.open.text
                      }`}
                    >
                      {getStatusDisplay(adminStatus(viewTicket.status))}
                    </span>
                  </div>
                </div>
                {/* A closed (resolved) ticket has nothing left to action — hide
                    the Mark as Pending / Resolve buttons entirely. */}
                {!isTicketClosed(viewTicket.status) && (
                  <div className="flex flex-wrap justify-end gap-3 mt-6">
                    <button
                      onClick={() => setModalState("pending")}
                      className="px-6 py-2 rounded-lg border border-[#F97316] text-[#EA580C] font-semibold hover:bg-orange-50 transition-colors text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={adminStatus(viewTicket.status) === "pending" || submitting}
                      title={adminStatus(viewTicket.status) === "pending" ? "This ticket is already pending" : "Working on it / waiting on something"}
                    >
                      Mark as Pending
                    </button>
                    <button
                      onClick={() => setModalState("resolve")}
                      className="px-6 py-2 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={submitting}
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </>
            )}

            {modalState === "pending" && (
              <>
                <h2 className="text-xl font-bold text-[#141414] mb-2">
                  Mark Ticket as Pending
                </h2>
                <p className="text-sm text-[#555555] mb-4">
                  Use this while you&apos;re working on <span className="font-semibold">{viewTicket.ticket_id}</span> or
                  waiting on something (a partner reply, a payment check…). It stays open for action — you can
                  still resolve it later.
                </p>
                <label className="block font-bold text-[#000000] text-sm mb-1.5" htmlFor="pending-note">
                  Note to the traveler <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <textarea
                  id="pending-note"
                  className="w-full bg-[#F5F6F8] p-3 rounded-md text-[#555555] text-sm leading-relaxed border-none outline-none resize-none h-24 font-medium"
                  placeholder="e.g. We're checking your payment with the bank and will update you within 24 hours."
                  maxLength={500}
                  value={pendingNote}
                  onChange={(e) => setPendingNote(e.target.value)}
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Shown to the traveler in their ticket chat · {pendingNote.length}/500
                </p>
                <div className="flex justify-end gap-3 mt-6">
                  <button
                    onClick={() => setModalState("view")}
                    className="px-6 py-2 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm cursor-pointer"
                    disabled={submitting}
                  >
                    Back
                  </button>
                  <button
                    onClick={handleMarkPending}
                    className="px-6 py-2 rounded-lg bg-[#F97316] text-white font-semibold hover:bg-[#EA580C] transition-colors text-sm flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    disabled={submitting}
                  >
                    {submitting && <Loader2 size={16} className="animate-spin" />}
                    {submitting ? "Saving..." : "Mark as Pending"}
                  </button>
                </div>
              </>
            )}

            {modalState === "resolve" && (
              <>
                <h2 className="text-xl font-bold text-[#141414] mb-4">
                  Resolve Support Ticket
                </h2>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-bold text-[#000000] text-sm">
                      Ticket ID:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {viewTicket.ticket_id}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-bold text-[#000000] text-sm">
                      User:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {getDisplayName(viewTicket)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-bold text-[#000000] text-sm">
                      Category:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {viewTicket.category || viewTicket.issue || "N/A"}
                    </div>
                  </div>
                  <div className="pt-1">
                    <h3 className="font-bold text-[#000000] text-sm mb-1.5">
                      Issue:
                    </h3>
                    <div className="bg-[#F5F6F8] p-3 rounded-md">
                      <p className="text-[#555555] text-sm leading-relaxed">
                        {viewTicket.description ||
                          viewTicket.issue ||
                          "No description provided."}
                      </p>
                    </div>
                  </div>
                  <div className="pt-1">
                    <h3 className="font-bold text-[#000000] text-sm mb-1.5">
                      Resolution Notes:
                    </h3>
                    <textarea
                      ref={resolveNotesRef}
                      className={`w-full bg-[#F5F6F8] p-3 rounded-md text-[#555555] text-sm leading-relaxed border-none outline-none resize-none h-20 font-medium ring-1 transition-shadow ${
                        resolveErrorFor("notes") ? "ring-red-300 focus:ring-red-400" : "ring-transparent focus:ring-[#2563EB]/40"}`}
                      placeholder="Enter resolution details..."
                      value={resolveForm.resolution_notes}
                      maxLength={RESOLUTION_NOTES_MAX + 200}
                      aria-invalid={Boolean(resolveErrorFor("notes"))}
                      aria-describedby="resolve-notes-help"
                      onChange={(e) => {
                        setResolveForm({
                          ...resolveForm,
                          resolution_notes: e.target.value,
                        });
                        setResolveApiError("");
                      }}
                      onBlur={() => setResolveCheck((prev) => ({ ...prev, notes: true }))}
                    />
                    <div id="resolve-notes-help" className="mt-1 flex items-start justify-between gap-3">
                      <p className="text-xs text-red-500 min-h-[1rem]" role={resolveErrorFor("notes") ? "alert" : undefined}>
                        {resolveErrorFor("notes")}
                      </p>
                      <span className={`text-xs shrink-0 ${
                        resolveForm.resolution_notes.trim().length > RESOLUTION_NOTES_MAX ? "text-red-500" : "text-gray-400"}`}>
                        {resolveForm.resolution_notes.trim().length}/{RESOLUTION_NOTES_MAX.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="pt-1">
                    <h3 className="font-bold text-[#000000] text-sm mb-2.5">
                      Resolution Type:
                    </h3>
                    <div className="space-y-2">
                      {[
                        {
                          value: "Payment Issue resolved",
                          label: "Payment Issue Resolved",
                        },
                        {
                          value: "Booking confirmed",
                          label: "Booking Confirmed",
                        },
                        {
                          value: "Refund Processed",
                          label: "Refund Processed",
                        },
                        { value: "Other", label: "Other" },
                      ].map((option) => (
                        <label
                          key={option.value}
                          className="flex items-center gap-2 cursor-pointer"
                        >
                          <input
                            type="radio"
                            name="resolutionType"
                            className="w-3.5 h-3.5 accent-[#2563EB] cursor-pointer"
                            value={option.value}
                            checked={
                              resolveForm.resolution_type === option.value
                            }
                            onChange={(e) => {
                              setResolveForm({
                                ...resolveForm,
                                resolution_type: e.target.value,
                              });
                              setResolveCheck((prev) => ({ ...prev, type: true }));
                              setResolveApiError("");
                            }}
                          />
                          <span className="text-[13px] text-[#000000] font-medium">
                            {option.label}
                          </span>
                        </label>
                      ))}
                    </div>
                    {resolveErrorFor("type") && (
                      <p className="text-xs text-red-500 mt-2" role="alert">{resolveErrorFor("type")}</p>
                    )}
                  </div>
                </div>
                {resolveApiError && (
                  <div role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                    <TriangleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{resolveApiError}</span>
                  </div>
                )}
                <div className="flex justify-end gap-3 mt-6">
                  <button
                    onClick={() => {
                      setModalState("view");
                      setResolveCheck({ notes: false, type: false, submitted: false });
                      setResolveApiError("");
                    }}
                    className="px-6 py-2 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm cursor-pointer"
                    disabled={submitting}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleResolveSubmit}
                    className="px-6 py-2 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm flex items-center gap-2 cursor-pointer"
                    disabled={submitting}
                  >
                    {submitting && (
                      <Loader2 size={16} className="animate-spin" />
                    )}
                    {submitting ? "Processing..." : "Mark As Resolved"}
                  </button>
                </div>
              </>
            )}

            {modalState === "success" && (
              <>
                <h2 className="text-xl font-bold text-[#141414] mb-4">
                  Ticket Resolved Successfully
                </h2>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-bold text-[#000000] text-sm">
                      Ticket ID:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {viewTicket.ticket_id}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-bold text-[#000000] text-sm">
                      Status:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#10B981] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      Resolved
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-bold text-[#000000] text-sm">
                      Resolved By:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {viewTicket.resolved_by || "Admin"}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-bold text-[#000000] text-sm">
                      Resolved On:
                    </span>
                    <div className="bg-[#F5F6F8] text-[#555555] px-3 py-1.5 rounded-md text-sm flex-1 min-w-0 break-words font-medium">
                      {viewTicket.resolved_at || new Date().toLocaleString()}
                    </div>
                  </div>
                  <div className="pt-1">
                    <h3 className="font-bold text-[#000000] text-sm mb-1.5">
                      Notification:
                    </h3>
                    <div className="bg-[#F5F6F8] p-3 rounded-md">
                      <p className="text-[#555555] text-sm leading-relaxed">
                        {viewTicket.notification_sent ||
                          "Notification sent to user"}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-3 mt-6">
                  <button
                    onClick={closeModal}
                    className="px-6 py-2 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm cursor-pointer"
                  >
                    Back To Ticket List
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit FAQ Modal */}
      {(faqModal === "add" || faqModal === "edit") && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div
            ref={faqFormModalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={faqModal === "add" ? "Add FAQ" : "Edit FAQ"}
            className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden outline-none"
          >
            <div className="bg-gradient-to-r from-[#7C9AF2] to-[#5B7CE8] px-6 py-4 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#2563EB] flex items-center justify-center shrink-0">
                  {faqModal === "add" ? (
                    <HelpCircle size={18} className="text-white" />
                  ) : (
                    <Pencil size={16} className="text-white" />
                  )}
                </div>
                <div>
                  <h2 className="text-white font-bold text-base leading-tight">
                    {faqModal === "add" ? "Add FAQ" : "Edit FAQ"}
                  </h2>
                  <p className="text-white/80 text-xs">
                    {faqModal === "add"
                      ? "Create a new question & answer"
                      : "Modify existing question and answer"}
                  </p>
                </div>
              </div>
              <button
                onClick={closeFaqModal}
                className="text-white/80 hover:text-white transition-colors cursor-pointer"
                disabled={faqSubmitting}
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Category + Status in one row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-[#000000] mb-1.5">
                    Category
                  </label>
                  <select
                    value={faqForm.category}
                    onChange={(e) =>
                      setFaqForm({ ...faqForm, category: e.target.value })
                    }
                    className="w-full bg-[#F5F6F8] rounded-lg px-3 py-2.5 text-sm text-[#000000] outline-none border border-transparent focus:border-[#2563EB] cursor-pointer"
                  >
                    {FAQ_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-[#000000] mb-1.5">
                    Status
                  </label>
                  <select
                    value={faqForm.status}
                    onChange={(e) =>
                      setFaqForm({ ...faqForm, status: e.target.value })
                    }
                    className="w-full bg-[#F5F6F8] rounded-lg px-3 py-2.5 text-sm text-[#000000] outline-none border border-transparent focus:border-[#2563EB] cursor-pointer"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-[#000000] mb-1.5">
                  Title
                </label>
                <SpellMarkedField
                  type="text"
                  placeholder="e.g. How can I cancel my booking?"
                  value={faqForm.question}
                  hits={faqQHits}
                  onChange={(e) => {
                    setFaqForm({ ...faqForm, question: e.target.value });
                    setFaqQErr(validateText(e.target.value, 5, 100, "Question"));
                  }}
                  wrapperClassName={`w-full bg-[#F5F6F8] rounded-lg border ${
                    faqQErr || faqQHits.length ? "border-red-400" : "border-transparent focus-within:border-[#2563EB]"
                  }`}
                  fieldClassName="text-[#000000] placeholder-gray-400"
                />
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-red-500">{faqQErr}</span>
                  <span className={`text-xs ${faqForm.question.trim().length > 100 ? "text-red-500" : "text-gray-400"}`}>
                    {faqForm.question.trim().length}/100
                  </span>
                </div>
                {/* Warning only — the admin can still publish. */}
                {faqQSpell && !faqQErr && (
                  <p className="text-xs text-red-500 mt-0.5">{faqQSpell}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-[#000000] mb-1.5">
                  Answer
                </label>
                <SpellMarkedField
                  multiline
                  placeholder="Write a clear and helpful answer..."
                  value={faqForm.answer}
                  hits={faqAHits}
                  onChange={(e) => {
                    setFaqForm({ ...faqForm, answer: e.target.value });
                    setFaqAErr(validateText(e.target.value, 5, 250, "Answer"));
                  }}
                  wrapperClassName={`w-full bg-[#F5F6F8] rounded-lg border h-40 ${
                    faqAErr || faqAHits.length ? "border-red-400" : "border-transparent focus-within:border-[#2563EB]"
                  }`}
                  fieldClassName="text-[#000000] placeholder-gray-400 resize-none h-full"
                />
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-red-500">{faqAErr}</span>
                  <span className={`text-xs ${faqForm.answer.trim().length > 250 ? "text-red-500" : "text-gray-400"}`}>
                    {faqForm.answer.trim().length}/250
                  </span>
                </div>
                {faqASpell && !faqAErr && (
                  <p className="text-xs text-red-500 mt-0.5">{faqASpell}</p>
                )}
              </div>
            </div>

            <div className="px-6 pb-6 flex justify-end">
              <button
                onClick={
                  faqModal === "add" ? handlePublishFaq : handleUpdateFaqSubmit
                }
                disabled={faqSubmitting || !!faqQErr || !!faqAErr || !faqForm.question.trim() || !faqForm.answer.trim()}
                className="flex items-center gap-2 bg-[#2563EB] text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {faqSubmitting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                {faqModal === "add" ? "Publish FAQ" : "Update FAQ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View FAQ Modal */}
      {faqModal === "view" && selectedFaq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div
            ref={faqViewModalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="FAQ Management"
            className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 relative outline-none"
          >
            <button
              onClick={closeFaqModal}
              className="absolute top-5 right-5 text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
            <h2 className="text-xl font-bold text-[#141414] mb-4">
              FAQ Management
            </h2>

            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#2563EB] text-white text-xs font-bold mr-2">
                  1
                </span>
                <span className="font-semibold text-[#000000] text-sm align-middle">
                  QUESTION
                </span>
                <p className="text-[#000000] text-sm mt-2">
                  {selectedFaq.question}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => openEditFaq(selectedFaq)}
                  className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[#dce8ff] text-gray-500 hover:text-[#2563EB] cursor-pointer"
                >
                  <FaRegEdit size={16} />
                </button>
                <button
                  onClick={() => openDeleteFaq(selectedFaq)}
                  className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-red-50 text-red-500 cursor-pointer"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>

            <div className="mt-4">
              <h3 className="font-bold text-[#000000] text-sm mb-1.5">
                Answer
              </h3>
              <p className="text-[#555555] text-sm leading-relaxed">
                {selectedFaq.answer}
              </p>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                  selectedFaq.status === "Active"
                    ? "bg-[#DFFFF4] text-[#10B981]"
                    : "bg-gray-100 text-gray-500"
                }`}
              >
                {selectedFaq.status === "Active" && <CircleCheck size={13} />}
                {selectedFaq.status === "Active" ? "Published" : "Inactive"}
              </span>
              <span className="text-xs text-gray-400">
                Category: {selectedFaq.category}
              </span>
            </div>

            {/* Add FAQ dashed box */}
            <button
              onClick={openAddFaq}
              className="w-full mt-6 border-2 border-dashed border-[#C7D2FE] rounded-2xl py-7 flex flex-col items-center justify-center gap-2 hover:bg-[#F5F7FF] transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-full bg-[#EEF2FF] flex items-center justify-center text-[#2563EB]">
                <Plus size={20} />
              </span>
              <span className="text-[#2563EB] font-semibold text-sm">Add FAQ</span>
              <span className="text-xs text-gray-400">Click to add a new question and answer</span>
            </button>
          </div>
        </div>
      )}

      {/* Delete FAQ Confirmation Modal */}
      {faqModal === "delete" && selectedFaq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div
            ref={faqDeleteModalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Delete FAQ Question"
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 relative text-center outline-none"
          >
            <button
              onClick={closeFaqModal}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              disabled={faqSubmitting}
            >
              <X size={18} />
            </button>
            <div className="w-12 h-12 rounded-full bg-red-600 text-white flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
              !
            </div>
            <h2 className="text-lg font-bold text-[#141414] mb-1.5">
              Delete FAQ Question?
            </h2>
            <p className="text-sm text-gray-500 mb-6">
              Are you sure you want to delete the FAQ from records? This action
              can not be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={closeFaqModal}
                disabled={faqSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteFaqConfirm}
                disabled={faqSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {faqSubmitting && (
                  <Loader2 size={14} className="animate-spin" />
                )}
                Delete FAQ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FAQ Success Modal */}
      {faqModal === "success" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div
            ref={faqSuccessModalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="FAQ Success"
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 relative text-center outline-none"
          >
            <button
              onClick={closeFaqModal}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
            <h2 className="text-2xl font-extrabold text-[#141414] mb-1.5">
              Congratulations!
            </h2>
            <p className="text-sm text-gray-500 mb-4">
              {faqSuccessMode === "created"
                ? "Your FAQ has been created successfully."
                : faqSuccessMode === "updated"
                  ? "Your FAQ has been updated successfully."
                  : "Your FAQ has been deleted successfully."}
            </p>
            <div
              className={`w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6 ${
                faqSuccessMode === "deleted" ? "bg-[#FEECEC]" : "bg-[#EEF0FF]"
              }`}
            >
              <ThumbsUp
                size={40}
                className={faqSuccessMode === "deleted" ? "text-[#EF4444]" : "text-[#6366F1]"}
              />
            </div>
            <button
              onClick={closeFaqModal}
              className={`w-full px-4 py-3 rounded-xl text-white font-semibold transition-colors text-sm cursor-pointer ${
                faqSuccessMode === "deleted"
                  ? "bg-[#EF4444] hover:bg-red-600"
                  : "bg-[#2563EB] hover:bg-blue-700"
              }`}
            >
              Visit FAQ Screen
            </button>
          </div>
        </div>
      )}

      {/* FAQ error / duplicate popup (replaces the browser alert) */}
      {faqAlert && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/20 backdrop-blur-sm p-4 animate-modal-overlay">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={faqAlert.title}
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 relative text-center outline-none animate-modal-card"
          >
            <button
              onClick={() => setFaqAlert(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X size={18} />
            </button>
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
              <TriangleAlert size={26} className="text-[#EF4444]" />
            </div>
            <h2 className="text-lg font-bold text-[#141414] mb-1.5">
              {faqAlert.title}
            </h2>
            <p className="text-sm text-gray-500 leading-relaxed">
              {faqAlert.message}
            </p>
            {faqAlert.hint && (
              <p className="text-sm text-[#141414] font-medium mt-3 bg-[#F5F6F8] rounded-lg px-3 py-2">
                {faqAlert.hint}
              </p>
            )}
            <button
              autoFocus
              onClick={() => setFaqAlert(null)}
              className="w-full mt-6 px-4 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Announcement error / validation popup (replaces browser alert) */}
      {annAlert && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/20 backdrop-blur-sm p-4 animate-modal-overlay">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={annAlert.title}
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 relative text-center outline-none animate-modal-card"
          >
            <button
              onClick={() => setAnnAlert(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X size={18} />
            </button>
            <MaintenanceIllustration />
            <h2 className="text-lg font-bold text-[#141414] mb-1.5">
              {annAlert.title}
            </h2>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              {annAlert.message}
            </p>
            <button
              autoFocus
              onClick={() => setAnnAlert(null)}
              className="w-full px-4 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Active announcement — delete blocked until set Inactive */}
      {annDeleteBlocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4 animate-modal-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Set Inactive Before Deleting"
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 relative text-center outline-none animate-modal-card"
          >
            <button
              onClick={() => setAnnDeleteBlocked(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              disabled={annSubmitting}
            >
              <X size={18} />
            </button>
            <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
              !
            </div>
            <h2 className="text-lg font-bold text-[#141414] mb-1.5">
              Set the announcement Inactive first
            </h2>
            <p className="text-sm text-gray-500 mb-6">
              <span className="font-semibold text-[#141414]">"{annDeleteBlocked.title}"</span> is currently
              <span className="font-semibold text-[#10B981]"> Active</span>. An active announcement can't be deleted —
              please set it to Inactive, then delete it.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setAnnDeleteBlocked(null)}
                disabled={annSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={setInactiveFromBlocked}
                disabled={annSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {annSubmitting && <Loader2 size={14} className="animate-spin" />}
                Set Inactive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Announcement Confirmation Modal */}
      {annDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4 animate-modal-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delete Announcement"
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 relative text-center outline-none animate-modal-card"
          >
            <button
              onClick={() => setAnnDeleteTarget(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              disabled={annSubmitting}
            >
              <X size={18} />
            </button>
            <div className="w-12 h-12 rounded-full bg-red-600 text-white flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
              !
            </div>
            <h2 className="text-lg font-bold text-[#141414] mb-1.5">
              Delete Announcement?
            </h2>
            <p className="text-sm text-gray-500 mb-6">
              Are you sure you want to delete <span className="font-semibold text-[#141414]">"{annDeleteTarget.title}"</span>?
              This action can not be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setAnnDeleteTarget(null)}
                disabled={annSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteAnnouncement}
                disabled={annSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {annSubmitting && <Loader2 size={14} className="animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Announcement Deleted Success Modal */}
      {annDeletedName && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4 animate-modal-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Announcement Deleted"
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 relative text-center outline-none animate-modal-card"
          >
            <button
              onClick={() => setAnnDeletedName(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
            <h2 className="text-2xl font-extrabold text-[#141414] mb-1.5">
              Congratulations!
            </h2>
            <p className="text-sm text-gray-500 mb-4">
              Your announcement <span className="font-semibold text-[#141414]">"{annDeletedName}"</span> has been deleted successfully.
            </p>
            <div className="w-24 h-24 rounded-full bg-[#FEECEC] flex items-center justify-center mx-auto mb-6">
              <ThumbsUp size={40} className="text-[#EF4444]" />
            </div>
            <button
              onClick={() => setAnnDeletedName(null)}
              className="w-full px-4 py-3 rounded-xl bg-[#EF4444] text-white font-semibold hover:bg-red-600 transition-colors text-sm cursor-pointer"
            >
              Visit Announcements
            </button>
          </div>
        </div>
      )}

      {/* After resolving: the resolution email went to the traveler (5 seconds) */}
      {mailToast && (
        <div key={mailToast.key} role="status" aria-live="polite"
          className="fixed top-5 right-5 left-5 sm:left-auto z-[70] sm:w-[380px]"
          style={{ animation: "mailToastIn .25s ease-out" }}>
          <style>{"@keyframes mailToastIn{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}@keyframes mailToastBar{from{transform:scaleX(1)}to{transform:scaleX(0)}}"}</style>
          <div className={`overflow-hidden rounded-xl bg-white shadow-[0_12px_32px_rgba(15,23,42,0.18)] ring-1 ${
            mailToast.ok ? "ring-emerald-200" : "ring-amber-200"}`}>
            <div className="flex items-start gap-3 p-4">
              <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                mailToast.ok ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600"}`}>
                {mailToast.ok ? <MailCheck size={20} aria-hidden="true" /> : <TriangleAlert size={20} aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#141414]">
                  {mailToast.ok ? "Mail sent successfully" : "Ticket resolved — mail not sent"}
                </p>
                <p className="text-xs text-gray-500 mt-0.5 break-words">
                  {mailToast.ok ? "The resolution email was sent to " : "The email to "}
                  <span className="font-semibold text-[#141414]">{mailToast.name}</span>
                  {mailToast.ok ? "." : " couldn't be sent — please check the mail settings."}
                </p>
              </div>
              <button type="button" onClick={() => setMailToast(null)} aria-label="Close"
                className="p-1 -m-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className={`h-1 origin-left ${mailToast.ok ? "bg-emerald-500" : "bg-amber-500"}`}
              style={{ animation: "mailToastBar 5s linear forwards" }} />
          </div>
        </div>
      )}
    </div>
  );
}
