import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  X, Search, MessageCircle, MessageSquare, Send, Loader2, ArrowLeft, AlertTriangle,
  Users, Building2, Maximize2, Minimize2, Headset, Languages, Lock, CheckCircle2,
  MessageSquarePlus,
} from "lucide-react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";
import { useChatInbox } from "@/hooks/useChatInbox";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const MotionDiv = motion.div;

// Split inbox — conversations grouped by who is on the other side (the key is
// that participant's role). Admin: travelers vs partners writing in. Partner:
// iCruise support vs traveler chats support escalated to them.
const AUDIENCES_BY_ROLE = {
  admin: [
    { key: "traveler", label: "Travelers", icon: Users, search: "Search travelers",
      empty: "No traveler chats yet. They appear here once a traveler sends a message." },
    { key: "partner", label: "Partners", icon: Building2, search: "Search partners",
      empty: "No partner chats yet. They appear here once a partner sends a message." },
  ],
  partner: [
    { key: "admin", label: "iCruise Support", icon: Headset, search: "Search support chats",
      empty: "Send us a message — our support team will reply here." },
    { key: "traveler", label: "Travelers", icon: Users, search: "Search travelers",
      empty: "No traveler chats yet. When iCruise support forwards a traveler's booking query to you, it appears here." },
  ],
};

const HEADER_SUBTITLE = {
  admin: "Chat with our partners and travelers",
  partner: "Chat with iCruise support and your travelers",
};

// Resizable layout — list pane width and popup size, remembered per browser.
const LIST_W_KEY = "icruise_chat_list_w";
const SIZE_KEY = "icruise_chat_size";
const LIST_MIN = 260;
const LIST_MAX = 520;
const THREAD_MIN = 320;
const POPUP_MIN_W = 620;
const POPUP_MIN_H = 460;

function readPref(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writePref(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

function clampPopupSize({ w, h }) {
  return {
    w: Math.round(clamp(w, Math.min(POPUP_MIN_W, window.innerWidth - 32), window.innerWidth - 32)),
    h: Math.round(clamp(h, Math.min(POPUP_MIN_H, window.innerHeight - 32), window.innerHeight - 32)),
  };
}

function initialPopupSize() {
  const saved = readPref(SIZE_KEY, null);
  if (saved && Number.isFinite(saved.w) && Number.isFinite(saved.h)) return clampPopupSize(saved);
  return clampPopupSize({ w: 1024, h: window.innerHeight * 0.8 });
}

// Tracks one pointer drag; onMove gets the offset from where it started.
function trackDrag(event, cursor, onMove, onEnd) {
  event.preventDefault();
  const startX = event.clientX;
  const startY = event.clientY;
  const move = (e) => onMove(e.clientX - startX, e.clientY - startY);
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    onEnd?.();
  };
  document.body.style.userSelect = "none";
  document.body.style.cursor = cursor;
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

const STATUS_TABS = [
  { key: "all",                 label: "All" },
  { key: "open",                label: "Open" },
  { key: "in_progress",         label: "In Progress" },
  { key: "resolved_by_partner", label: "Resolved by Partner" },
  { key: "completed",           label: "Completed" },
];
const STATUS_STYLE = {
  open:                { label: "Open",                cls: "bg-amber-100 text-amber-700" },
  in_progress:         { label: "In Progress",         cls: "bg-blue-100 text-blue-600" },
  resolved_by_partner: { label: "Resolved by Partner", cls: "bg-purple-100 text-purple-700" },
  completed:           { label: "Completed",           cls: "bg-emerald-100 text-emerald-700" },
};
// Which conversation a traveler/partner opens with iCruise support.
const SUPPORT_TYPE = { traveler: "traveler_admin", partner: "partner_admin" };

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || `Request failed (${response.status})`);
  return data;
}

function websocketUrl(conversationId) {
  const url = new URL(API_BASE || "/api", window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `${url.pathname.replace(/\/$/, "")}/chat/ws/${conversationId}`;
  url.search = "";
  return url.toString();
}

function storedRole() {
  const role = (sessionStorage.getItem("icruise_role") || "").toLowerCase();
  return role === "user" ? "traveler" : role;
}

// What the inbox search suggests while typing
const CHAT_SEARCH_FIELDS = [
  { kind: "Name", get: (c) => participantLabel(c) },
  { kind: "Booking", get: (c) => c.booking_id },
];

function participantLabel(conversation) {
  const p = conversation?.participant;
  if (!p) return "Support";
  if (p.role === "admin") return "iCruise Support";
  return p.name || (p.role === "partner" ? "Partner" : "Traveler");
}

function participantSubLabel(conversation, viewerRole) {
  const role = conversation?.participant?.role;
  if (role === "admin") return "Support team";
  if (role === "partner") return viewerRole === "traveler" ? "Cruise partner" : "Partner";
  return "Traveler";
}

function timeAgo(value) {
  if (!value) return "";
  const diff = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)} d ago`;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(value));
}

function messageTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", month: "short", day: "numeric" }).format(new Date(value));
}

// ── Live translation ────────────────────────────────────────────────────────
// Each message carries what was typed plus a copy in the other language
// (Arabic ⇄ English), made by the server right after it's sent. Admins and
// partners read English; travelers read the language their app is set to.

// What a reader sees of a message: their language when there's a translation
// (the original one click away), otherwise what was typed. Your own messages
// show as you wrote them, with the translation the other side may read.
function readerView(message, readLang, mine) {
  const lang = message.original_language;
  const translations = message.translations || {};
  const status = message.translation_status;
  if (mine) {
    const other = lang === "ar" ? "en" : "ar";
    return {
      text: message.message,
      sentTranslation: status === "done" && translations[other] ? { lang: other, text: translations[other] } : null,
    };
  }
  if (!lang || lang === readLang) return { text: message.message };
  if (translations[readLang]) return { text: translations[readLang], translatedFrom: lang, original: message.message };
  if (status === "pending") return { text: message.message, pending: true };
  if (status === "failed") return { text: message.message, failed: true };
  return { text: message.message };
}

const TRAVELER_FORWARDED_TEXT = "Your query has been forwarded to our cruise partner. They will review it and assist you shortly.";
const TRAVELER_FORWARDED_TEXT_AR = "تم تحويل استفسارك إلى شريكنا في الرحلة البحرية. سيقوم بمراجعته ومساعدتك قريباً.";

const PARTNER_WELCOME_TEXT = "Hi! I'm your cruise partner. I'm here to help with your query and answer any questions you may have.";
const PARTNER_WELCOME_TEXT_AR = "مرحباً! أنا شريكك في الرحلة البحرية. أنا هنا لمساعدتك في استفسارك والإجابة على أي أسئلة قد تكون لديك.";

// The conversation list's last-message preview, in the reader's language
function previewText(item, readLang, role) {
  if (role === "traveler") {
    const last = item.last_message || "";
    if (last.includes("[Admin Escalation]")) {
      return readLang === "ar" ? PARTNER_WELCOME_TEXT_AR : PARTNER_WELCOME_TEXT;
    }
    if (last.includes("[Partner Resolution]")) {
      return readLang === "ar"
        ? "قام شريك الرحلة البحرية بحل استفسارك. يقوم فريق الدعم لدينا بالمراجعة النهائية."
        : "Your cruise partner has resolved your query. Our support team is conducting a final review.";
    }
    if (last.includes("[Admin Action Requested]")) {
      return readLang === "ar"
        ? "يقوم فريق الدعم وشريك الرحلة البحرية بمتابعة طلبك."
        : "Our support team and cruise partner are continuing to assist you with your booking.";
    }
    if (last.includes("[Admin Resolution Accepted]")) {
      return readLang === "ar"
        ? "قام فريق الدعم لدينا بالتحقق من الحل وقبوله لحجزك."
        : "Our support team has verified and accepted the resolution for your booking.";
    }
  }
  if (role === "admin" && (
    (item.last_message || "").includes("has been escalated to our cruise partner") ||
    (item.last_message || "").includes("has been forwarded to our cruise partner")
  )) {
    return "";
  }
  const translations = item.last_message_translations || {};
  const mine = item.last_message_sender_role === role;
  if (!mine && item.last_message_language && item.last_message_language !== readLang && translations[readLang]) {
    return translations[readLang];
  }
  return item.last_message;
}

function renderMessageWithLinks(text, onBookingClick, isMine) {
  if (!text) return text;
  const bookingPattern = /\b((?:BK|TRV)-[A-Za-z0-9-]+)\b/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = bookingPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    const bookingId = match[1];
    parts.push(
      <button
        key={`${match.index}-${bookingId}`}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onBookingClick?.(bookingId);
        }}
        className={`font-semibold underline underline-offset-2 cursor-pointer hover:opacity-80 transition-opacity ${
          isMine ? "text-white" : "text-blue-600"
        }`}
        title={`View booking ${bookingId}`}
      >
        {bookingId}
      </button>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

function MessageBody({ message, mine, readLang, flipped, onFlip, onBookingClick, viewerRole }) {
  const msgText = message.message || "";
  const isEscalation = msgText.includes("[Admin Escalation]");
  if (viewerRole === "traveler" && isEscalation) {
    const text = readLang === "ar" ? PARTNER_WELCOME_TEXT_AR : PARTNER_WELCOME_TEXT;
    return (
      <p dir="auto" className="text-sm whitespace-pre-wrap break-words leading-relaxed">
        {text}
      </p>
    );
  }
  const isConfirmation = msgText.includes("has been escalated to our cruise partner") || msgText.includes("has been forwarded to our cruise partner");
  if (viewerRole === "traveler" && isConfirmation) {
    const text = readLang === "ar" ? TRAVELER_FORWARDED_TEXT_AR : TRAVELER_FORWARDED_TEXT;
    return (
      <p dir="auto" className="text-sm whitespace-pre-wrap break-words leading-relaxed">
        {text}
      </p>
    );
  }
  if (viewerRole === "traveler" && msgText.includes("[Partner Resolution]")) {
    const text = readLang === "ar"
      ? "قام شريك الرحلة البحرية بحل استفسارك. يقوم فريق الدعم لدينا بالمراجعة النهائية."
      : "Your cruise partner has resolved your query. Our support team is conducting a final review.";
    return (
      <p dir="auto" className="text-sm whitespace-pre-wrap break-words leading-relaxed">
        {text}
      </p>
    );
  }
  if (viewerRole === "traveler" && msgText.includes("[Admin Action Requested]")) {
    const text = readLang === "ar"
      ? "يقوم فريق الدعم وشريك الرحلة البحرية بمتابعة طلبك."
      : "Our support team and cruise partner are continuing to assist you with your booking.";
    return (
      <p dir="auto" className="text-sm whitespace-pre-wrap break-words leading-relaxed">
        {text}
      </p>
    );
  }
  if (viewerRole === "traveler" && msgText.includes("[Admin Resolution Accepted]")) {
    const text = readLang === "ar"
      ? "قام فريق الدعم لدينا بالتحقق من الحل وقبوله لحجزك."
      : "Our support team has verified and accepted the resolution for your booking.";
    return (
      <p dir="auto" className="text-sm whitespace-pre-wrap break-words leading-relaxed">
        {text}
      </p>
    );
  }

  const { t } = useTranslation();
  const label = (key) => t(key, { lng: readLang });
  const view = readerView(message, readLang, mine);
  const meta = mine ? "text-white/75" : "text-gray-400";
  const labelDir = readLang === "ar" ? "rtl" : "ltr";   // labels read in the reader's language
  const link = `font-semibold hover:underline underline-offset-2 cursor-pointer ${mine ? "text-white" : "text-[#3869EB]"}`;
  const displayText = view.translatedFrom && flipped ? view.original : view.text;
  return (
    <>
      <p dir="auto" className="text-sm whitespace-pre-wrap break-words">
        {renderMessageWithLinks(displayText, onBookingClick, mine)}
      </p>
      {view.sentTranslation && flipped && (
        <p dir="auto" className={`mt-1.5 pt-1.5 border-t text-sm whitespace-pre-wrap break-words ${mine ? "border-white/25 text-white/90" : "border-gray-100"}`}>
          {renderMessageWithLinks(view.sentTranslation.text, onBookingClick, mine)}
        </p>
      )}
      {(view.translatedFrom || view.sentTranslation) && (
        <p dir={labelDir} className={`mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] ${meta}`}>
          <Languages size={11} className="shrink-0" aria-hidden="true" />
          <span>{label(view.translatedFrom ? `sc_tr_from_${view.translatedFrom}` : `sc_tr_sent_translated_${view.sentTranslation.lang}`)}</span>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={onFlip} className={link} aria-pressed={flipped}>
            {view.translatedFrom
              ? label(flipped ? "sc_tr_show_translation" : "sc_tr_show_original")
              : label(flipped ? "sc_tr_hide" : "sc_tr_view")}
          </button>
        </p>
      )}
      {view.pending && (
        <p dir={labelDir} className={`mt-1 flex items-center gap-1 text-[11px] ${meta}`} role="status">
          <Loader2 size={11} className="animate-spin shrink-0" aria-hidden="true" /> {label("sc_tr_translating")}
        </p>
      )}
      {view.failed && <p dir={labelDir} className={`mt-1 text-[11px] ${meta}`}>{label("sc_tr_unavailable")}</p>}
    </>
  );
}

function Avatar({ name, size = "h-10 w-10" }) {
  return (
    <div className={`${size} rounded-full bg-gradient-to-br from-[#4F6BFF] to-[#8A3FF0] text-white font-bold flex items-center justify-center shrink-0`}>
      {(name || "?").charAt(0).toUpperCase()}
    </div>
  );
}

function StatusBadge({ status }) {
  const s = STATUS_STYLE[status] || STATUS_STYLE.open;
  return <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${s.cls}`}>{s.label}</span>;
}

/**
 * Real-time support chat.
 * - Admin: sees only conversations a traveler or partner has written into,
 *   replies, and manages status (open / in progress / completed) + priority.
 * - Traveler / partner: chats with iCruise support (their conversation is
 *   created on open), plus any partner chat an admin escalated.
 * - Admin and partner get a split inbox (see AUDIENCES_BY_ROLE).
 * liveTick: bumps whenever the parent's inbox socket sees an event, so the
 * conversation list refreshes in real time.
 */
export default function SupportCenterChat({ onClose, liveTick = 0, role: propRole }) {
  const navigate = useNavigate();
  const [role, setRole] = useState(() => propRole || storedRole());
  const isAdmin = role === "admin";
  const isPartner = role === "partner";
  const isTraveler = role === "traveler";
  // The language this reader sees messages in: support and partners read
  // English; a traveler reads the language their app is set to
  const { i18n } = useTranslation();
  const readLang = role === "traveler" && String(i18n.language || "").toLowerCase().startsWith("ar") ? "ar" : "en";
  // Messages switched to their original (or, for your own, showing the translation)
  const [flipped, setFlipped] = useState(() => new Set());
  const flip = (id) => setFlipped((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Keep authenticated role accurate with /auth/me or explicit prop
  useEffect(() => {
    if (propRole) {
      setRole(propRole);
      return;
    }
    apiRequest("/auth/me")
      .then((me) => {
        const r = String(me?.role || "").toLowerCase();
        if (r) {
          const resolved = r === "user" ? "traveler" : r;
          setRole(resolved);
          try { sessionStorage.setItem("icruise_role", resolved); } catch {}
        }
      })
      .catch(() => {});
  }, [propRole]);

  // The role can resolve late (see above), so the active group is derived —
  // it falls back to the role's first group until one is picked.
  const audiences = AUDIENCES_BY_ROLE[role] || null;
  const [audienceChoice, setAudience] = useState(null);
  const audience = audiences
    ? (audiences.some((a) => a.key === audienceChoice) ? audienceChoice : audiences[0].key)
    : null;
  const activeAudience = audiences?.find((a) => a.key === audience) || null;
  const supportIdRef = useRef(null);

  const [listWidth, setListWidth] = useState(() => clamp(Number(readPref(LIST_W_KEY, 320)) || 320, LIST_MIN, LIST_MAX));
  const [popupSize, setPopupSize] = useState(initialPopupSize);
  const [maximized, setMaximized] = useState(false);
  const panelRef = useRef(null);

  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const [reply, setReply] = useState("");
  const [bookingReference, setBookingReference] = useState("");
  const [escalateAction, setEscalateAction] = useState("");
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [showResolveModal, setShowResolveModal] = useState(false);
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [resolving, setResolving] = useState(false);
  const [showFurtherActionModal, setShowFurtherActionModal] = useState(false);
  const [furtherActionReason, setFurtherActionReason] = useState("");
  const [reviewingAction, setReviewingAction] = useState(false);
  const [startingNewChat, setStartingNewChat] = useState(false);
  const endRef = useRef(null);

  const { tick: internalTick } = useChatInbox();
  const effectiveTick = liveTick || internalTick;

  const selected = conversations.find((item) => item.conversation_id === selectedId) || null;

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest("/chat/conversations");
      const list = Array.isArray(data) ? data : [];
      // Role-based visibility:
      // - Admin: ONLY sees conversations explicitly created for Admin support (traveler_admin, partner_admin). Private Partner-Traveler chats are never visible.
      // - Traveler: sees their Admin support chats (traveler_admin) and their Partner chats (traveler_partner).
      // - Partner: sees their Admin support chats (partner_admin) and their assigned Traveler chats (traveler_partner).
      const filtered = role === "admin"
        ? list.filter((item) => item.conversation_type === "traveler_admin" || item.conversation_type === "partner_admin")
        : role === "traveler"
        ? list.filter((item) => item.conversation_type === "traveler_admin" || (item.conversation_type === "traveler_partner" && item.source_conversation_id))
        : list.filter((item) => item.conversation_type === "partner_admin" || item.conversation_type === "traveler_partner");
      setConversations(filtered);
    } catch (err) {
      setError(err.message || "Unable to load conversations.");
    } finally {
      setLoading(false);
    }
  }, [role]);

  // Travelers and partners always have a support conversation to write into;
  // the admin only sees it once they've actually sent something.
  useEffect(() => {
    const supportType = SUPPORT_TYPE[role];
    (async () => {
      if (supportType) {
        try {
          const conversation = await apiRequest("/chat/conversations", {
            method: "POST",
            body: JSON.stringify({ conversation_type: supportType }),
          });
          supportIdRef.current = conversation.conversation_id;
          setSelectedId(conversation.conversation_id);
        } catch (err) {
          setError(err.message || "Unable to open support chat.");
        }
      }
      await loadConversations();
    })();
  }, [role, loadConversations]);

  // Real-time list refresh from the parent or internal inbox socket.
  useEffect(() => {
    if (effectiveTick) loadConversations();
  }, [effectiveTick, loadConversations]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return undefined;
    }

    let cancelled = false;
    setThreadLoading(true);
    apiRequest(`/chat/conversations/${selectedId}/messages?page=1&page_size=100`)
      .then((data) => { if (!cancelled) setMessages(data.messages || []); })
      .catch((err) => { if (!cancelled) setError(err.message || "Unable to load messages."); })
      .finally(() => { if (!cancelled) setThreadLoading(false); });

    const markRead = () => apiRequest(`/chat/conversations/${selectedId}/read`, { method: "PATCH" })
      .then(() => loadConversations())
      .catch(() => {});

    const socket = new WebSocket(websocketUrl(selectedId));
    socket.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.type === "message" && payload.message) {
        setMessages((current) => current.some((item) => item.message_id === payload.message.message_id)
          ? current
          : [...current, payload.message]);
        // A message that arrives while this thread is open is read immediately.
        if (payload.message.sender_role !== role) markRead();
      } else if (payload.type === "translation" && payload.message) {
        // A message's translation, made just after it was sent
        const update = payload.message;
        setMessages((current) => current.map((item) => (item.message_id === update.message_id
          ? {
            ...item,
            original_language: update.original_language,
            translations: update.translations,
            translation_status: update.translation_status,
          }
          : item)));
      } else if ((payload.type === "status" || payload.type === "chat_status") && payload.status) {
        // Real-time status update for conversation
        const targetId = payload.conversation_id || selectedId;
        setConversations((current) => current.map((item) => (
          item.conversation_id === targetId
            ? { ...item, status: payload.status, updated_at: payload.updated_at || item.updated_at }
            : item
        )));
      } else if (payload.type === "read") {
        setConversations((current) => current.map((item) => (
          item.conversation_id === selectedId
            ? { ...item, unread_count: 0 }
            : item
        )));
      }
    };


    markRead();

    return () => {
      cancelled = true;
      if (socket.readyState === WebSocket.OPEN) socket.close();
      else socket.onopen = () => socket.close();
    };
  }, [selectedId, loadConversations, role]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Split inbox (admin, partner): only the selected group. Travelers see all
  // their conversations in one list. Admin never sees private traveler_partner chats.
  const inAudience = useMemo(() => {
    if (role === "admin") {
      return conversations.filter(
        (item) => item.participant?.role === audience && (item.conversation_type === "traveler_admin" || item.conversation_type === "partner_admin")
      );
    }
    return audience ? conversations.filter((item) => item.participant?.role === audience) : conversations;
  }, [audience, conversations, role]);

  const audienceStats = useMemo(() => {
    const stats = {};
    (audiences || []).forEach(({ key }) => { stats[key] = { total: 0, unread: 0 }; });
    conversations.forEach((item) => {
      if (role === "admin" && item.conversation_type === "traveler_partner") return;
      const s = stats[item.participant?.role];
      if (!s) return;
      s.total += 1;
      s.unread += item.unread_count || 0;
    });
    return stats;
  }, [audiences, conversations, role]);

  useEffect(() => {
    if (role === "admin" && selected && selected.conversation_type === "traveler_partner") {
      setSelectedId(null);
    }
  }, [role, selected]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inAudience.filter((item) => {
      if (activeTab !== "all" && (item.status || "open") !== activeTab) return false;
      if (!query) return true;
      return participantLabel(item).toLowerCase().includes(query)
        || (item.last_message || "").toLowerCase().includes(query)
        || (previewText(item, readLang, role) || "").toLowerCase().includes(query)
        || String(item.conversation_id).includes(query)
        || (item.booking_id || "").toLowerCase().includes(query);
    });
  }, [activeTab, inAudience, search, readLang, role]);

  const counts = useMemo(() => {
    const c = { all: inAudience.length, open: 0, in_progress: 0, resolved_by_partner: 0, completed: 0 };
    inAudience.forEach((item) => { c[item.status || "open"] = (c[item.status || "open"] || 0) + 1; });
    return c;
  }, [inAudience]);

  const isRtl = () => panelRef.current && getComputedStyle(panelRef.current).direction === "rtl";

  // Drag the divider between the list and the thread.
  const startListResize = (event) => {
    const start = listWidth;
    const flip = isRtl() ? -1 : 1;
    const maxW = Math.min(LIST_MAX, (panelRef.current?.offsetWidth || 1000) - THREAD_MIN);
    let latest = start;
    trackDrag(event, "col-resize", (dx) => {
      latest = Math.round(clamp(start + dx * flip, LIST_MIN, maxW));
      setListWidth(latest);
    }, () => writePref(LIST_W_KEY, latest));
  };

  // Drag the corner grip. The popup stays centred, so it grows by twice the
  // pointer movement to keep the corner under the cursor.
  const startPopupResize = (event) => {
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    const flip = isRtl() ? -1 : 1;
    let latest = { w: rect.width, h: rect.height };
    setMaximized(false);
    trackDrag(event, isRtl() ? "nesw-resize" : "nwse-resize", (dx, dy) => {
      latest = clampPopupSize({ w: rect.width + 2 * dx * flip, h: rect.height + 2 * dy });
      setPopupSize(latest);
    }, () => writePref(SIZE_KEY, latest));
  };

  const switchAudience = (key) => {
    setAudience(key);
    setActiveTab("all");
    // Partner going back to "iCruise Support" lands straight in their support thread.
    setSelectedId(key === "admin" ? supportIdRef.current : null);
    setActionMessage("");
  };

  const sendingRef = useRef(false);

  const sendReply = async () => {
    const content = reply.trim();
    if (!content || !selectedId || sending || sendingRef.current || selected?.status === "completed") return;
    sendingRef.current = true;
    setSending(true);
    setReply("");
    setError("");
    try {
      const message = await apiRequest(`/chat/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: content }),
      });
      setMessages((current) => current.some((item) => item.message_id === message.message_id)
        ? current
        : [...current, message]);
      await loadConversations();
    } catch (err) {
      setError(err.message || "Unable to send the message.");
      setReply(content);
    } finally {
      setSending(false);
      sendingRef.current = false;
    }
  };

  const runAdminAction = async (path, body, successText) => {
    setError("");
    setActionMessage("");
    try {
      const result = await apiRequest(path, { method: path.endsWith("escalate-to-partner") ? "POST" : "PATCH", body: JSON.stringify(body) });
      setActionMessage(typeof successText === "function" ? successText(result) : successText);
      await loadConversations();
      return result;
    } catch (err) {
      setError(err.message || "Action failed.");
      throw err;
    }
  };

  const updateStatus = async (status) => {
    if (!isAdmin) return;
    try {
      await runAdminAction(`/chat/conversations/${selectedId}/status`, { status }, `Marked as ${STATUS_STYLE[status]?.label || status}.`);
      setConversations((current) => current.map((c) => (
        c.conversation_id === selectedId ? { ...c, status } : c
      )));
    } catch {
      // Handled in runAdminAction
    }
  };
  const updatePriority = (priority) =>
    runAdminAction(`/chat/conversations/${selectedId}/priority`, { priority }, `Priority changed to ${priority}.`);
  const escalate = async () => {
    const bookingId = bookingReference.trim();
    if (!bookingId || !selectedId) return;
    try {
      await runAdminAction(
        `/chat/conversations/${selectedId}/escalate-to-partner`,
        { booking_id: bookingId, action_required: escalateAction.trim() || undefined },
        (r) => (r.created
          ? `Escalated to partner conversation #${r.partner_conversation_id} with traveler inquiry and required action.`
          : `Partner conversation #${r.partner_conversation_id} already exists.`)
      );
      setBookingReference("");
      setEscalateAction("");
    } catch {
      // Handled in runAdminAction
    }
  };

  const submitPartnerResolution = async () => {
    const summary = resolutionSummary.trim();
    if (!summary || !selectedId || resolving) return;
    setError("");
    setActionMessage("");
    try {
      setResolving(true);
      await apiRequest(`/chat/conversations/${selectedId}/resolve`, {
        method: "POST",
        body: JSON.stringify({ resolution_summary: summary }),
      });
      setShowResolveModal(false);
      setResolutionSummary("");
      setActionMessage("Marked as resolved. Notification sent to Admin for review.");
      setConversations((current) => current.map((c) => (
        c.conversation_id === selectedId
          ? { ...c, status: "resolved_by_partner", resolution_summary: summary }
          : c
      )));
      await loadConversations();
    } catch (err) {
      setError(err.message || "Failed to submit resolution.");
    } finally {
      setResolving(false);
    }
  };

  const acceptResolution = async () => {
    if (!selectedId || reviewingAction) return;
    setError("");
    setActionMessage("");
    try {
      setReviewingAction(true);
      await apiRequest(`/chat/conversations/${selectedId}/accept-resolution`, {
        method: "POST",
      });
      setActionMessage("Resolution accepted. Conversation is now marked as Completed.");
      setConversations((current) => current.map((c) => (
        c.conversation_id === selectedId ? { ...c, status: "completed" } : c
      )));
      await loadConversations();
    } catch (err) {
      setError(err.message || "Failed to accept resolution.");
    } finally {
      setReviewingAction(false);
    }
  };

  const requestFurtherAction = async () => {
    const reason = furtherActionReason.trim();
    if (!reason || !selectedId || reviewingAction) return;
    setError("");
    setActionMessage("");
    try {
      setReviewingAction(true);
      await apiRequest(`/chat/conversations/${selectedId}/request-further-action`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setShowFurtherActionModal(false);
      setFurtherActionReason("");
      setActionMessage("Further action requested. Status moved back to In Progress.");
      setConversations((current) => current.map((c) => (
        c.conversation_id === selectedId ? { ...c, status: "in_progress" } : c
      )));
      await loadConversations();
    } catch (err) {
      setError(err.message || "Failed to request further action.");
    } finally {
      setReviewingAction(false);
    }
  };

  const startNewChat = async (bookingId = null) => {
    if (startingNewChat) return;
    try {
      setStartingNewChat(true);
      setError("");
      const body = {
        conversation_type: "traveler_admin",
        force_new: true,
      };
      const bId = bookingId || selected?.booking_id;
      if (bId) {
        body.booking_id = bId;
      }
      const newConv = await apiRequest("/chat/conversations", {
        method: "POST",
        body: JSON.stringify(body),
      });
      await loadConversations();
      setSelectedId(newConv.conversation_id);
      setActiveTab("all");
      setActionMessage(
        bId
          ? `New conversation started for booking ${bId}.`
          : "New conversation started with iCruise Support."
      );
    } catch (err) {
      setError(err.message || "Failed to start new chat.");
    } finally {
      setStartingNewChat(false);
    }
  };

  const handleBookingClick = (bookingId) => {
    if (!bookingId) return;
    onClose?.();
    const cleanId = String(bookingId).trim();
    if (role === "admin") {
      navigate(`/bookings?id=${encodeURIComponent(cleanId)}&bookingId=${encodeURIComponent(cleanId)}&highlight=${encodeURIComponent(cleanId)}&section=bookings`);
    } else if (role === "traveler" || role === "traveller" || role === "user") {
      navigate(`/dashboardTraveller?booking=${encodeURIComponent(cleanId)}&bookingId=${encodeURIComponent(cleanId)}&id=${encodeURIComponent(cleanId)}&highlight=${encodeURIComponent(cleanId)}&tab=My%20Bookings`);
    } else {
      navigate(`/partner/bookings?id=${encodeURIComponent(cleanId)}&bookingId=${encodeURIComponent(cleanId)}&highlight=${encodeURIComponent(cleanId)}&section=bookings`);
    }
  };

  return (
    <MotionDiv
      initial={{ opacity: 0, y: 20, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.98 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="iCruise Support Center"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={panelRef}
        className="relative bg-white w-full h-[85vh] sm:w-[var(--chat-w)] sm:h-[var(--chat-h)] max-w-full max-h-full rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        style={{
          "--chat-w": maximized ? "100%" : `${popupSize.w}px`,
          "--chat-h": maximized ? "100%" : `${popupSize.h}px`,
          "--list-w": `${listWidth}px`,
        }}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#4F6BFF] to-[#8A3FF0] px-5 sm:px-6 py-4 flex items-center justify-between text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <MessageSquare size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold leading-tight truncate">iCruise Support Center</h2>
              <p className="text-xs text-white/80 truncate">{HEADER_SUBTITLE[role] || "Chat with our support team"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setMaximized((v) => !v)}
              className="hidden sm:flex h-8 w-8 rounded-full bg-white/20 hover:bg-white/30 items-center justify-center"
              aria-label={maximized ? "Restore chat size" : "Maximize chat"}
              title={maximized ? "Restore size" : "Maximize"}
            >
              {maximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button onClick={onClose} className="h-8 w-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center" aria-label="Close support center">
              <X size={16} />
            </button>
          </div>
        </div>

        {error && <div className="px-4 py-2 bg-red-50 text-red-700 text-sm flex items-center gap-2"><AlertTriangle size={15} /> {error}</div>}
        {actionMessage && <div className="px-4 py-2 bg-green-50 text-green-700 text-sm">{actionMessage}</div>}

        <div className="flex flex-1 min-h-0">
          {/* Conversation list */}
          <div className={`${selected ? "hidden sm:flex" : "flex"} w-full sm:w-[var(--list-w)] shrink-0 flex-col min-h-0`}>
            {/* Split inbox switch — admin: Travelers / Partners,
                partner: iCruise Support / Travelers */}
            {audiences && (
              <div className="px-3 pt-3 shrink-0">
                <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl" role="tablist" aria-label="Chat audience">
                  {audiences.map(({ key, label, icon }) => {
                    const Icon = icon;
                    const active = audience === key;
                    const stats = audienceStats[key];
                    return (
                      <button
                        key={key}
                        role="tab"
                        aria-selected={active}
                        onClick={() => switchAudience(key)}
                        className={`relative flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-[13px] font-semibold transition-all ${active ? "bg-white text-[#5B4CE8] shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
                      >
                        <Icon size={15} className="shrink-0" />
                        <span className="truncate">{label}</span>
                        <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${active ? "bg-[#5B4CE8]/10 text-[#5B4CE8]" : "bg-gray-200 text-gray-500"}`}>
                          {stats.total}
                        </span>
                        {stats.unread > 0 && (
                          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                            {stats.unread > 9 ? "9+" : stats.unread}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {role === "traveler" && (
              <div className="px-3 pt-3 pb-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startNewChat()}
                  disabled={startingNewChat}
                  className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#3869EB] text-white hover:bg-blue-700 shadow-sm transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {startingNewChat ? <Loader2 size={13} className="animate-spin" /> : <MessageSquarePlus size={14} />}
                  {readLang === "ar" ? "بدء محادثة دعم جديدة" : "Start New Support Chat"}
                </button>
              </div>
            )}
            <div className="p-3 shrink-0">
              <SearchSuggest value={search} onChange={setSearch} rows={inAudience} fields={CHAT_SEARCH_FIELDS}>
                {(input) => (
                  <div className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2 border border-gray-100">
                    <Search size={15} className="text-gray-400 shrink-0" />
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={activeAudience?.search || "Search"}
                      aria-label={activeAudience?.search || "Search conversations"}
                      className="bg-transparent outline-none text-sm w-full text-gray-600" {...input} />
                  </div>
                )}
              </SearchSuggest>
            </div>
            {/* Status filter — chips wrap instead of clipping when the pane is narrow */}
            <div className="flex flex-wrap gap-1.5 px-3 pb-3 border-b border-gray-100 shrink-0">
              {STATUS_TABS.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold whitespace-nowrap transition-colors ${active ? "bg-[#5B4CE8] border-[#5B4CE8] text-white" : "bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:text-gray-800"}`}
                  >
                    {tab.label}
                    <span className={`min-w-[18px] rounded-full px-1.5 text-[10px] font-bold leading-[18px] text-center ${active ? "bg-white/25 text-white" : "bg-gray-100 text-gray-500"}`}>
                      {counts[tab.key] || 0}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="h-full flex items-center justify-center text-gray-400"><Loader2 className="animate-spin" /></div>
              ) : filtered.length === 0 ? (
                <p className="p-6 text-center text-sm text-gray-400">
                  {activeAudience && inAudience.length === 0
                    ? activeAudience.empty
                    : "No conversations in this view."}
                </p>
              ) : filtered.map((item) => {
                const isSelected = selectedId === item.conversation_id;
                const hasUnread = (item.unread_count || 0) > 0;
                return (
                  <button
                    key={item.conversation_id}
                    onClick={() => { setSelectedId(item.conversation_id); setActionMessage(""); }}
                    className={`w-full text-left px-3 py-3 border-b border-gray-50 transition-colors ${
                      isSelected
                        ? "bg-indigo-50/80 border-s-4 border-s-[#5B4CE8]"
                        : hasUnread
                        ? "bg-blue-50/50 hover:bg-blue-50/80 border-s-4 border-s-[#3869EB]"
                        : "hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="relative shrink-0">
                        <Avatar name={participantLabel(item)} />
                        {hasUnread && (
                          <span
                            className="absolute -top-0.5 -end-0.5 w-3 h-3 rounded-full bg-red-500 ring-2 ring-white animate-pulse"
                            title="New messages"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className={`text-sm truncate ${hasUnread ? "font-bold text-[#1a1a2e]" : "font-semibold text-[#1a1a2e]"}`}>
                              <HighlightText text={participantLabel(item)} query={search} />
                            </p>
                            {hasUnread && (
                              <span className="w-2 h-2 rounded-full bg-[#3869EB] shrink-0" title="Unread" />
                            )}
                          </div>
                          <span className={`text-[11px] shrink-0 ${hasUnread ? "text-[#3869EB] font-semibold" : "text-gray-400"}`}>
                            {timeAgo(item.last_message_timestamp || item.updated_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p dir="auto" className={`text-xs truncate text-start ${hasUnread ? "text-[#1a1a2e] font-semibold" : "text-gray-400"}`}>
                            {previewText(item, readLang, role) || "No messages yet"}
                          </p>
                          {hasUnread && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 shadow-sm animate-pulse">
                              {item.unread_count > 9 ? "9+" : item.unread_count}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between mt-1.5 flex-wrap gap-1">
                          <span className="text-[11px] text-gray-500">
                            {participantSubLabel(item, role)} · #{item.conversation_id}
                          </span>
                          <StatusBadge status={item.status} />
                        </div>
                        {item.booking_id && (
                          <div className="mt-1">
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                handleBookingClick(item.booking_id);
                              }}
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-100 hover:bg-blue-100 hover:underline cursor-pointer transition-colors"
                              title={`View booking ${item.booking_id}`}
                            >
                              Booking: {item.booking_id}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Drag to resize the list pane */}
          <div
            onPointerDown={startListResize}
            onDoubleClick={() => { setListWidth(320); writePref(LIST_W_KEY, 320); }}
            className="hidden sm:flex group w-2 shrink-0 cursor-col-resize items-center justify-center border-x border-gray-100 bg-gray-50 hover:bg-indigo-50 touch-none"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize conversation list"
            title="Drag to resize · double-click to reset"
          >
            <span className="h-8 w-0.5 rounded-full bg-gray-300 group-hover:bg-[#5B4CE8]" />
          </div>

          {/* Thread */}
          <div className={`${selected ? "flex" : "hidden sm:flex"} flex-1 min-w-0 items-center justify-center bg-gray-50/40`}>
            {!selected ? (
              <div className="text-center px-6">
                <div className="h-20 w-20 rounded-2xl bg-indigo-100 flex items-center justify-center mx-auto mb-4"><MessageCircle size={34} className="text-[#3869EB]" /></div>
                <h3 className="text-base font-bold text-[#1a1a2e]">Select a Query to Respond</h3>
                <p className="text-sm text-gray-400 mt-1">Choose from the list on the left</p>
              </div>
            ) : (
              <div className="w-full h-full flex flex-col">
                <div className="px-4 sm:px-5 py-3 border-b border-gray-100 flex items-center gap-3 bg-white flex-wrap">
                  <button onClick={() => setSelectedId(null)} className="sm:hidden text-gray-500" aria-label="Back to conversations"><ArrowLeft size={18} /></button>
                  <Avatar name={participantLabel(selected)} size="h-9 w-9" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-[#1a1a2e] text-sm truncate">{participantLabel(selected)}</p>
                      {selected.booking_id && (
                        <button
                          type="button"
                          onClick={() => handleBookingClick(selected.booking_id)}
                          className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 hover:underline transition-all cursor-pointer"
                          title={`View booking ${selected.booking_id}`}
                        >
                          Booking: {selected.booking_id}
                        </button>
                      )}
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-600">
                        Chat #{selected.conversation_id}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500">{participantSubLabel(selected, role)}</p>
                  </div>
                  {isAdmin ? (
                    <div className="flex items-center gap-2">
                      <select
                        value={selected.status || "open"}
                        onChange={(e) => updateStatus(e.target.value)}
                        className="text-xs font-semibold border border-gray-200 rounded-lg px-2 py-1.5 bg-white outline-none cursor-pointer hover:border-gray-300"
                        title="Change conversation status"
                      >
                        {Object.entries(STATUS_STYLE)
                          .filter(([key]) => key !== "resolved_by_partner" || selected.status === "resolved_by_partner")
                          .map(([key, s]) => (
                            <option key={key} value={key}>{s.label}</option>
                          ))}
                      </select>
                      {isAdmin && selected.conversation_type === "traveler_admin" && (
                        selected.status === "completed" ? (
                          selected.priority === "high" ? (
                            <span className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 bg-red-50">
                              High priority
                            </span>
                          ) : null
                        ) : (
                          <button
                            onClick={() => updatePriority(selected.priority === "high" ? "normal" : "high")}
                            className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${
                              selected.priority === "high"
                                ? "border-red-200 text-red-600 bg-red-50"
                                : "border-indigo-200 text-indigo-700"
                            }`}
                          >
                            {selected.priority === "high" ? "High priority" : "Mark high priority"}
                          </button>
                        )
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {isPartner && selected.status !== "completed" && selected.status !== "resolved_by_partner" && (
                        <button
                          type="button"
                          onClick={() => setShowResolveModal(true)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-purple-600 text-white hover:bg-purple-700 shadow-sm transition-colors flex items-center gap-1.5"
                        >
                          <CheckCircle2 size={13} /> Mark as Resolved & Notify Admin
                        </button>
                      )}
                      <StatusBadge status={selected.status} />
                    </div>
                  )}
                </div>

                {isAdmin && selected.status === "resolved_by_partner" && (
                  <div className="px-4 sm:px-5 py-3 bg-purple-50 border-b border-purple-200">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex-1 min-w-[200px]">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-purple-600 animate-pulse" />
                          <p className="text-xs font-bold text-purple-900 uppercase tracking-wide">
                            Partner Resolution Submitted
                          </p>
                        </div>
                        {selected.resolution_summary ? (
                          <p className="text-xs text-purple-900 mt-1.5 bg-white/80 p-2.5 rounded-lg border border-purple-200 leading-relaxed">
                            <span className="font-semibold text-purple-950">Resolution Summary: </span>{selected.resolution_summary}
                          </p>
                        ) : (
                          <p className="text-xs text-purple-700 mt-1">
                            The partner has resolved this query and notified admin for review.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 mt-1">
                        <button
                          type="button"
                          onClick={acceptResolution}
                          disabled={reviewingAction}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 size={14} /> Accept Resolution
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFurtherActionModal(true)}
                          disabled={reviewingAction}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <AlertTriangle size={14} /> Request Further Action
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {isPartner && selected.status === "resolved_by_partner" && (
                  <div className="px-4 sm:px-5 py-2.5 bg-purple-50 border-b border-purple-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-purple-600 shrink-0" />
                      <p className="text-xs font-medium text-purple-900">
                        Resolution submitted to Admin for review. Waiting for Admin verification.
                      </p>
                    </div>
                  </div>
                )}

                {isAdmin && selected.conversation_type === "traveler_admin" && selected.priority === "high" && selected.status !== "completed" && selected.status !== "resolved_by_partner" && (
                  <div className="px-4 sm:px-5 py-2.5 bg-amber-50 border-b border-amber-100 flex flex-col gap-2">
                    <div className="flex gap-2">
                      <input
                        value={bookingReference}
                        onChange={(event) => setBookingReference(event.target.value)}
                        placeholder="Booking reference to escalate to partner"
                        className="flex-1 min-w-0 rounded-lg border border-amber-200 px-3 py-1.5 text-sm outline-none bg-white"
                      />
                      <button
                        onClick={escalate}
                        disabled={!bookingReference.trim()}
                        className="bg-amber-600 hover:bg-amber-700 text-white rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-50 transition-colors"
                      >
                        Escalate
                      </button>
                    </div>
                    <input
                      value={escalateAction}
                      onChange={(event) => setEscalateAction(event.target.value)}
                      placeholder="Required action for partner (optional note)"
                      className="rounded-lg border border-amber-200 px-3 py-1.5 text-xs outline-none bg-white text-gray-700"
                    />
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                  {threadLoading ? (
                    <div className="h-full flex items-center justify-center text-gray-400"><Loader2 className="animate-spin" /></div>
                  ) : messages.length === 0 ? (
                    <p className="text-sm text-center text-gray-400 mt-8">
                      {selected.participant?.role === "admin" ? "Send us a message — our support team will reply here." : "No messages yet."}
                    </p>
                  ) : (
                    messages
                      .filter((message) => {
                        if (role === "admin" && (
                          (message.message || "").includes("has been escalated to our cruise partner") ||
                          (message.message || "").includes("has been forwarded to our cruise partner")
                        )) {
                          return false;
                        }
                        return true;
                      })
                      .map((message) => {
                      const mine = message.sender_role === role;
                      return (
                        <div key={message.message_id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[78%] rounded-2xl px-4 py-2.5 ${mine ? "bg-[#3869EB] text-white rounded-br-sm" : "bg-white text-[#313131] border border-gray-100 rounded-tl-sm"}`}>
                            {!mine && <p className="text-[11px] font-semibold opacity-70 mb-1">{message.sender_role === "admin" ? "iCruise Support" : message.sender}</p>}
                            <MessageBody message={message} mine={mine} readLang={readLang}
                              flipped={flipped.has(message.message_id)} onFlip={() => flip(message.message_id)}
                              onBookingClick={handleBookingClick} viewerRole={role} />
                            <p className="text-[10px] opacity-60 mt-1 text-right">{messageTime(message.created_at)}{mine && message.is_read ? " · Seen" : ""}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={endRef} />
                </div>
                {selected.status === "completed" ? (
                  <div className="p-3 sm:p-4 border-t border-gray-100 bg-gray-50 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2 text-gray-500">
                      <Lock size={16} className="text-gray-400 shrink-0" />
                      <span>
                        {readLang === "ar"
                          ? "هذه المحادثة مكتملة وللقراءة فقط."
                          : "This conversation has been completed and is now read-only."}
                      </span>
                    </div>
                    {role === "traveler" && (
                      <button
                        type="button"
                        onClick={() => startNewChat(selected.booking_id)}
                        disabled={startingNewChat}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#3869EB] text-white hover:bg-blue-700 shadow-sm transition-colors flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                      >
                        {startingNewChat ? <Loader2 size={13} className="animate-spin" /> : <MessageSquarePlus size={14} />}
                        {readLang === "ar" ? "بدء محادثة جديدة" : "Start New Chat"}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 sm:p-4 border-t border-gray-100 bg-white flex items-center gap-2">
                    <input
                      value={reply}
                      maxLength={2000}
                      onChange={(event) => setReply(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          sendReply();
                        }
                      }}
                      placeholder={`Message ${participantLabel(selected)}...`}
                      className="flex-1 bg-gray-50 border border-gray-100 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-indigo-300"
                      disabled={sending}
                    />
                    <button
                      onClick={sendReply}
                      disabled={!reply.trim() || sending}
                      className="bg-[#3869EB] text-white p-2.5 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors"
                      aria-label="Send"
                    >
                      {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    </button>
                  </div>
                )}

              </div>
            )}
          </div>
        </div>

        {/* Corner grip — drag to resize the whole popup */}
        {!maximized && (
          <div
            onPointerDown={startPopupResize}
            className="hidden sm:block absolute bottom-0 end-0 h-4 w-4 cursor-nwse-resize rtl:cursor-nesw-resize touch-none z-10"
            role="separator"
            aria-label="Resize chat window"
            title="Drag to resize"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4 text-gray-400 rtl:-scale-x-100" aria-hidden="true">
              <path d="M15 6L6 15M15 10.5L10.5 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
        )}
        {/* Partner Resolve Modal */}
        {showResolveModal && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="font-bold text-[#1a1a2e] text-base flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-purple-600" />
                  Mark as Resolved & Notify Admin
                </h3>
                <button
                  type="button"
                  onClick={() => { setShowResolveModal(false); setResolutionSummary(""); }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="text-xs text-gray-500">
                Provide a clear summary of how this booking issue was addressed. The Admin will review your resolution before completing the conversation.
              </p>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Resolution Summary <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={resolutionSummary}
                  onChange={(e) => setResolutionSummary(e.target.value)}
                  placeholder="e.g., Cabin upgraded to Suite on deck 4, itinerary confirmed with guest..."
                  rows={4}
                  className="w-full text-sm rounded-xl border border-gray-200 p-3 outline-none focus:border-purple-500 resize-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => { setShowResolveModal(false); setResolutionSummary(""); }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100"
                  disabled={resolving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={submitPartnerResolution}
                  disabled={!resolutionSummary.trim() || resolving}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {resolving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  Submit & Notify Admin
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Admin Request Further Action Modal */}
        {showFurtherActionModal && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="font-bold text-[#1a1a2e] text-base flex items-center gap-2">
                  <AlertTriangle size={18} className="text-amber-600" />
                  Request Further Action
                </h3>
                <button
                  type="button"
                  onClick={() => { setShowFurtherActionModal(false); setFurtherActionReason(""); }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="text-xs text-gray-500">
                Specify what additional steps or clarification the cruise partner must provide. The status will return to In Progress.
              </p>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Reason / Action Required <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={furtherActionReason}
                  onChange={(e) => setFurtherActionReason(e.target.value)}
                  placeholder="e.g., Please provide the new cabin number and booking voucher copy..."
                  rows={4}
                  className="w-full text-sm rounded-xl border border-gray-200 p-3 outline-none focus:border-amber-500 resize-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => { setShowFurtherActionModal(false); setFurtherActionReason(""); }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100"
                  disabled={reviewingAction}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={requestFurtherAction}
                  disabled={!furtherActionReason.trim() || reviewingAction}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {reviewingAction ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  Send to Partner
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionDiv>
  );
}
