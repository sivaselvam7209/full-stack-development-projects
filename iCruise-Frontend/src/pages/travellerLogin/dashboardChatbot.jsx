import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { X, Send, Loader2, ArrowLeft, ChevronDown, ChevronRight, Plus, Minus, Check, MessageCircle } from "lucide-react";
import { AnimatePresence } from "framer-motion";
import SupportCenterChat from "../dashboard/SupportCenterChat";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// Quick Action chips on the landing screen. Short labels for the traveler, each
// mapped to the ticket category the rest of the app already uses — so the admin
// side keeps seeing the same (English) category values it always has, regardless
// of which language the chip was shown/tapped in.
const QUICK_ACTIONS = [
  { labelKey: "chat_qa_booking_issue", category: "Booking Issue" },
  { labelKey: "chat_qa_payment",       category: "Payment Issue" },
  { labelKey: "chat_qa_refund",        category: "Refund Query" },
  { labelKey: "chat_qa_eticket",       category: "E-ticket" },
  { labelKey: "chat_qa_my_booking",    category: "My Booking" },
  { labelKey: "chat_qa_other",         category: "Other" },
];

// Ticket-form category dropdown — same English values the admin dashboard
// already filters/displays by; only the shown label is translated.
const CATEGORIES = [
  { value: "Payment Issue", labelKey: "chat_cat_payment_issue" },
  { value: "Booking Issue", labelKey: "chat_qa_booking_issue" },
  { value: "Refund Query",  labelKey: "chat_cat_refund_query" },
  { value: "Account Issue", labelKey: "chat_cat_account_issue" },
  { value: "E-ticket",      labelKey: "chat_cat_eticket_full" },
  { value: "Other",         labelKey: "chat_qa_other" },
];

// Fallback Arabic labels for the FAQ topic list and My-Tickets category column —
// both are driven by admin-entered English category strings (FAQ.category /
// ticket.category), which only translate when the admin also filled in
// category_ar. For the known/standard categories, translate them ourselves so
// the traveler never sees raw English just because that field was left blank.
const CATEGORY_FALLBACK_LABEL_KEYS = {
  "Booking Issue": "chat_qa_booking_issue",
  "Payment Issue": "chat_cat_payment_issue",
  "Payment":       "chat_qa_payment",
  "Refund Query":  "chat_cat_refund_query",
  "Refund":        "chat_qa_refund",
  "Account Issue": "chat_cat_account_issue",
  "E-ticket":      "chat_cat_eticket_full",
  "My Booking":    "chat_qa_my_booking",
  "Other":         "chat_qa_other",
};

const TICKET_STATUS_LABEL_KEYS = {
  open:      "chat_status_open",
  pending:   "chat_status_pending",
  resolved:  "chat_status_resolved",
  escalated: "chat_status_escalated",
};

// Panel size: default, minimum, and where the traveler's own size is remembered.
const DEFAULT_PANEL = { w: 350, h: 500 };
const MIN_PANEL = { w: 320, h: 380 };
const PANEL_SIZE_KEY = "icruise_chatbot_size";

// E-ticket assistance topics — these raise a support ticket and resend the
// e-ticket by email. They do NOT open the e-ticket on screen. The English
// value is what's actually sent as the ticket's issue text (matching the
// admin side); only the display label is translated.
const ETICKET_ISSUES = [
  { value: "E-ticket download issue",             labelKey: "chat_eticket_download_issue" },
  { value: "E-ticket sharing issue",               labelKey: "chat_eticket_sharing_issue" },
  { value: "E-ticket not received after booking",  labelKey: "chat_eticket_not_received" },
  { value: "Other e-ticket issue",                 labelKey: "chat_eticket_other_issue" },
];

// One FAQ row: question, tap to reveal the answer, then "Was this helpful?".
// Shared by the landing-screen FAQ list and the full category browser so both
// look and behave the same.
function FaqItem({ faq, expanded, answer, loading, vote, onToggle, onVote, isAr, t }) {
  const question = (isAr && faq.question_ar) || faq.question;
  return (
    <div
      className={`rounded-2xl overflow-hidden transition-colors ${
        expanded ? "bg-[#EEF3FF] border border-[#D6E2FF]" : "bg-white border border-gray-100 shadow-sm"
      }`}
    >
      <button
        onClick={() => onToggle(faq)}
        className="w-full text-left px-4 py-3 flex items-center justify-between gap-3"
      >
        <span className={`text-[13px] ${expanded ? "text-[#2563EB] font-semibold" : "text-[#141414] font-medium"}`}>
          {question}
        </span>
        <span
          className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
            expanded ? "bg-[#2563EB] text-white" : "bg-gray-100 text-gray-500"
          }`}
        >
          {expanded ? <Minus size={14} /> : <Plus size={14} />}
        </span>
      </button>
      {expanded && (
        <div className="px-4 pb-4 text-[13px] text-[#4B5563] leading-relaxed whitespace-pre-wrap">
          <div className="font-bold text-[#141414] mb-1.5">{t("chat_answer")}</div>
          {loading ? (
            <span className="flex items-center gap-2 text-gray-400">
              <Loader2 size={13} className="animate-spin" /> {t("chat_loading_answer")}
            </span>
          ) : (
            <div>
              {answer || ""}
              {vote ? (
                <div className="mt-4 pt-3 border-t border-[#D6E2FF]">
                  <span className="text-[12px] font-semibold text-[#10B981]">{t("chat_feedback_thanks")}</span>
                </div>
              ) : (
                <div className="mt-4 pt-3 border-t border-[#D6E2FF] flex flex-col gap-2">
                  <span className="text-[12px] font-semibold text-[#141414]">{t("chat_was_helpful")}</span>
                  <div className="flex gap-2">
                    <button
                      onClick={(e) => onVote(faq.faq_id, "yes", e)}
                      className="text-[12px] font-medium px-5 py-1.5 rounded-md border border-[#2563EB] text-[#2563EB] bg-white hover:bg-blue-50 transition"
                    >
                      {t("chat_yes")}
                    </button>
                    <button
                      onClick={(e) => onVote(faq.faq_id, "no", e)}
                      className="text-[12px] font-medium px-5 py-1.5 rounded-md border border-gray-300 text-gray-500 bg-white hover:bg-gray-50 transition"
                    >
                      {t("chat_no")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// -- tiny fetch helpers (cookie-session auth) --------------------------------
const getAcceptLanguage = () => document.documentElement.lang?.startsWith("ar") ? "ar" : "en";

async function apiGet(path) {
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    headers: { "Accept-Language": getAcceptLanguage() },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
  return data;
}
async function apiPost(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "Accept-Language": getAcceptLanguage(),
    },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
  return data;
}
async function apiPostNoBody(path) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Accept-Language": getAcceptLanguage() },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
  return data;
}

// Traveler-side AGENTIC support assistant. Sends messages to the backend agent
// (which inspects real booking/refund/payment data), and also exposes FAQ Issues,
// My Tickets, and a guided E-ticket assistance flow.
export default function DashboardChatbot({ onClose, userName, chatUnread = 0 }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const [step, setStep] = useState("chat"); // chat | faq | ticketForm | ticketDetail | myTickets

  const greeting = () => t("chat_greeting", { name: userName || "" });

  // -- main chat ------------------------------------------------------------
  const [messages, setMessages] = useState([{ from: "bot", text: greeting() }]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [started, setStarted] = useState(false);
  const [showSupportCenter, setShowSupportCenter] = useState(false); // live traveler <-> admin chat (separate from this FAQ/ticket bot)
  const endRef = useRef(null);

  // Update greeting immediately if language changes while chat is open
  useEffect(() => {
    setMessages((prev) => {
      const newMsgs = [...prev];
      if (newMsgs.length > 0 && newMsgs[0].from === "bot") {
        // Assume the first message is always the initial greeting
        newMsgs[0] = { ...newMsgs[0], text: greeting() };
      }
      return newMsgs;
    });
  }, [i18n.language, userName, t]);

  // -- E-ticket support sub-flow (ticket opened based on Booking ID) --------
  const [eticketStage, setEticketStage] = useState(null); // null | "issue" | "booking" | "open"
  const [eticketIssue, setEticketIssue] = useState("");
  const [eticketTicketId, setEticketTicketId] = useState(null);

  // -- FAQ Issues (real GET /traveler/support/faqs) -------------------------
  const [faqs, setFaqs] = useState([]);
  const [faqLoading, setFaqLoading] = useState(false);
  const [faqError, setFaqError] = useState(null);
  const [faqCategory, setFaqCategory] = useState(null);       // selected FAQ category (English value; null = show categories)
  const [expandedFaqId, setExpandedFaqId] = useState(null);   // accordion: currently open FAQ
  const [faqAnswers, setFaqAnswers] = useState({});           // { faq_id: { en, ar } } cache
  const [faqFeedback, setFaqFeedback] = useState({});         // { faq_id: "yes" | "no" } cache
  const [answeringFaqId, setAnsweringFaqId] = useState(null); // FAQ whose answer is loading
  // Free-typed questions in the FAQ view (matched to an FAQ, else forwarded to admin)
  const [faqAskInput, setFaqAskInput] = useState("");
  const [faqAsking, setFaqAsking] = useState(false);
  const [faqAsked, setFaqAsked] = useState([]); // [{ q, a }]

  // -- My Tickets (real GET /traveler/support/tickets) ----------------------
  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState(null);

  // -- Ticket detail (real GET/POST /traveler/support/tickets/{id}...) ------
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [ticketChatInput, setTicketChatInput] = useState("");
  const [sendingTicketChat, setSendingTicketChat] = useState(false);

  // -- Structured ticket creation (real POST /traveler/support/tickets) -----
  const [ticketForm, setTicketForm] = useState({ category: "Booking Issue", issue: "", booking_reference: "" });
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [ticketError, setTicketError] = useState(null);
  const [createdTicketId, setCreatedTicketId] = useState(null); // for the success screen

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, sending, step]);

  // -- Resizable panel (drag the top-left corner, like a desktop window) -----
  const [size, setSize] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PANEL_SIZE_KEY) || "null");
      if (saved?.w && saved?.h) return saved;
    } catch { /* ignore bad/absent value */ }
    return { w: DEFAULT_PANEL.w, h: DEFAULT_PANEL.h };
  });
  const resizeRef = useRef(null);

  const clampSize = (w, h) => ({
    w: Math.max(MIN_PANEL.w, Math.min(w, window.innerWidth - 24)),
    h: Math.max(MIN_PANEL.h, Math.min(h, window.innerHeight - 24)),
  });

  const startResize = (e) => {
    e.preventDefault();
    resizeRef.current = { x: e.clientX, y: e.clientY, w: size.w, h: size.h };

    const onMove = (ev) => {
      const s = resizeRef.current;
      if (!s) return;
      // Anchored bottom-right: dragging up/left grows the panel.
      setSize(clampSize(s.w + (s.x - ev.clientX), s.h + (s.y - ev.clientY)));
    };
    const onUp = () => {
      resizeRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setSize((cur) => {
        try { localStorage.setItem(PANEL_SIZE_KEY, JSON.stringify(cur)); } catch { /* ignore */ }
        return cur;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Keep the panel on screen when the browser window shrinks.
  useEffect(() => {
    const onResize = () => setSize((cur) => clampSize(cur.w, cur.h));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const resetSize = () => {
    setSize({ ...DEFAULT_PANEL });
    try { localStorage.setItem(PANEL_SIZE_KEY, JSON.stringify(DEFAULT_PANEL)); } catch { /* ignore */ }
  };

  const loadFaqs = async () => {
    try {
      setFaqLoading(true);
      setFaqError(null);
      const data = await apiGet("/traveler/support/faqs");
      setFaqs(data?.faqs || []);
    } catch (err) {
      setFaqError(err.message || t("chat_couldnt_load_faqs"));
    } finally {
      setFaqLoading(false);
    }
  };

  // Loaded up front — the landing screen lists the FAQ topics, not just the
  // FAQ screen, so this can't wait until the traveler opens that step.
  useEffect(() => {
    loadFaqs();
  }, [i18n.language]); // eslint-disable-line react-hooks/exhaustive-deps

  // Topics (categories) with how many questions each holds, and the Arabic
  // label to show for that category (taken from the first FAQ that has one).
  const faqTopics = (() => {
    const acc = {};
    for (const f of faqs) {
      if (!f.category) continue;
      if (!acc[f.category]) acc[f.category] = { count: 0, categoryAr: f.category_ar || "" };
      acc[f.category].count += 1;
      if (!acc[f.category].categoryAr && f.category_ar) acc[f.category].categoryAr = f.category_ar;
    }
    return Object.entries(acc).map(([topic, v]) => ({ topic, count: v.count, topicAr: v.categoryAr }));
  })();

  const topicLabel = (topic) => {
    const found = faqTopics.find((x) => x.topic === topic);
    // A category_ar that's just a copy of the English value (or has no
    // Arabic characters at all) means the backend's translation attempt
    // failed and silently returned the original — don't trust it.
    const hasRealArabic = found?.topicAr && found.topicAr !== topic && /[؀-ۿ]/.test(found.topicAr);
    if (isAr && hasRealArabic) return found.topicAr;
    if (isAr && CATEGORY_FALLBACK_LABEL_KEYS[topic]) return t(CATEGORY_FALLBACK_LABEL_KEYS[topic]);
    return topic;
  };

  const statusLabel = (s) => {
    const key = TICKET_STATUS_LABEL_KEYS[(s || "").toLowerCase()];
    return key ? t(key) : s;
  };

  useEffect(() => {
    if (step === "myTickets") {
      (async () => {
        try {
          setTicketsLoading(true);
          setTicketsError(null);
          const data = await apiGet("/traveler/support/tickets");
          setTickets(Array.isArray(data) ? data : []);
        } catch (err) {
          setTicketsError(err.message || t("chat_couldnt_load_tickets"));
        } finally {
          setTicketsLoading(false);
        }
      })();
    }
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const push = (from, text) => setMessages((m) => [...m, { from, text }]);

  const askAgent = async (text) => {
    // Send recent turns so the agent has context (e.g. "create the ticket for this").
    const history = messages
      .filter((m) => m.text)
      .slice(-8)
      .map((m) => ({ role: m.from === "user" ? "user" : "assistant", text: m.text }));
    try {
      const data = await apiPost("/traveler/support/agent", { message: text, booking_reference: "", history });
      // A created ticket is shown as an "agent" bubble; a plain answer as "bot".
      push(data.ticket_created ? "agent" : "bot", data.reply || t("chat_agent_noted"));
    } catch {
      push("bot", t("chat_network_error"));
    }
  };

  const relayChat = async (tid, text) => {
    try {
      const d = await apiPostNoBody(`/traveler/support/tickets/${encodeURIComponent(tid)}/chat?message=${encodeURIComponent(text)}`);
      if (d.ai_response) push("bot", d.ai_response);
      if (d.agent_response) push("agent", d.agent_response);
    } catch {
      push("bot", t("chat_network_error"));
    }
  };

  const submitFaqFeedback = async (faq_id, vote, e) => {
    e.stopPropagation();
    // Optimistic: the thank-you replaces the buttons immediately.
    setFaqFeedback((prev) => ({ ...prev, [faq_id]: vote }));
    try {
      await apiPost(`/traveler/support/faqs/${faq_id}/feedback`, { vote });
    } catch (err) {
      console.error(err);
    }
  };

  const chooseCategory = (cat, label) => {
    setStarted(true);
    push("user", label || cat);
    if (cat === "E-ticket") {
      // Not opening the e-ticket — offering e-ticket-related help instead.
      setEticketStage("issue");
      push("bot", t("chat_eticket_help_prompt"));
      return;
    }
    if (cat === "My Booking") {
      push("bot", t("chat_my_booking_prompt"));
      return;
    }
    push("bot", t("chat_generic_category_prompt", { label: (label || cat).toLowerCase() }));
  };

  const chooseEticketIssue = (issue, label) => {
    push("user", label || issue);
    setEticketIssue(issue);
    setEticketStage("booking");
    push("bot", t("chat_eticket_booking_id_prompt"));
  };

  const createEticketTicket = async (bookingRef) => {
    push("user", t("chat_booking_id_label", { ref: bookingRef }));
    setInput("");
    setSending(true);
    try {
      const data = await apiPost("/traveler/support/tickets", {
        category: "E-ticket",
        issue: eticketIssue,
        booking_reference: bookingRef,
      });
      setEticketTicketId(data.ticket_id);
      setEticketStage("open");
      push(
        "agent",
        t("chat_eticket_ticket_created", { id: data.ticket_id }) +
          (data.assigned_to ? t("chat_assigned_to_suffix", { name: data.assigned_to }) : "") + "."
      );
      // The relay resends the e-ticket by email and returns the confirmation.
      await relayChat(data.ticket_id, eticketIssue);
    } catch (err) {
      push("bot", err.message || t("chat_eticket_create_failed"));
    } finally {
      setSending(false);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;

    // E-ticket flow — the Booking ID opens the ticket.
    if (eticketStage === "booking") {
      await createEticketTicket(text);
      return;
    }
    // E-ticket flow — keep chatting on the opened ticket.
    if (eticketStage === "open" && eticketTicketId) {
      push("user", text);
      setInput("");
      setSending(true);
      try {
        await relayChat(eticketTicketId, text);
      } finally {
        setSending(false);
      }
      return;
    }

    // Landing screen "Type Your Question": answer from the FAQs first. A question
    // with no match is forwarded to the admin (the backend raises the alert), so
    // the team can turn it into a new FAQ.
    if (!started) {
      push("user", text);
      setInput("");
      setSending(true);
      try {
        const data = await apiPost("/traveler/support/faqs/ask", { question: text });
        if (data.matched) {
          push("bot", (isAr && data.answer_ar) || data.answer);
        } else {
          push("bot", t("chat_faq_no_match"));
        }
      } catch {
        push("bot", t("chat_network_error"));
      } finally {
        setSending(false);
      }
      return;
    }

    // Default agentic flow.
    setStarted(true);
    push("user", text);
    setInput("");
    setSending(true);
    try {
      await askAgent(text);
    } finally {
      setSending(false);
    }
  };

  // -- FAQ Issues -----------------------------------------------------------
  // Opens the FAQ screen — straight into a topic when one is given.
  const openFaq = (topic = null) => {
    setFaqCategory(typeof topic === "string" ? topic : null);
    setExpandedFaqId(null);
    setFaqAskInput("");
    setStep("faq");
  };

  // Live "related questions" while typing in the FAQ screen. Ranks by how many
  // of the typed words a question covers, so partial words ("how to canc") and
  // out-of-order wording still surface the right FAQs.
  const faqMatches = (() => {
    const term = faqAskInput.trim().toLowerCase();
    if (term.length < 2) return [];
    const words = term.split(/\s+/).filter((w) => w.length > 1);
    return faqs
      .map((f) => {
        const q = (f.question || "").toLowerCase();
        if (q.includes(term)) return { faq: f, score: 100 };
        const hits = words.filter((w) => q.includes(w)).length;
        return { faq: f, score: hits };
      })
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((m) => m.faq);
  })();

  const handleSelectFaq = async (faq) => {
    // Accordion toggle: tapping the open question collapses it.
    if (expandedFaqId === faq.faq_id) {
      setExpandedFaqId(null);
      return;
    }
    setExpandedFaqId(faq.faq_id);
    // Answer already cached (or still loading) — nothing to fetch.
    if (faqAnswers[faq.faq_id] || answeringFaqId) return;
    try {
      setAnsweringFaqId(faq.faq_id);
      const detail = await apiGet(`/traveler/support/faqs/${faq.faq_id}`);
      setFaqAnswers((prev) => ({
        ...prev,
        [faq.faq_id]: {
          en: detail.answer || t("chat_no_answer_available"),
          ar: detail.answer_ar || "",
        },
      }));
    } catch (err) {
      const msg = err.message || t("chat_couldnt_load_answer");
      setFaqAnswers((prev) => ({ ...prev, [faq.faq_id]: { en: msg, ar: msg } }));
    } finally {
      setAnsweringFaqId(null);
    }
  };

  const handleAskFaq = async () => {
    const q = faqAskInput.trim();
    if (!q || faqAsking) return;
    setFaqAsking(true);
    setFaqAskInput("");
    try {
      const data = await apiPost("/traveler/support/faqs/ask", { question: q });
      const a = data.matched
        ? ((isAr && data.answer_ar) || data.answer)
        : t("chat_faq_no_match_ask");
      setFaqAsked((prev) => [...prev, { q, a }]);
    } catch {
      setFaqAsked((prev) => [...prev, { q, a: t("chat_network_error_short") }]);
    } finally {
      setFaqAsking(false);
    }
  };

  // -- My Tickets / Ticket detail -------------------------------------------
  const openMyTickets = () => setStep("myTickets");

  const handleOpenTicketDetail = async (ticket) => {
    setStep("ticketDetail");
    setSelectedTicket(null);
    setTicketChatInput("");
    try {
      setDetailLoading(true);
      const detail = await apiGet(`/traveler/support/tickets/${ticket.ticket_id}`);
      setSelectedTicket(detail);
    } catch (err) {
      setSelectedTicket({ ticket_id: ticket.ticket_id, error: err.message || t("chat_couldnt_load_ticket") });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSendTicketChat = async () => {
    const text = ticketChatInput.trim();
    if (!text || !selectedTicket?.ticket_id || sendingTicketChat) return;
    try {
      setSendingTicketChat(true);
      setTicketChatInput("");
      await apiPostNoBody(`/traveler/support/tickets/${selectedTicket.ticket_id}/chat?message=${encodeURIComponent(text)}`);
      const detail = await apiGet(`/traveler/support/tickets/${selectedTicket.ticket_id}`);
      setSelectedTicket(detail);
    } catch (err) {
      setSelectedTicket((prev) => ({ ...prev, error: err.message || t("chat_couldnt_send_message") }));
    } finally {
      setSendingTicketChat(false);
    }
  };

  // -- Structured ticket creation (fallback when the agent can't resolve it) --
  const openTicketForm = () => {
    const lastUser = [...messages].reverse().find((m) => m.from === "user");
    setTicketForm({ category: "Booking Issue", issue: lastUser?.text || "", booking_reference: "" });
    setTicketError(null);
    setStep("ticketForm");
  };

  const handleCreateTicket = async () => {
    if (!ticketForm.category || !ticketForm.issue.trim() || !ticketForm.booking_reference.trim()) {
      setTicketError(t("chat_fill_issue_details"));
      return;
    }
    try {
      setCreatingTicket(true);
      setTicketError(null);
      const data = await apiPost("/traveler/support/tickets", {
        category: ticketForm.category,
        issue: ticketForm.issue.trim(),
        booking_reference: ticketForm.booking_reference.trim(),
      });
      setCreatedTicketId(data.ticket_id);
      setStep("ticketSuccess");
    } catch (err) {
      setTicketError(err.message || t("chat_couldnt_create_ticket"));
    } finally {
      setCreatingTicket(false);
    }
  };

  const backToChat = () => {
    setStep("chat");
    setCategoryOpen(false);
    setSelectedTicket(null);
  };

  // One step back, wherever the traveler is — sub-screens unwind before the
  // whole screen does, so Back never skips a level or dead-ends.
  const canGoBack = step !== "chat" || started || eticketStage !== null;

  const goBack = () => {
    // FAQ: questions in a topic -> topic list -> home
    if (step === "faq") {
      if (faqCategory !== null) {
        setFaqCategory(null);
        setExpandedFaqId(null);
        setFaqAskInput("");
        return;
      }
      backToChat();
      return;
    }
    // A ticket's chat belongs under My Tickets
    if (step === "ticketDetail") {
      setSelectedTicket(null);
      setStep("myTickets");
      return;
    }
    // My Tickets / Create ticket / ticket created -> home
    if (step !== "chat") {
      backToChat();
      return;
    }
    // On the chat screen: leave the e-ticket flow first, then the conversation
    if (eticketStage !== null) {
      setEticketStage(null);
      setEticketIssue("");
      setEticketTicketId(null);
      return;
    }
    setStarted(false);
  };

  const startNewChat = () => {
    setMessages([{ from: "bot", text: greeting() }]);
    setStarted(false);
    setInput("");
    setEticketStage(null);
    setEticketIssue("");
    setEticketTicketId(null);
    setCreatedTicketId(null);
    setCategoryOpen(false);
    setStep("chat");
  };

  const headerTitle =
    step === "faq" ? t("chat_header_faq_issues") :
    step === "myTickets" ? t("chat_header_my_tickets") :
    step === "ticketDetail" ? (selectedTicket?.ticket_id ? `${t("chat_header_ticket")} ${selectedTicket.ticket_id}` : t("chat_header_ticket")) :
    step === "ticketForm" ? t("chat_header_create_ticket") :
    step === "ticketSuccess" ? t("chat_header_support_ticket") :
    t("chat_header_help_support");

  const placeholder =
    eticketStage === "issue"
      ? t("chat_placeholder_pick_eticket")
      : eticketStage === "booking"
        ? t("chat_placeholder_booking_id")
        : started
          ? t("chat_placeholder_describe")
          : t("chat_placeholder_type_question");

  const selectedCategoryLabel = CATEGORIES.find((c) => c.value === ticketForm.category);

  return (
    // A popup on every screen. Phones: 12px from the sides and bottom, never
    // taller than the visible screen minus 6rem (the page stays in view above
    // it). Tablets / desktop: in the corner at the saved size, never larger
    // than the screen minus a 24px margin. (dvh = the visible height, with the
    // iOS/Android browser bars taken into account.)
    <div
      dir={isAr ? "rtl" : "ltr"}
      style={{ "--chat-w": `${size.w}px`, "--chat-h": `${size.h}px` }}
      className="fixed z-[70] left-3 right-3 bottom-3 h-[min(var(--chat-h),calc(100dvh_-_6rem))] sm:left-auto sm:right-6 sm:bottom-6 sm:w-[min(var(--chat-w),calc(100vw_-_3rem))] sm:h-[min(var(--chat-h),calc(100dvh_-_3rem))] bg-white rounded-2xl shadow-2xl border border-gray-100 flex flex-col overflow-hidden"
    >
      {/* Drag the top-left corner to resize, like a desktop window. The panel
          is always anchored bottom-right (matching its toggle button), so the
          handle stays top-left in both languages -- growing always expands
          up-and-left away from that fixed corner. */}
      <div
        onPointerDown={startResize}
        onDoubleClick={resetSize}
        title={t("chat_drag_resize")}
        className="absolute top-0 left-0 w-5 h-5 z-10 cursor-nwse-resize group hidden sm:block"
      >
        <span className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2 border-white/50 group-hover:border-white rounded-tl-sm" />
      </div>

      {/* Header */}
      <div className="bg-gradient-to-r from-[#041F6C] to-[#0160B5] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 pl-3">
          {canGoBack && (
            <button
              onClick={goBack}
              title={t("pf_back")}
              className="text-white/70 hover:text-white transition-colors shrink-0"
              aria-label={t("pf_back")}
            >
              <ArrowLeft size={16} className={isAr ? "rotate-180" : ""} />
            </button>
          )}
          <div>
            <p className="text-white font-semibold text-sm">{headerTitle}</p>
            <p className="text-white/70 text-[11px]">{t("chat_reply_moment")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowSupportCenter(true)}
            className="relative text-white/70 hover:text-white"
            aria-label="Open real-time support conversations"
            title="Open real-time support"
          >
            <MessageCircle size={18} />
            {chatUnread > 0 && (
              <span className="absolute -top-2 -right-2 min-w-[16px] h-[16px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[9px] font-bold shadow-md animate-pulse">
                {chatUnread > 9 ? "9+" : chatUnread}
              </span>
            )}
          </button>
          <button onClick={onClose} className="text-white/70 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 space-y-2 bg-[#F7F9FC]">

        {step === "chat" && (
          <>
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.from === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] px-3 py-2 rounded-2xl text-[13px] leading-snug whitespace-pre-wrap ${
                    m.from === "user"
                      ? "bg-[#2563EB] text-white rounded-br-sm"
                      : m.from === "agent"
                        ? "bg-[#DFFFF4] text-[#0f5132] rounded-bl-sm"
                        : "bg-white text-[#333] border border-gray-100 rounded-bl-sm"
                  }`}
                >
                  {m.from === "agent" && <span className="block text-[10px] font-semibold text-[#10B981] mb-0.5">{t("chat_support_agent")}</span>}
                  {m.text}
                </div>
              </div>
            ))}

            {/* Landing screen: Quick Action → Chat Conversation → FAQ → actions.
                Everything here is optional; the traveler can just type instead. */}
            {!started && eticketStage === null && (
              <div className="flex flex-col gap-5 pt-3 pb-1">
                {/* 1. Quick Action */}
                <div>
                  <p className="text-[14px] font-bold text-[#141414] mb-2.5 px-1">{t("chat_quick_action")}</p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_ACTIONS.map((a) => (
                      <button
                        key={a.labelKey}
                        onClick={() => chooseCategory(a.category, t(a.labelKey))}
                        className="text-[12px] px-4 py-2 rounded-full border border-[#2563EB] text-[#2563EB] font-medium hover:bg-blue-50 transition"
                      >
                        {t(a.labelKey)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Chat Conversation */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setStarted(true)}
                    className="text-[14px] font-bold text-[#141414] hover:text-[#2563EB] transition-colors px-1"
                  >
                    {t("chat_conversation")}
                  </button>
                  <button
                    onClick={openMyTickets}
                    className="text-[11px] px-2.5 py-1 rounded-full border border-gray-300 text-gray-600 hover:bg-gray-50 transition"
                  >
                    {t("chat_my_tickets")}
                  </button>
                </div>

                {/* 3. FAQ — topics, so the traveler picks their own way in */}
                <div>
                  <div className="flex items-center justify-between mb-2.5 px-1">
                    <p className="text-[14px] font-bold text-[#141414]">{t("chat_faq")}</p>
                    {faqTopics.length > 0 && (
                      <button
                        onClick={openFaq}
                        className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                      >
                        {t("chat_view_all")}
                      </button>
                    )}
                  </div>

                  {faqLoading && faqs.length === 0 ? (
                    <div className="flex justify-center py-2"><Loader2 size={16} className="animate-spin text-gray-400" /></div>
                  ) : faqError ? (
                    <div className="px-1">
                      <p className="text-[12px] text-red-500">{faqError}</p>
                      <button onClick={loadFaqs} className="text-[11px] font-semibold text-[#2563EB] hover:underline mt-1">
                        {t("chat_try_again")}
                      </button>
                    </div>
                  ) : faqTopics.length === 0 ? (
                    <p className="text-[12px] text-gray-400 px-1">{t("chat_no_faqs")}</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {faqTopics.map(({ topic, count }) => (
                        <button
                          key={topic}
                          onClick={() => openFaq(topic)}
                          className="w-full flex items-center justify-between gap-2 text-left text-[13px] rounded-xl px-3 py-2.5 border border-blue-100 bg-blue-50 text-[#2563EB] font-medium hover:bg-blue-100 transition-colors"
                        >
                          <span>{topicLabel(topic)}</span>
                          <span className="flex items-center gap-2 text-[11px] text-gray-400">
                            {count}
                            <ChevronRight size={15} className={`text-[#2563EB] ${isAr ? "rotate-180" : ""}`} />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Start AI chat / Raise support ticket */}
                <div className="flex gap-3">
                  <button
                    onClick={() => setStarted(true)}
                    className="flex-1 bg-white border border-gray-200 rounded-xl px-2 py-2.5 text-[13px] font-medium text-[#333] hover:bg-gray-50 transition-colors"
                  >
                    {t("chat_start_ai_chat")}
                  </button>
                  <button
                    onClick={openTicketForm}
                    className="flex-1 bg-white border border-gray-200 rounded-xl px-2 py-2.5 text-[13px] font-medium text-[#333] hover:bg-gray-50 transition-colors"
                  >
                    {t("chat_raise_ticket")}
                  </button>
                </div>
              </div>
            )}

            {/* E-ticket issue chips (shown after picking the E-ticket topic) */}
            {eticketStage === "issue" && (
              <div className="flex flex-wrap gap-2 pt-1">
                {ETICKET_ISSUES.map((issue) => (
                  <button
                    key={issue.value}
                    onClick={() => chooseEticketIssue(issue.value, t(issue.labelKey))}
                    className="text-[12px] px-3 py-1.5 rounded-full border border-[#2563EB] text-[#2563EB] hover:bg-blue-50 transition"
                  >
                    {t(issue.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {started && eticketStage === null && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button onClick={openFaq} className="text-[11px] px-2.5 py-1 rounded-full border border-[#10B981] text-[#10B981] hover:bg-emerald-50 transition">
                  {t("chat_header_faq_issues")}
                </button>
                <button onClick={openMyTickets} className="text-[11px] px-2.5 py-1 rounded-full border border-gray-300 text-gray-600 hover:bg-gray-50 transition">
                  {t("chat_my_tickets")}
                </button>
                <button onClick={openTicketForm} className="text-[11px] px-2.5 py-1 rounded-full border border-[#2563EB] text-[#2563EB] hover:bg-blue-50 transition">
                  {t("chat_create_ticket_manually")}
                </button>
              </div>
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-100 rounded-2xl px-3 py-2">
                  <Loader2 size={14} className="animate-spin text-gray-400" />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </>
        )}

        {step === "faq" && (
          <>
            <div className="bg-white border border-gray-100 rounded-2xl px-3 py-2 text-[13px] text-[#333]">
              {t("chat_faq_intro")}
            </div>

            {/* Live matches while typing — tap one to read it straight away */}
            {faqAskInput.trim().length >= 2 && (
              <div className="bg-white border border-[#D6E2FF] rounded-2xl p-2.5">
                {faqMatches.length > 0 ? (
                  <>
                    <p className="text-[11px] font-semibold text-[#141414] px-1 pb-1.5">
                      {t("chat_related_questions")}
                    </p>
                    <div className="flex flex-col">
                      {faqMatches.map((faq) => (
                        <button
                          key={`match-${faq.faq_id}`}
                          onClick={() => {
                            setFaqCategory(faq.category || null);
                            setFaqAskInput("");
                            handleSelectFaq(faq);
                          }}
                          className="text-left text-[12.5px] text-[#2563EB] hover:bg-blue-50 rounded-lg px-2 py-1.5 transition-colors"
                        >
                          {(isAr && faq.question_ar) || faq.question}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-[12px] text-gray-500 px-1 py-0.5">
                    {t("chat_no_matching_question")}
                  </p>
                )}
              </div>
            )}

            {/* Answers to questions the traveler typed */}
            {faqAsked.map((item, i) => (
              <div key={`asked-${i}`} className="space-y-2">
                <div className="flex justify-end">
                  <div className="max-w-[80%] bg-[#2563EB] text-white rounded-2xl rounded-br-sm px-3 py-2 text-[13px] leading-snug">
                    {item.q}
                  </div>
                </div>
                <div className="flex justify-start">
                  <div className="max-w-[80%] bg-white text-[#333] border border-gray-100 rounded-2xl rounded-bl-sm px-3 py-2 text-[13px] leading-snug whitespace-pre-wrap">
                    {item.a}
                  </div>
                </div>
              </div>
            ))}
            {faqAsking && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-100 rounded-2xl px-3 py-2">
                  <Loader2 size={14} className="animate-spin text-gray-400" />
                </div>
              </div>
            )}

            {faqLoading && <div className="flex justify-center py-3"><Loader2 size={18} className="animate-spin text-gray-400" /></div>}
            {faqError && !faqLoading && <p className="text-center text-[12px] text-red-500">{faqError}</p>}
            {!faqLoading && !faqError && faqs.length === 0 && <p className="text-center text-[12px] text-gray-400">{t("chat_no_faqs")}</p>}

            {/* Step 1: pick a category */}
            {!faqLoading && !faqError && faqs.length > 0 && faqCategory === null && (
              <>
                <p className="text-[12px] font-semibold text-[#141414] pt-1">{t("chat_choose_topic")}</p>
                <div className="flex flex-col gap-2">
                  {[...new Set(faqs.map((f) => f.category).filter(Boolean))].map((cat) => {
                    const count = faqs.filter((f) => f.category === cat).length;
                    return (
                      <button
                        key={cat}
                        onClick={() => { setFaqCategory(cat); setExpandedFaqId(null); }}
                        className="w-full flex items-center justify-between gap-2 text-left text-[13px] rounded-xl px-3 py-2.5 border border-blue-100 bg-blue-50 text-[#2563EB] font-medium hover:bg-blue-100 transition-colors"
                      >
                        <span>{topicLabel(cat)}</span>
                        <span className="flex items-center gap-2 text-[11px] text-gray-400">
                          {count}
                          <ChevronRight size={15} className={`text-[#2563EB] ${isAr ? "rotate-180" : ""}`} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* Step 2: questions inside the chosen category (accordion) */}
            {faqCategory !== null && (
              <>
                <button
                  onClick={() => { setFaqCategory(null); setExpandedFaqId(null); }}
                  className="flex items-center gap-1 text-[12px] text-[#2563EB] font-medium hover:underline"
                >
                  <ArrowLeft size={13} className={isAr ? "rotate-180" : ""} /> {t("chat_all_topics")}
                </button>
                <p className="text-[14px] font-bold text-[#141414]">{topicLabel(faqCategory)}</p>

                <div className="flex flex-col gap-2.5">
                  {faqs.filter((f) => f.category === faqCategory).map((faq) => (
                    <FaqItem
                      key={faq.faq_id}
                      faq={faq}
                      expanded={expandedFaqId === faq.faq_id}
                      answer={isAr ? (faqAnswers[faq.faq_id]?.ar || faqAnswers[faq.faq_id]?.en) : faqAnswers[faq.faq_id]?.en}
                      loading={answeringFaqId === faq.faq_id}
                      vote={faqFeedback[faq.faq_id]}
                      onToggle={handleSelectFaq}
                      onVote={submitFaqFeedback}
                      isAr={isAr}
                      t={t}
                    />
                  ))}
                </div>
              </>
            )}

            {/* Still stuck after reading the FAQs */}
            {!faqLoading && !faqError && (
              <div className="flex gap-3 mt-4">
                <button
                  onClick={() => { setStep("chat"); setStarted(true); }}
                  className="flex-1 bg-white border border-gray-200 rounded-xl px-2 py-2.5 text-[13px] font-medium text-[#333] hover:bg-gray-50 transition-colors"
                >
                  {t("chat_start_ai_chat")}
                </button>
                <button
                  onClick={openTicketForm}
                  className="flex-1 bg-white border border-gray-200 rounded-xl px-2 py-2.5 text-[13px] font-medium text-[#333] hover:bg-gray-50 transition-colors"
                >
                  {t("chat_raise_ticket")}
                </button>
              </div>
            )}
            <div ref={endRef} />
          </>
        )}

        {step === "myTickets" && (
          <>
            {ticketsLoading && <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin text-gray-400" /></div>}
            {ticketsError && !ticketsLoading && <p className="text-center text-[12px] text-red-500">{ticketsError}</p>}

            {!ticketsLoading && !ticketsError && (
              <div className="bg-white rounded-xl border border-gray-100 overflow-hidden shadow-sm">
                <div className="grid grid-cols-[1.1fr_1.1fr_0.8fr] px-3 py-2.5 bg-gray-50 text-[11px] font-bold text-[#141414]">
                  <span>{t("chat_ticket_id")}</span>
                  <span>{t("chat_issue")}</span>
                  <span>{t("chat_status")}</span>
                </div>
                {tickets.length === 0 ? (
                  <p className="text-center text-[12px] text-gray-400 py-5">{t("chat_no_tickets")}</p>
                ) : (
                  tickets.map((t2, idx) => (
                    <button
                      key={`${t2.ticket_id}-${idx}`}
                      onClick={() => handleOpenTicketDetail(t2)}
                      className={`grid grid-cols-[1.1fr_1.1fr_0.8fr] px-3 py-3 w-full text-left hover:bg-gray-50 transition-colors ${
                        idx !== tickets.length - 1 ? "border-b border-gray-100" : ""
                      }`}
                    >
                      <span className="text-[12px] text-[#333] truncate">{t2.ticket_id}</span>
                      <span className="text-[12px] text-[#333] truncate pr-2">{t2.category ? topicLabel(t2.category) : t2.issue}</span>
                      <span className="text-[12px] text-[#333] capitalize">{statusLabel(t2.status)}</span>
                    </button>
                  ))
                )}
              </div>
            )}

            <div className="flex items-center justify-center gap-3 mt-4">
              <button
                onClick={openTicketForm}
                className="text-[12px] px-5 py-2 rounded-full bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition"
              >
                {t("chat_create_ticket_btn")}
              </button>
              <button
                onClick={backToChat}
                className="text-[12px] px-5 py-2 rounded-full border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition"
              >
                {t("dt_cancel")}
              </button>
            </div>
          </>
        )}

        {step === "ticketSuccess" && (
          <div className="flex flex-col items-center text-center px-3 py-6">
            <div className="w-16 h-16 rounded-full bg-[#22C7DE] flex items-center justify-center mb-5">
              <Check size={30} strokeWidth={3} className="text-white" />
            </div>
            <h2 className="text-[20px] font-extrabold text-[#141414] leading-tight mb-3">
              {t("chat_ticket_created_success")}
            </h2>
            <p className="text-[13px] text-[#333] leading-relaxed mb-6">
              {t("chat_ticket_id_keep", { id: createdTicketId })}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={startNewChat}
                className="text-[13px] px-5 py-2.5 rounded-full bg-[#22C7DE] text-white font-semibold hover:opacity-90 transition"
              >
                {t("chat_start_new_chat")}
              </button>
              <button
                onClick={onClose}
                className="text-[13px] px-5 py-2.5 rounded-full border border-[#22C7DE] text-[#1AA9BD] font-semibold hover:bg-cyan-50 transition"
              >
                {t("chat_close_chat")}
              </button>
            </div>
          </div>
        )}

        {step === "ticketDetail" && (
          <>
            {detailLoading && <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin text-gray-400" /></div>}

            {!detailLoading && selectedTicket?.error && (
              <p className="text-center text-[12px] text-red-500">{selectedTicket.error}</p>
            )}

            {!detailLoading && selectedTicket && !selectedTicket.error && (
              <>
                <p className="text-[12px] text-[#333]">
                  {t("chat_status_colon")} <span className="font-semibold capitalize">{statusLabel(selectedTicket.status)}</span>
                </p>

                <div className="bg-white border border-gray-100 rounded-xl px-3 py-2 text-[13px] text-[#333]">
                  {selectedTicket.issue}
                </div>

                {(selectedTicket.messages || []).map((msg) => (
                  <div key={msg.id} className={`flex ${msg.sender_type === "user" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[80%] px-3 py-2 rounded-2xl text-[13px] leading-snug ${
                        msg.sender_type === "user"
                          ? "bg-[#2563EB] text-white rounded-br-sm"
                          : msg.sender_type === "ai_review"
                            ? "bg-white text-[#333] border border-gray-100 rounded-bl-sm"
                            : "bg-[#DFFFF4] text-[#0f5132] rounded-bl-sm"
                      }`}
                    >
                      {msg.sender_type === "ai_review" && <span className="block text-[10px] font-semibold text-[#2563EB] mb-0.5">{t("chat_ai_review")}</span>}
                      {msg.sender_type === "agent" && <span className="block text-[10px] font-semibold text-[#10B981] mb-0.5">{t("chat_support_agent")}</span>}
                      {msg.text}
                    </div>
                  </div>
                ))}

                {selectedTicket.resolution_notes && (
                  <div className="bg-[#DFFFF4] border border-emerald-100 rounded-xl px-3 py-2 text-[13px] text-[#0f5132]">
                    <span className="block text-[10px] font-semibold mb-0.5">{t("chat_resolution")}</span>
                    {selectedTicket.resolution_notes}
                  </div>
                )}

                <div ref={endRef} />
              </>
            )}
          </>
        )}

        {step === "ticketForm" && (
          <>
            <div className="bg-white border border-gray-100 rounded-2xl px-3 py-2 text-[13px] text-[#333]">
              {t("chat_confirm_details")}
            </div>

            <div>
              <p className="text-[12px] font-semibold text-[#141414] mb-1.5">{t("chat_issue_category")}</p>
              <div className="relative">
                <button
                  onClick={() => setCategoryOpen((p) => !p)}
                  className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 flex items-center justify-between text-[13px] text-[#333]"
                >
                  {selectedCategoryLabel ? t(selectedCategoryLabel.labelKey) : ticketForm.category}
                  <ChevronDown size={16} className={`transition-transform ${categoryOpen ? "rotate-180" : ""}`} />
                </button>
                {categoryOpen && (
                  <div className="absolute left-0 right-0 mt-1 bg-white rounded-lg shadow-lg border border-gray-100 overflow-hidden z-20">
                    {CATEGORIES.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => { setTicketForm((f) => ({ ...f, category: opt.value })); setCategoryOpen(false); }}
                        className={`w-full text-left px-3 py-2 text-[13px] hover:bg-blue-50 transition-colors ${
                          ticketForm.category === opt.value ? "text-[#2563EB] font-semibold" : "text-[#333]"
                        }`}
                      >
                        {t(opt.labelKey)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <p className="text-[12px] font-semibold text-[#141414] mb-1.5">{t("chat_describe_issue")}</p>
              <textarea
                value={ticketForm.issue}
                onChange={(e) => setTicketForm((f) => ({ ...f, issue: e.target.value }))}
                placeholder={t("chat_describe_placeholder")}
                className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-[13px] outline-none resize-none h-20"
              />
            </div>

            <div>
              <p className="text-[12px] font-semibold text-[#141414] mb-1.5">{t("chat_booking_reference")}</p>
              <input
                type="text"
                value={ticketForm.booking_reference}
                onChange={(e) => setTicketForm((f) => ({ ...f, booking_reference: e.target.value }))}
                placeholder={t("chat_booking_ref_placeholder")}
                className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-[13px] outline-none"
              />
            </div>

            {ticketError && <p className="text-[12px] text-red-500">{ticketError}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={backToChat}
                disabled={creatingTicket}
                className="px-4 py-2 rounded-full border border-gray-300 text-gray-600 text-[12px] font-semibold hover:bg-gray-50 transition-colors"
              >
                {t("dt_cancel")}
              </button>
              <button
                onClick={handleCreateTicket}
                disabled={creatingTicket}
                className="px-4 py-2 rounded-full bg-[#2563EB] text-white text-[12px] font-semibold hover:bg-blue-700 transition-colors disabled:opacity-60 flex items-center gap-1.5"
              >
                {creatingTicket && <Loader2 size={13} className="animate-spin" />}
                {t("chat_create_ticket_btn")}
              </button>
            </div>
          </>
        )}

      </div>

      {/* Input — only for the live chat and ticket-detail follow-up steps */}
      {step === "chat" && (
        <div className="p-2.5 border-t bg-white flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") send(); }}
            placeholder={placeholder}
            disabled={sending || eticketStage === "issue"}
            className="flex-1 bg-[#F3F3F5] rounded-full px-4 py-2 text-sm outline-none disabled:opacity-60"
          />
          <button
            onClick={send}
            disabled={!input.trim() || sending || eticketStage === "issue"}
            className="w-9 h-9 flex items-center justify-center bg-[#2563EB] rounded-full text-white disabled:opacity-40 shrink-0"
            aria-label="Send"
          >
            <Send size={16} />
          </button>
        </div>
      )}

      {/* FAQ view — let the traveler type their own question */}
      {step === "faq" && (
        <div className="p-2.5 border-t bg-white flex items-center gap-2">
          <input
            type="text"
            value={faqAskInput}
            onChange={(e) => setFaqAskInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleAskFaq(); }}
            placeholder={t("chat_placeholder_type_question2")}
            disabled={faqAsking}
            className="flex-1 bg-[#F3F3F5] rounded-full px-4 py-2 text-sm outline-none disabled:opacity-60"
          />
          <button
            onClick={handleAskFaq}
            disabled={!faqAskInput.trim() || faqAsking}
            className="w-9 h-9 flex items-center justify-center bg-[#2563EB] rounded-full text-white disabled:opacity-40 shrink-0"
            aria-label="Ask"
          >
            {faqAsking ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </div>
      )}

      {step === "ticketDetail" && selectedTicket && !selectedTicket.error && (
        <div className="p-2.5 border-t bg-white flex items-center gap-2">
          <input
            type="text"
            value={ticketChatInput}
            onChange={(e) => setTicketChatInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleSendTicketChat(); }}
            placeholder={t("chat_placeholder_type_question2")}
            disabled={sendingTicketChat || selectedTicket.status === "resolved"}
            className="flex-1 bg-[#F3F3F5] rounded-full px-4 py-2 text-sm outline-none disabled:opacity-60"
          />
          <button
            onClick={handleSendTicketChat}
            disabled={!ticketChatInput.trim() || sendingTicketChat || selectedTicket.status === "resolved"}
            className="w-9 h-9 flex items-center justify-center bg-[#2563EB] rounded-full text-white disabled:opacity-40 shrink-0"
            aria-label="Send"
          >
            {sendingTicketChat ? <Loader2 size={16} className="animate-spin" /> : <ChevronRight size={16} className={isAr ? "rotate-180" : ""} />}
          </button>
        </div>
      )}

      <AnimatePresence>
        {showSupportCenter && (
          <SupportCenterChat onClose={() => setShowSupportCenter(false)} role="traveler" />
        )}
      </AnimatePresence>
    </div>
  );
}
