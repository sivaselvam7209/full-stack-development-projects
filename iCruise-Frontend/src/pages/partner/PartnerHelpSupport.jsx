// src/pages/partner/PartnerHelpSupport.jsx
// Partner-side Help & Support: the partner's own support tickets, backed by
// /partner/support/* (app/api/partner_support.py).
import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation } from "react-router-dom";
import {
  Search,
  ChevronDown,
  TicketCheck,
  CircleCheck,
  Clock,
  TriangleAlert,
  X,
  Loader2,
} from "lucide-react";
import Sidebar from "@/components/partner/Sidebar";
import Topbar from "@/components/Topbar";
import SmartTripPlanner from "../dashboard/SmartTripPlanner";
import icAction from "@/assets/ic_action.png";
import MobileSupportTicketCard from "@/components/mobile_screens/MobileSupportTicketCard";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const TICKET_SEARCH_FIELDS = [
  { kind: "Ticket ID", get: (t) => t.ticket_id },
  { kind: "Customer", get: (t) => t.user_name },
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
    throw new Error(typeof data.detail === "string" ? data.detail : "Request failed. Please try again.");
  }
  return data;
}

const statusColors = {
  open:      { bg: "bg-[#DFFFF4]", text: "text-[#10B981]" },
  pending:   { bg: "bg-[#FFF8E1]", text: "text-[#F59E0B]" },
  resolved:  { bg: "bg-[#E3F2FD]", text: "text-[#1565C0]" },
  escalated: { bg: "bg-[#FDE8E8]", text: "text-[#C62828]" },
};

const STATUS_OPTIONS = ["All", "Open", "Pending", "Resolved", "Escalated"];

const RESOLUTION_TYPES = [
  "Payment Issue Resolved",
  "Booking Confirmed",
  "Refund Processed",
  "Other",
];

const RECENT_COUNT = 3;

const statusLabel = (status) => {
  const s = String(status || "open");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const EMPTY_RESOLVE = { notes: "", type: "", notifyEmail: false, notifyApp: false };

function StatCard({ bg, iconBg, Icon, label, value, valueColor, loading }) {
  return (
    <div className={`${bg} rounded-xl p-3 sm:p-4 md:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4 min-w-0`}>
      <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-lg ${iconBg} flex items-center justify-center shrink-0`}>
        <Icon size={19} className="text-white sm:w-[22px] sm:h-[22px]" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] sm:text-xs text-[#5a6a7a] font-medium">{label}</p>
        <p className={`text-2xl sm:text-3xl font-bold leading-tight ${valueColor}`}>
          {loading ? <span className="inline-block w-8 h-6 bg-white/60 rounded animate-pulse" /> : value}
        </p>
      </div>
    </div>
  );
}

function InfoRow({ label, value, wide = false }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
      <span className={`${wide ? "sm:w-28" : "sm:w-24"} font-bold text-[#000000] text-sm`}>{label}</span>
      <div className="bg-[#F5F6F8] text-[#555555] px-3 py-2 rounded-md text-sm w-full sm:w-56 font-medium break-words">
        {value}
      </div>
    </div>
  );
}

export default function PartnerHelpSupport() {
  const location = useLocation();
  const [showSmartTrip, setShowSmartTrip] = useState(false);
  const [openSidebar, setOpenSidebar] = useState(false);

  // Dashboard data
  const [counts, setCounts] = useState({ open: 0, resolved: 0, pending: 0, escalated: 0 });
  const [recentTickets, setRecentTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Search + filter
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState(null); // null = not searching
  const [searching, setSearching] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const dropdownRef = useRef(null);

  // Ticket modal
  const [viewTicket, setViewTicket] = useState(null);   // summary row
  const [ticketDetail, setTicketDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [modalState, setModalState] = useState("view"); // view | escalate | resolve | escalated | success
  const [escalateReason, setEscalateReason] = useState("");
  const [resolveForm, setResolveForm] = useState(EMPTY_RESOLVE);
  const [actionResult, setActionResult] = useState(null);
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoadError("");
    try {
      const data = await apiRequest("/partner/support/dashboard");
      setCounts({
        open: data.open_tickets || 0,
        resolved: data.resolved_tickets || 0,
        pending: data.pending_tickets || 0,
        escalated: data.escalated_tickets || 0,
      });
      setRecentTickets(Array.isArray(data.recent_tickets) ? data.recent_tickets : []);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Server-side search (Ticket ID / customer name).
  const runSearch = useCallback(async (keyword) => {
    setSearching(true);
    try {
      const data = await apiRequest(`/partner/support/tickets/search?keyword=${encodeURIComponent(keyword)}`);
      setSearchResults(Array.isArray(data) ? data : []);
    } catch (err) {
      setSearchResults([]);
      setLoadError(err.message);
    } finally {
      setSearching(false);
    }
  }, []);

  // Debounce typing before hitting the search endpoint.
  useEffect(() => {
    const keyword = search.trim();
    if (!keyword) {
      setSearchResults(null);
      setSearching(false);
      return undefined;
    }
    const t = setTimeout(() => runSearch(keyword), 350);
    return () => clearTimeout(t);
  }, [search, runSearch]);

  // After escalating/resolving, refresh the counts and whichever list is showing.
  const refreshLists = () => {
    loadDashboard();
    const keyword = search.trim();
    if (keyword) runSearch(keyword);
  };

  // Close the status dropdown on outside click.
  useEffect(() => {
    if (!dropdownOpen) return undefined;
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setDropdownOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [dropdownOpen]);

  // Scroll to a section when arriving from the Topbar table search.
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return undefined;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 450);
    return () => clearTimeout(t);
  }, [location.state]);

  const sourceTickets = searchResults ?? recentTickets;
  const filtered = sourceTickets.filter(
    (t) => selectedStatus === "All" || String(t.status).toLowerCase() === selectedStatus.toLowerCase()
  );
  const displayedTickets = showAll ? filtered : filtered.slice(0, RECENT_COUNT);

  const openTicket = async (ticket) => {
    setViewTicket(ticket);
    setTicketDetail(null);
    setModalState("view");
    setActionError("");
    setActionResult(null);
    setEscalateReason("");
    setResolveForm(EMPTY_RESOLVE);
    setDetailLoading(true);
    try {
      const detail = await apiRequest(`/partner/support/tickets/${encodeURIComponent(ticket.ticket_id)}`);
      setTicketDetail(detail);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeModal = () => {
    if (submitting) return;
    setViewTicket(null);
    setTicketDetail(null);
    setModalState("view");
    setActionError("");
    setActionResult(null);
  };

  const submitEscalate = async () => {
    const reason = escalateReason.trim();
    if (!reason) {
      setActionError("Please enter a reason for escalating this ticket.");
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      const result = await apiRequest("/partner/support/tickets/escalate", {
        method: "PUT",
        body: { ticket_id: viewTicket.ticket_id, reason },
      });
      setActionResult(result);
      setModalState("escalated");
      refreshLists();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const submitResolve = async () => {
    if (!resolveForm.notes.trim()) {
      setActionError("Please add resolution notes.");
      return;
    }
    if (!resolveForm.type) {
      setActionError("Please choose a resolution type.");
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      const result = await apiRequest("/partner/support/tickets/resolve", {
        method: "PUT",
        body: {
          ticket_id: viewTicket.ticket_id,
          resolution_notes: resolveForm.notes.trim(),
          resolution_type: resolveForm.type,
          notify_email: resolveForm.notifyEmail,
          notify_app: resolveForm.notifyApp,
        },
      });
      setActionResult(result);
      setModalState("success");
      refreshLists();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const ticket = ticketDetail || viewTicket;
  const ticketStatus = String(ticket?.status || "").toLowerCase();
  const isResolved = ticketStatus === "resolved";
  const isEscalated = ticketStatus === "escalated";

  return (
    <div className="flex min-h-screen bg-gray-100">
      <div className="hidden lg:block w-64 bg-white">
        <Sidebar setShowSmartTrip={setShowSmartTrip} />
      </div>

      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50 w-64 bg-white">
            <Sidebar setShowSmartTrip={setShowSmartTrip} onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar setOpenSidebar={setOpenSidebar} setShowSmartTrip={setShowSmartTrip} />

        {showSmartTrip ? (
          <div className="p-4 md:p-6">
            <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
          </div>
        ) : (
          <main className="w-full px-4 py-5 sm:px-5 md:px-6 lg:px-8 space-y-5 md:space-y-6">
            {/* Page title */}
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#000000]">Help &amp; Support</h1>
              <p className="text-xs sm:text-sm text-gray-500 mt-1">Manage and track your support requests</p>
            </div>

            {/* Search + status filter */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex items-center bg-white border border-gray-200 rounded-lg px-3 sm:px-4 py-2.5 w-full lg:w-[360px] shadow-sm">
                <Search size={17} className="text-gray-400 shrink-0" />
                <SearchSuggest value={search} onChange={setSearch} rows={sourceTickets} fields={TICKET_SEARCH_FIELDS} className="flex-1 min-w-0 ml-2">
                  {(input) => (
                    <input
                      type="text"
                      aria-label="Search support tickets"
                      placeholder="Search by Ticket ID / Customer Name..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="outline-none w-full text-sm text-gray-600 placeholder-gray-400 bg-transparent min-w-0"
                      {...input}
                    />
                  )}
                </SearchSuggest>
                {searching && <Loader2 size={15} className="animate-spin text-gray-400 shrink-0" />}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full lg:w-auto">
                <span className="text-sm text-gray-600 font-medium">Status:</span>
                <div className="relative w-full sm:w-auto" ref={dropdownRef}>
                  <button
                    onClick={() => setDropdownOpen((prev) => !prev)}
                    className="flex items-center gap-2 bg-white border border-[#2563EB] rounded-lg px-3 sm:px-4 py-2.5 text-sm text-[#2563EB] shadow-sm hover:bg-blue-50 transition-colors w-full sm:min-w-[170px] justify-between"
                  >
                    <span className="font-medium">
                      {selectedStatus === "All" ? "Select an option" : selectedStatus}
                    </span>
                    <ChevronDown size={19} className={`transition-transform ${dropdownOpen ? "rotate-180" : ""}`} />
                  </button>
                  {dropdownOpen && (
                    <div className="absolute left-0 sm:right-0 sm:left-auto top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-30 w-full sm:min-w-[170px] py-1">
                      {STATUS_OPTIONS.map((option) => (
                        <button
                          key={option}
                          onClick={() => { setSelectedStatus(option); setDropdownOpen(false); }}
                          className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors ${
                            selectedStatus === option ? "font-semibold text-[#2563EB]" : "text-gray-700"
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Stat cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <StatCard loading={loading} bg="bg-[#D9E0FF]" iconBg="bg-[#0131FF]" Icon={TicketCheck}   label="Open Tickets" value={counts.open}      valueColor="text-[#0131FF]" />
              <StatCard loading={loading} bg="bg-[#DFFFF4]" iconBg="bg-[#10B981]" Icon={CircleCheck}   label="Resolved"     value={counts.resolved}  valueColor="text-[#10B981]" />
              <StatCard loading={loading} bg="bg-[#FFF5CA]" iconBg="bg-[#FED11D]" Icon={Clock}         label="Pending"      value={counts.pending}   valueColor="text-[#FED11D]" />
              <StatCard loading={loading} bg="bg-[#FDE4E4]" iconBg="bg-[#FF0016]" Icon={TriangleAlert} label="Escalated"    value={counts.escalated} valueColor="text-[#EF4444]" />
            </div>

            {loadError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
                <span>{loadError}</span>
                <button onClick={() => { setLoading(true); loadDashboard(); }} className="font-semibold underline shrink-0">
                  Retry
                </button>
              </div>
            )}

            {/* Recent support requests */}
            <div id="sec-support-requests" className="bg-white rounded-xl shadow-sm overflow-hidden scroll-mt-24">
              <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-100">
                <h2 className="text-sm sm:text-base font-semibold text-[#141414]">
                  {searchResults ? "Search Results" : "Recent Support Requests"}
                </h2>
                {filtered.length > RECENT_COUNT && (
                  <button
                    onClick={() => setShowAll((prev) => !prev)}
                    className="text-xs sm:text-sm text-[#2563EB] font-medium hover:underline whitespace-nowrap"
                  >
                    {showAll ? "Show Less" : "View All"}
                  </button>
                )}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 bg-[#F8F8F8]">
                      <th className="text-left px-6 py-3 text-[#000000] font-medium">Ticket ID</th>
                      <th className="text-left px-6 py-3 text-[#000000] font-medium">User</th>
                      <th className="text-left px-6 py-3 text-[#000000] font-medium">Issue</th>
                      <th className="text-left px-6 py-3 text-[#000000] font-medium">Status</th>
                      <th className="text-left px-6 py-3 text-[#000000] font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="text-center py-10 text-gray-400">
                          <Loader2 size={20} className="animate-spin inline-block" />
                        </td>
                      </tr>
                    ) : displayedTickets.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-10 text-gray-400">No tickets found.</td>
                      </tr>
                    ) : (
                      displayedTickets.map((t) => {
                        const sc = statusColors[String(t.status).toLowerCase()] || statusColors.open;
                        return (
                          <tr key={t.ticket_id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                            <td className="px-6 py-4 text-gray-700 font-medium"><HighlightText text={t.ticket_id} query={search} /></td>
                            <td className="px-6 py-4 text-gray-700"><HighlightText text={t.user_name || "—"} query={search} /></td>
                            <td className="px-6 py-4 text-gray-700">{t.category || t.issue || "—"}</td>
                            <td className="px-6 py-4">
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${sc.bg} ${sc.text}`}>
                                {statusLabel(t.status)}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <button
                                onClick={() => openTicket(t)}
                                title="View Ticket"
                                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[#dce8ff] transition-colors"
                              >
                                <img src={icAction} alt="View" className="w-[15px] h-[15px]" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="block md:hidden p-3 sm:p-4 space-y-3">
                {loading ? (
                  <p className="text-center py-6 text-gray-400"><Loader2 size={18} className="animate-spin inline-block" /></p>
                ) : displayedTickets.length === 0 ? (
                  <p className="text-center py-6 text-gray-400 text-sm">No tickets found.</p>
                ) : (
                  displayedTickets.map((t) => (
                    <MobileSupportTicketCard
                      key={t.ticket_id}
                      ticket={{ ...t, status: String(t.status).toLowerCase() }}
                      displayName={t.user_name || "—"}
                      statusLabel={statusLabel(t.status)}
                      onView={openTicket}
                      highlight={search}
                    />
                  ))
                )}
              </div>
            </div>
          </main>
        )}
      </div>

      {/* Ticket details modal */}
      {viewTicket && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/20 backdrop-blur-sm p-3 sm:p-4">
          <div className="bg-white rounded-xl sm:rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-5 md:p-6 relative">
            <button
              onClick={closeModal}
              disabled={submitting}
              className="absolute top-4 right-4 sm:top-5 sm:right-5 text-gray-500 hover:text-gray-800 transition-colors z-10 disabled:opacity-50"
              aria-label="Close"
            >
              <X size={20} />
            </button>

            {actionError && (
              <div role="alert" className="mb-4 mr-8 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
                {actionError}
              </div>
            )}

            {/* VIEW */}
            {modalState === "view" && (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-[#141414] mb-5 pr-8">Support Ticket</h2>
                {detailLoading ? (
                  <div className="py-10 text-center text-gray-400"><Loader2 size={22} className="animate-spin inline-block" /></div>
                ) : (
                  <div className="space-y-3">
                    <InfoRow label="Ticket ID:" value={ticket.ticket_id} />
                    <InfoRow label="User:" value={ticket.user_name || "—"} />
                    <InfoRow label="Category:" value={ticket.category || "—"} />
                    <div className="pt-1">
                      <h3 className="font-bold text-[#000000] text-sm mb-2">Description:</h3>
                      <div className="bg-[#F5F6F8] p-3 rounded-md">
                        <p className="text-[#555555] text-sm leading-relaxed whitespace-pre-wrap">{ticket.issue || "—"}</p>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 pt-1">
                      <span className="sm:w-24 font-bold text-[#000000] text-sm">Status:</span>
                      <span className={`inline-flex w-fit items-center px-3 py-1 rounded-full text-xs font-bold ${(statusColors[ticketStatus] || statusColors.open).bg} ${(statusColors[ticketStatus] || statusColors.open).text}`}>
                        {statusLabel(ticketStatus)}
                      </span>
                    </div>
                    {isResolved && ticketDetail?.resolution_notes && (
                      <div className="pt-1">
                        <h3 className="font-bold text-[#000000] text-sm mb-2">Resolution:</h3>
                        <div className="bg-[#F5F6F8] p-3 rounded-md text-sm text-[#555555] space-y-1">
                          {ticketDetail.resolution_type && <p className="font-semibold">{ticketDetail.resolution_type}</p>}
                          <p className="whitespace-pre-wrap">{ticketDetail.resolution_notes}</p>
                          <p className="text-xs text-gray-400">
                            {ticketDetail.resolved_by_name ? `By ${ticketDetail.resolved_by_name} · ` : ""}
                            {formatDateTime(ticketDetail.resolved_at)}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!detailLoading && !isResolved && (
                  <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 mt-6">
                    {!isEscalated && (
                      <button
                        onClick={() => { setActionError(""); setModalState("escalate"); }}
                        className="w-full sm:w-auto px-6 py-2.5 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm"
                      >
                        Escalate
                      </button>
                    )}
                    <button
                      onClick={() => { setActionError(""); setModalState("resolve"); }}
                      className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm"
                    >
                      Resolved
                    </button>
                  </div>
                )}
              </>
            )}

            {/* ESCALATE */}
            {modalState === "escalate" && (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-[#141414] mb-5 pr-8">Escalate Support Ticket</h2>
                <div className="space-y-4">
                  <InfoRow label="Ticket ID:" value={ticket.ticket_id} wide />
                  <InfoRow label="User:" value={ticket.user_name || "—"} wide />
                  <div>
                    <h3 className="font-bold text-[#000000] text-sm mb-1.5">Reason for escalation:</h3>
                    <textarea
                      value={escalateReason}
                      onChange={(e) => setEscalateReason(e.target.value)}
                      className="w-full bg-[#F5F6F8] p-3 rounded-md text-[#555555] text-sm leading-relaxed border-none outline-none resize-none h-24 font-medium"
                      placeholder="Explain why this ticket needs escalation..."
                    />
                  </div>
                </div>
                <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 mt-6">
                  <button
                    onClick={() => { setActionError(""); setModalState("view"); }}
                    disabled={submitting}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitEscalate}
                    disabled={submitting}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {submitting && <Loader2 size={15} className="animate-spin" />}
                    Escalate Ticket
                  </button>
                </div>
              </>
            )}

            {/* RESOLVE */}
            {modalState === "resolve" && (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-[#141414] mb-5 pr-8">Resolve Support Ticket</h2>
                <div className="space-y-4">
                  <InfoRow label="Ticket ID:" value={ticket.ticket_id} wide />
                  <InfoRow label="User:" value={ticket.user_name || "—"} wide />
                  <InfoRow label="Category:" value={ticket.category || "—"} wide />
                  <div>
                    <h3 className="font-bold text-[#000000] text-sm mb-1.5">Issue:</h3>
                    <div className="bg-[#F5F6F8] p-3 rounded-md">
                      <p className="text-[#555555] text-sm leading-relaxed whitespace-pre-wrap">{ticket.issue || "—"}</p>
                    </div>
                  </div>
                  <div>
                    <h3 className="font-bold text-[#000000] text-sm mb-1.5">Resolution Notes:</h3>
                    <textarea
                      value={resolveForm.notes}
                      onChange={(e) => setResolveForm((f) => ({ ...f, notes: e.target.value }))}
                      className="w-full bg-[#F5F6F8] p-3 rounded-md text-[#555555] text-sm leading-relaxed border-none outline-none resize-none h-20 font-medium"
                      placeholder="Payment has been verified successfully."
                    />
                  </div>
                  <div>
                    <h3 className="font-bold text-[#000000] text-sm mb-2.5">Resolution Type:</h3>
                    <div className="space-y-2.5">
                      {RESOLUTION_TYPES.map((type) => (
                        <label key={type} className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="resolutionType"
                            checked={resolveForm.type === type}
                            onChange={() => setResolveForm((f) => ({ ...f, type }))}
                            className="w-3.5 h-3.5 mt-0.5 accent-[#2563EB]"
                          />
                          <span className="text-[13px] text-[#000000] font-medium">{type}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="pt-1 space-y-2.5">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resolveForm.notifyEmail}
                        onChange={(e) => setResolveForm((f) => ({ ...f, notifyEmail: e.target.checked }))}
                        className="w-3.5 h-3.5 mt-0.5 rounded border-gray-300 accent-[#2563EB]"
                      />
                      <span className="text-[13px] text-[#000000] font-medium">Notify User via Email</span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resolveForm.notifyApp}
                        onChange={(e) => setResolveForm((f) => ({ ...f, notifyApp: e.target.checked }))}
                        className="w-3.5 h-3.5 mt-0.5 rounded border-gray-300 accent-[#2563EB]"
                      />
                      <span className="text-[13px] text-[#000000] font-medium">Notify User via app notification</span>
                    </label>
                  </div>
                </div>
                <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 mt-6">
                  <button
                    onClick={() => { setActionError(""); setModalState("view"); }}
                    disabled={submitting}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-lg border border-[#2563EB] text-[#2563EB] font-semibold hover:bg-blue-50 transition-colors text-sm disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitResolve}
                    disabled={submitting}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {submitting && <Loader2 size={15} className="animate-spin" />}
                    Mark As Resolved
                  </button>
                </div>
              </>
            )}

            {/* ESCALATED CONFIRMATION */}
            {modalState === "escalated" && actionResult && (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-[#141414] mb-5 pr-8">Ticket Escalated Successfully.</h2>
                <div className="space-y-3">
                  <InfoRow label="Ticket ID:" value={actionResult.ticket_id} wide />
                  <InfoRow label="Status:" value={statusLabel(actionResult.status)} wide />
                  <InfoRow label="Escalated On:" value={actionResult.escalated_at || "—"} wide />
                </div>
                <div className="flex justify-end mt-6">
                  <button
                    onClick={closeModal}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm"
                  >
                    Back To Ticket List
                  </button>
                </div>
              </>
            )}

            {/* RESOLVED CONFIRMATION */}
            {modalState === "success" && actionResult && (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-[#141414] mb-5 pr-8">Ticket Resolved Successfully.</h2>
                <div className="space-y-3">
                  <InfoRow label="Ticket ID:" value={actionResult.ticket_id} wide />
                  <InfoRow label="Status:" value={statusLabel(actionResult.status)} wide />
                  <InfoRow label="Resolved By:" value={actionResult.resolved_by || "—"} wide />
                  <InfoRow label="Resolved On:" value={actionResult.resolved_at || "—"} wide />
                  <div className="pt-1">
                    <h3 className="font-bold text-[#000000] text-sm mb-1.5">Notification:</h3>
                    <div className="bg-[#F5F6F8] p-3 rounded-md">
                      <p className="text-[#555555] text-sm leading-relaxed">{actionResult.notification_sent}</p>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end mt-6">
                  <button
                    onClick={closeModal}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#2563EB] text-white font-semibold hover:bg-blue-700 transition-colors text-sm"
                  >
                    Back To Ticket List
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
