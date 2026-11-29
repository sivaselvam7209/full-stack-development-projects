import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, Search, MessageCircle, MessageSquare, Send, Loader2, ArrowLeft, AlertTriangle,
  Users, Building2, Maximize2, Minimize2, Headset, Languages,
} from "lucide-react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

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
  { key: "all",         label: "All" },
  { key: "open",        label: "Open" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed",   label: "Completed" },
];
const STATUS_STYLE = {
  open:        { label: "Open",        cls: "bg-amber-100 text-amber-700" },
  in_progress: { label: "In Progress", cls: "bg-blue-100 text-blue-600" },
  completed:   { label: "Completed",   cls: "bg-emerald-100 text-emerald-700" },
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

// The conversation list's last-message preview, in the reader's language
function previewText(item, readLang, role) {
  const translations = item.last_message_translations || {};
  const mine = item.last_message_sender_role === role;
  if (!mine && item.last_message_language && item.last_message_language !== readLang && translations[readLang]) {
    return translations[readLang];
  }
  return item.last_message;
}

function MessageBody({ message, mine, readLang, flipped, onFlip }) {
  const { t } = useTranslation();
  const label = (key) => t(key, { lng: readLang });
  const view = readerView(message, readLang, mine);
  const meta = mine ? "text-white/75" : "text-gray-400";
  const labelDir = readLang === "ar" ? "rtl" : "ltr";   // labels read in the reader's language
  const link = `font-semibold hover:underline underline-offset-2 cursor-pointer ${mine ? "text-white" : "text-[#3869EB]"}`;
  return (
    <>
      <p dir="auto" className="text-sm whitespace-pre-wrap break-words">
        {view.translatedFrom && flipped ? view.original : view.text}
      </p>
      {view.sentTranslation && flipped && (
        <p dir="auto" className={`mt-1.5 pt-1.5 border-t text-sm whitespace-pre-wrap break-words ${mine ? "border-white/25 text-white/90" : "border-gray-100"}`}>
          {view.sentTranslation.text}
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
export default function SupportCenterChat({ onClose, liveTick = 0 }) {
  const [role, setRole] = useState(storedRole);
  const isAdmin = role === "admin";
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

  // sessionStorage is per tab — if the role isn't there (e.g. a new tab),
  // ask the server who is logged in instead of falling back to the wrong view.
  useEffect(() => {
    if (role) return;
    apiRequest("/auth/me")
      .then((me) => {
        const r = String(me?.role || "").toLowerCase();
        if (r) setRole(r === "user" ? "traveler" : r);
      })
      .catch(() => {});
  }, [role]);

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
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const endRef = useRef(null);

  const selected = conversations.find((item) => item.conversation_id === selectedId) || null;

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest("/chat/conversations");
      setConversations(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Unable to load conversations.");
    } finally {
      setLoading(false);
    }
  }, []);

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

  // Real-time list refresh from the parent's inbox socket.
  useEffect(() => {
    if (liveTick) loadConversations();
  }, [liveTick, loadConversations]);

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
  // their conversations in one list.
  const inAudience = useMemo(
    () => (audience ? conversations.filter((item) => item.participant?.role === audience) : conversations),
    [audience, conversations]
  );

  const audienceStats = useMemo(() => {
    const stats = {};
    (audiences || []).forEach(({ key }) => { stats[key] = { total: 0, unread: 0 }; });
    conversations.forEach((item) => {
      const s = stats[item.participant?.role];
      if (!s) return;
      s.total += 1;
      s.unread += item.unread_count || 0;
    });
    return stats;
  }, [audiences, conversations]);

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
    const c = { all: inAudience.length, open: 0, in_progress: 0, completed: 0 };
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

  const sendReply = async () => {
    const content = reply.trim();
    if (!content || !selectedId || sending) return;
    setSending(true);
    setError("");
    try {
      const message = await apiRequest(`/chat/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: content }),
      });
      setMessages((current) => current.some((item) => item.message_id === message.message_id)
        ? current
        : [...current, message]);
      setReply("");
      await loadConversations();
    } catch (err) {
      setError(err.message || "Unable to send the message.");
    } finally {
      setSending(false);
    }
  };

  const runAdminAction = async (path, body, successText) => {
    setError("");
    setActionMessage("");
    try {
      const result = await apiRequest(path, { method: path.endsWith("escalate-to-partner") ? "POST" : "PATCH", body: JSON.stringify(body) });
      setActionMessage(typeof successText === "function" ? successText(result) : successText);
      await loadConversations();
    } catch (err) {
      setError(err.message || "Action failed.");
    }
  };

  const updateStatus = (status) =>
    runAdminAction(`/chat/conversations/${selectedId}/status`, { status }, `Marked as ${STATUS_STYLE[status].label}.`);
  const updatePriority = (priority) =>
    runAdminAction(`/chat/conversations/${selectedId}/priority`, { priority }, `Priority changed to ${priority}.`);
  const escalate = async () => {
    const bookingId = bookingReference.trim();
    if (!bookingId || !selectedId) return;
    await runAdminAction(
      `/chat/conversations/${selectedId}/escalate-to-partner`,
      { booking_id: bookingId },
      (r) => (r.created
        ? `Escalated to partner conversation #${r.partner_conversation_id}.`
        : `Partner conversation #${r.partner_conversation_id} already exists.`)
    );
    setBookingReference("");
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
              ) : filtered.map((item) => (
                <button key={item.conversation_id} onClick={() => { setSelectedId(item.conversation_id); setActionMessage(""); }}
                  className={`w-full text-left px-3 py-3 border-b border-gray-50 hover:bg-gray-50 transition-colors ${selectedId === item.conversation_id ? "bg-indigo-50/70" : ""}`}>
                  <div className="flex items-start gap-3">
                    <Avatar name={participantLabel(item)} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#1a1a2e] text-sm truncate"><HighlightText text={participantLabel(item)} query={search} /></p>
                        <span className="text-[11px] text-gray-400 shrink-0">{timeAgo(item.last_message_timestamp || item.updated_at)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p dir="auto" className={`text-xs truncate text-start ${item.unread_count ? "text-[#1a1a2e] font-semibold" : "text-gray-400"}`}>
                          {previewText(item, readLang, role) || "No messages yet"}
                        </p>
                        {item.unread_count > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                            {item.unread_count > 9 ? "9+" : item.unread_count}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between mt-1.5">
                        <span className="text-[11px] text-gray-500">
                          {participantSubLabel(item, role)} · #{item.conversation_id}{item.booking_id ? ` · ${item.booking_id}` : ""}
                        </span>
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                  </div>
                </button>
              ))}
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
                    <p className="font-semibold text-[#1a1a2e] text-sm truncate">{participantLabel(selected)}</p>
                    <p className="text-[11px] text-gray-500">{participantSubLabel(selected, role)} · Chat #{selected.conversation_id}</p>
                  </div>
                  {isAdmin ? (
                    <div className="flex items-center gap-2">
                      <select value={selected.status || "open"} onChange={(e) => updateStatus(e.target.value)}
                        className="text-xs font-semibold border border-gray-200 rounded-lg px-2 py-1.5 bg-white outline-none cursor-pointer">
                        {Object.entries(STATUS_STYLE).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
                      </select>
                      {selected.conversation_type === "traveler_admin" && (
                        <button onClick={() => updatePriority(selected.priority === "high" ? "normal" : "high")}
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${selected.priority === "high" ? "border-red-200 text-red-600 bg-red-50" : "border-indigo-200 text-indigo-700"}`}>
                          {selected.priority === "high" ? "High priority" : "Mark high priority"}
                        </button>
                      )}
                    </div>
                  ) : (
                    <StatusBadge status={selected.status} />
                  )}
                </div>

                {isAdmin && selected.conversation_type === "traveler_admin" && selected.priority === "high" && (
                  <div className="px-4 sm:px-5 py-2.5 bg-amber-50 border-b border-amber-100 flex gap-2">
                    <input value={bookingReference} onChange={(event) => setBookingReference(event.target.value)} placeholder="Booking reference to escalate to partner" className="flex-1 min-w-0 rounded-lg border border-amber-200 px-3 py-1.5 text-sm outline-none" />
                    <button onClick={escalate} disabled={!bookingReference.trim()} className="bg-amber-600 text-white rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-50">Escalate</button>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                  {threadLoading ? (
                    <div className="h-full flex items-center justify-center text-gray-400"><Loader2 className="animate-spin" /></div>
                  ) : messages.length === 0 ? (
                    <p className="text-sm text-center text-gray-400 mt-8">
                      {selected.participant?.role === "admin" ? "Send us a message — our support team will reply here." : "No messages yet."}
                    </p>
                  ) : messages.map((message) => {
                    const mine = message.sender_role === role;
                    return (
                      <div key={message.message_id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[78%] rounded-2xl px-4 py-2.5 ${mine ? "bg-[#3869EB] text-white rounded-br-sm" : "bg-white text-[#313131] border border-gray-100 rounded-tl-sm"}`}>
                          {!mine && <p className="text-[11px] font-semibold opacity-70 mb-1">{message.sender_role === "admin" ? "iCruise Support" : message.sender}</p>}
                          <MessageBody message={message} mine={mine} readLang={readLang}
                            flipped={flipped.has(message.message_id)} onFlip={() => flip(message.message_id)} />
                          <p className="text-[10px] opacity-60 mt-1 text-right">{messageTime(message.created_at)}{mine && message.is_read ? " · Seen" : ""}</p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={endRef} />
                </div>
                <div className="p-3 sm:p-4 border-t border-gray-100 bg-white flex items-center gap-2">
                  <input value={reply} maxLength={2000} onChange={(event) => setReply(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") sendReply(); }}
                    placeholder={`Message ${participantLabel(selected)}...`}
                    className="flex-1 bg-gray-50 border border-gray-100 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-indigo-300" />
                  <button onClick={sendReply} disabled={!reply.trim() || sending} className="bg-[#3869EB] text-white p-2.5 rounded-xl hover:bg-blue-700 disabled:opacity-50" aria-label="Send">
                    {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  </button>
                </div>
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
      </div>
    </MotionDiv>
  );
}
