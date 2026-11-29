import React, { useState, useEffect } from "react";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import { Plus, Search, X, Copy, Check, Trash2, Building, Key } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";
import AgencyForm from "./AgencyForm";

// What the search looks in — also what it suggests while typing
const AGENCY_SEARCH_FIELDS = [
  { kind: "Agency", get: (a) => a.name },
  { kind: "Code", get: (a) => a.agency_code },
  { kind: "Email", get: (a) => a.contact_email },
];

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// FastAPI's "detail": a sentence, or a list of field errors ("Value error, …")
const detailText = (detail) => (Array.isArray(detail)
  ? detail.map((d) => String(d?.msg || "").replace(/^Value error, /, "")).filter(Boolean).join(" ")
  : detail);


export default function AgencyManagement() {
  const [openSidebar, setOpenSidebar] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [agencies, setAgencies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Modals: null | 'ADD_EDIT' | 'CREDENTIALS' | 'DELETE_CONFIRM' | 'CONGRATS'
  const [activeModal, setActiveModal] = useState(null);
  const [formMode, setFormMode] = useState("add"); // "add" | "edit"
  const [selectedAgency, setSelectedAgency] = useState(null);

  const [congratsTheme, setCongratsTheme] = useState("blue");
  const [congratsMessage, setCongratsMessage] = useState("");

  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [generatedCreds, setGeneratedCreds] = useState({ agencyId: "", apiKey: "" });
  const [copiedKey, setCopiedKey] = useState(false);
  const [actionError, setActionError] = useState("");

  const loadAgencies = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`${BASE}/admin/agencies`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load agencies");
      setAgencies(await res.json());
    } catch {
      setLoadError("Could not load distribution agencies. Please try again.");
      setAgencies([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAgencies(); }, []);

  const handleOpenAddModal = () => {
    setFormMode("add");
    setSelectedAgency(null);
    setFormError("");
    setActiveModal("ADD_EDIT");
  };

  const handleOpenEditModal = (agency) => {
    setFormMode("edit");
    setSelectedAgency(agency);
    setFormError("");
    setActiveModal("ADD_EDIT");
  };

  const handleOpenDeleteModal = (agency) => {
    setSelectedAgency(agency);
    setActiveModal("DELETE_CONFIRM");
  };

  const handleToggleAgencyStatus = async (agency) => {
    setActionError("");
    try {
      const res = await fetch(`${BASE}/admin/agencies/${agency.id}/status`, {
        method: "PATCH",
        credentials: "include",
      });
      if (!res.ok) throw new Error();
      const updated = await res.json();
      setAgencies((prev) => prev.map((a) => (a.id === agency.id ? updated : a)));
    } catch {
      setActionError("Failed to update agency status. Please try again.");
    }
  };

  const handleRotateApiKey = async (agency) => {
    setActionError("");
    try {
      const res = await fetch(`${BASE}/admin/agencies/${agency.id}/rotate-key`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setSelectedAgency(agency);
      setGeneratedCreds({ agencyId: data.agency_id, apiKey: data.api_key });
      loadAgencies();
      setActiveModal("CREDENTIALS");
    } catch {
      setActionError("Failed to rotate the API key. Please try again.");
    }
  };

  // payload: { name, contact_phone, contact_email } — already checked by AgencyForm
  const handleSubmitForm = async (payload) => {
    setFormError("");
    setSaving(true);
    try {

      if (formMode === "add") {
        const res = await fetch(`${BASE}/admin/agencies`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(detailText(d.detail) || "Failed to create agency");
        }
        const data = await res.json();
        await loadAgencies();
        setGeneratedCreds({ agencyId: data.agency.agency_code, apiKey: data.api_key });
        setActiveModal("CREDENTIALS");
      } else {
        const res = await fetch(`${BASE}/admin/agencies/${selectedAgency.id}`, {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(detailText(d.detail) || "Failed to update agency");
        }
        await loadAgencies();
        setCongratsTheme("blue");
        setCongratsMessage("Your Distribution Agency has been updated successfully.");
        setActiveModal("CONGRATS");
      }
    } catch (err) {
      setFormError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleFinishCredentials = () => {
    setCongratsTheme("blue");
    setCongratsMessage(
      formMode === "add" && activeModal === "CREDENTIALS"
        ? "Your Distribution Agency has been created successfully."
        : "The API key has been rotated successfully."
    );
    setActiveModal("CONGRATS");
  };

  const handleConfirmDelete = async () => {
    setActionError("");
    try {
      const res = await fetch(`${BASE}/admin/agencies/${selectedAgency.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok && res.status !== 204) throw new Error();
      setAgencies((prev) => prev.filter((a) => a.id !== selectedAgency.id));
      setCongratsTheme("red");
      setCongratsMessage("Your Distribution Agency has been deleted successfully.");
      setActiveModal("CONGRATS");
    } catch {
      setActionError("Failed to delete agency. Please try again.");
      setActiveModal(null);
    }
  };

  const handleCopyKey = () => {
    navigator.clipboard.writeText(generatedCreds.apiKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const filteredAgencies = agencies.filter((a) =>
    a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.agency_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.contact_email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex min-h-screen w-full bg-[#f7f9fa] overflow-x-clip">
      {/* Desktop Sidebar */}
      <div className="hidden lg:block bg-white shrink-0 border-r border-gray-200">
        <Sidebar />
      </div>

      {/* Mobile Sidebar */}
      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
          <div className="relative z-50 bg-white">
            <Sidebar onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 w-full flex flex-col">
        <Topbar setOpenSidebar={setOpenSidebar} />

        <main className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1 max-w-7xl w-full mx-auto">
          {/* Header Section */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Distribution Partners</h1>
              <p className="text-sm text-gray-500 mt-1">
                Onboard agencies, control authentication and rotate backend credentials
              </p>
            </div>

            <button
              onClick={handleOpenAddModal}
              className="bg-[#2563EB] hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-semibold text-sm shadow-md transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <Plus size={18} />
              Add Agency
            </button>
          </div>

          {actionError && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {actionError}
            </div>
          )}

          {/* Search Bar */}
          <SearchSuggest value={searchQuery} onChange={setSearchQuery} rows={agencies} fields={AGENCY_SEARCH_FIELDS} className="max-w-md w-full">
            {(input) => (
              <>
                <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  aria-label="Search agencies"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by agency name, code, email..."
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500 shadow-xs"
                  {...input}
                />
              </>
            )}
          </SearchSuggest>

          {/* Agencies Grid */}
          {loading ? (
            <div className="text-center py-16 text-gray-400 text-sm">Loading agencies…</div>
          ) : loadError ? (
            <div className="text-center py-16 text-red-500 text-sm">{loadError}</div>
          ) : filteredAgencies.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm">
              {agencies.length === 0 ? "No distribution agencies yet. Click “Add Agency” to create one." : "No agencies match your search."}
            </div>
          ) : (
            // Columns follow the space next to the sidebar, not the screen width:
            // a card needs ~290px for its two buttons, so tablets get 1–2 columns.
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] xl:grid-cols-3 gap-5">
              {filteredAgencies.map((agency) => (
                <div
                  key={agency.id}
                  className="min-w-0 bg-white border border-gray-100 rounded-[20px] p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    {/* Card Top Row */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#EBEFFE] flex items-center justify-center shrink-0">
                          <Building size={18} className="text-[#3B82F6]" />
                        </div>
                        <div className="min-w-0 cursor-pointer" onClick={() => handleOpenEditModal(agency)}>
                          <h3 className="font-bold text-gray-900 text-xs sm:text-sm leading-tight truncate" title={agency.name}>
                            <HighlightText text={agency.name} query={searchQuery} />
                          </h3>
                          <p className="text-[11px] text-[#94A3B8] font-medium mt-0.5 truncate">
                            <HighlightText text={agency.agency_code} query={searchQuery} />
                          </p>
                        </div>
                      </div>

                      {/* Top Right Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenDeleteModal(agency)}
                          className="w-6 h-6 bg-[#FEE2E2] hover:bg-red-100 rounded-md flex items-center justify-center text-[#EF4444] transition-colors cursor-pointer"
                          title="Delete Agency"
                        >
                          <Trash2 size={12} />
                        </button>

                        <span
                          className={`text-[10px] sm:text-xs font-semibold px-2.5 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
                            agency.status === "Active"
                              ? "bg-[#DCFCE7] text-[#166534]"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {agency.status}
                        </span>
                      </div>
                    </div>

                    {/* Body Content */}
                    <div className="space-y-0.5 my-3 text-xs text-[#94A3B8] font-medium">
                      <p className="whitespace-nowrap overflow-hidden text-ellipsis"><HighlightText text={agency.contact_email} query={searchQuery} /></p>
                      <p className="whitespace-nowrap">{agency.contact_phone}</p>
                      <p className="whitespace-nowrap">
                        {agency.credentials_configured ? `Credentials Configured (…${agency.api_key_last4})` : "No API key issued yet"}
                      </p>
                    </div>

                    {/* Divider Line */}
                    <div className="border-t border-gray-100 mb-4" />
                  </div>

                  {/* Bottom Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleAgencyStatus(agency)}
                      className="flex-1 bg-[#E2E8F0] hover:bg-slate-300 text-slate-800 font-bold text-xs py-2 px-2 rounded-xl transition-colors cursor-pointer text-center whitespace-nowrap"
                    >
                      {agency.status === "Active" ? "Disable Agency" : "Enable Agency"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRotateApiKey(agency)}
                      className="flex-1 bg-[#E0E7FF] hover:bg-indigo-200 text-[#3B82F6] font-bold text-xs py-2 px-2 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Key size={14} className="text-[#3B82F6] shrink-0" />
                      <span className="whitespace-nowrap">Rotate API Key</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* ================= MODAL FLOW SCREENS ================= */}
      <AnimatePresence>
        {activeModal && (
          <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActiveModal(null)}
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            />

            {/* Modal Container */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative bg-white rounded-[24px] shadow-2xl z-10 w-full max-w-[500px] my-auto overflow-hidden border border-gray-100 flex flex-col"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-2 rounded-full hover:bg-gray-100 transition-colors z-20 cursor-pointer"
              >
                <X size={18} />
              </button>

              {/* SCREEN 2: ADD / EDIT DISTRIBUTION AGENCY FORM */}
              {activeModal === "ADD_EDIT" && (
                <div className="p-6 sm:p-8">
                  <h2 className="text-xl font-bold text-gray-900 mb-6">
                    {formMode === "add" ? "Add Distribution Agency" : "Edit Distribution Agency"}
                  </h2>

                  <AgencyForm
                    key={`${formMode}-${selectedAgency?.id || "new"}`}
                    mode={formMode}
                    agency={formMode === "edit" ? selectedAgency : null}
                    saving={saving}
                    formError={formError}
                    onCancel={() => setActiveModal(null)}
                    onSubmit={handleSubmitForm}
                  />
                </div>
              )}

              {/* SCREEN 3: AGENCY CREDENTIAL GENERATED */}
              {activeModal === "CREDENTIALS" && (
                <div className="p-7 sm:p-9">
                  <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-1">
                    Agency credential generated
                  </h2>
                  <p className="text-xs sm:text-sm text-red-500 font-medium mb-6">
                    Copy this key now. It will not be shown again.
                  </p>

                  <div className="space-y-5 mb-8">
                    <div>
                      <label className="block text-xs sm:text-sm font-bold text-gray-800 mb-1.5">
                        Agency ID:<span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={generatedCreds.agencyId || ""}
                        className="w-full px-4 py-3 bg-[#F3F4F6] border-none rounded-xl text-sm text-gray-700 font-medium focus:outline-none placeholder-gray-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs sm:text-sm font-bold text-gray-800 mb-1.5">
                        API Key:<span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          readOnly
                          value={generatedCreds.apiKey || ""}
                          className="w-full pl-4 pr-11 py-3 bg-[#F3F4F6] border-none rounded-xl text-sm text-gray-700 font-medium focus:outline-none placeholder-gray-400 font-mono text-xs sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={handleCopyKey}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-700 hover:text-blue-600 transition-colors cursor-pointer"
                          title="Copy API Key"
                        >
                          {copiedKey ? <Check size={18} className="text-emerald-600" /> : <Copy size={18} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleFinishCredentials}
                      className="bg-[#2563EB] hover:bg-blue-700 text-white font-semibold py-3 px-6 rounded-xl shadow-sm transition-colors text-sm cursor-pointer"
                    >
                      I have saved the key
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 4: DELETE AGENCY CONFIRMATION */}
              {activeModal === "DELETE_CONFIRM" && (
                <div className="p-6 sm:p-8 text-center">
                  <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4 text-red-600">
                    <div className="w-8 h-8 rounded-full bg-red-600 text-white font-bold flex items-center justify-center text-lg">!</div>
                  </div>

                  <h2 className="text-xl font-bold text-gray-900 mb-2">Delete Agency?</h2>
                  <p className="text-xs sm:text-sm text-gray-500 max-w-sm mx-auto mb-6 leading-relaxed">
                    Are you sure you want to delete this agency? This action cannot be undone and will remove all credentials.
                  </p>

                  <div className="grid grid-cols-2 gap-3.5">
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="w-full py-2.5 px-4 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer text-center"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmDelete}
                      className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm shadow-md shadow-red-100 transition-colors cursor-pointer text-center"
                    >
                      Delete Agency
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 5: CONGRATULATIONS SUCCESS */}
              {activeModal === "CONGRATS" && (
                <div className="p-6 sm:p-8 text-center">
                  <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5 ${congratsTheme === "red" ? "bg-red-100 text-red-600" : "bg-blue-100 text-blue-600"}`}>
                    <Check size={30} />
                  </div>

                  <h2 className="text-2xl font-bold text-gray-900 mb-2">
                    {congratsTheme === "red" ? "Agency Deleted" : "Congratulations!"}
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-500 max-w-sm mx-auto mb-6">
                    {congratsMessage}
                  </p>

                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className={`w-full font-semibold py-3 rounded-xl shadow-md transition-colors cursor-pointer text-sm text-white ${
                      congratsTheme === "blue"
                        ? "bg-[#2563EB] hover:bg-blue-700"
                        : "bg-[#E52629] hover:bg-red-700"
                    }`}
                  >
                    Back to Agency List
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
