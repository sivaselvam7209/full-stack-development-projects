import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Dialog } from "@headlessui/react";
import { X, Search, Share2, Loader2, Check, Building2, Info } from "lucide-react";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const AGENCY_FIELDS = [
  { kind: "Agency", get: (a) => a.name },
  { kind: "Code", get: (a) => a.agency_code },
];

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const SEARCH_FROM = 6;   // show the search box once the list gets longer than this

/**
 * Admin "share" action on a cruise listing: the distribution agencies (Agency
 * Management) the cruise is offered to — as many as wanted. Each agency is
 * ticked or unticked on its own; saving sends only what changed, so the
 * cruise's other agencies are never touched.
 * cruise: the listing row ({ id, cruiseName, … }); null = closed.
 */
export default function ExternalDistributionModal({ cruise, onClose, onSaved }) {
  return (
    <Dialog open={Boolean(cruise)} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="bg-white w-full max-w-[540px] rounded-2xl p-6 sm:p-8 shadow-2xl relative max-h-[90vh] flex flex-col">
          {cruise && <DistributionForm key={cruise.id} cruise={cruise} onClose={onClose} onSaved={onSaved} />}
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}

function DistributionForm({ cruise, onClose, onSaved }) {
  const [load, setLoad] = useState({ loading: true, error: "", agencies: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const [initial, setInitial] = useState(() => new Set());
  const [selected, setSelected] = useState(() => new Set());
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const closeTimer = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE}/admin/cruises/${cruise.id}/distribution`, { credentials: "include" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 401) throw new Error("Your session has expired. Please log in again.");
          throw new Error(typeof body.detail === "string" ? body.detail : "Couldn't load the distribution agencies.");
        }
        return body;
      })
      .then((body) => {
        if (cancelled) return;
        const agencies = Array.isArray(body.agencies) ? body.agencies : [];
        const ids = new Set(agencies.filter((a) => a.selected).map((a) => a.id));
        setLoad({ loading: false, error: "", agencies });
        setInitial(ids);
        setSelected(new Set(ids));
      })
      .catch((err) => {
        if (!cancelled) setLoad({ loading: false, error: err.message || "Couldn't load the distribution agencies.", agencies: [] });
      });
    return () => { cancelled = true; };
  }, [cruise.id, reloadKey]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const { loading, error, agencies } = load;
  // An inactive agency keeps a cruise it already has, but can't be given a new one
  const isLocked = (agency) => agency.status !== "Active" && !initial.has(agency.id);
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () => (needle
      ? agencies.filter((a) => `${a.name} ${a.agency_code}`.toLowerCase().includes(needle))
      : agencies),
    [agencies, needle]
  );
  // Only what changed goes to the server: agencies ticked and unticked here
  const added = [...selected].filter((id) => !initial.has(id));
  const removed = [...initial].filter((id) => !selected.has(id));
  const changed = added.length > 0 || removed.length > 0;

  // Any number of agencies: ticking adds one, unticking removes just that one
  const toggle = (agency) => {
    if (isLocked(agency)) return;
    setSaveError("");
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(agency.id)) next.delete(agency.id);
      else next.add(agency.id);
      return next;
    });
  };

  const retry = () => {
    setLoad({ loading: true, error: "", agencies: [] });
    setReloadKey((n) => n + 1);
  };

  const save = async () => {
    if (saving || saved || !changed) return;
    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch(`${BASE}/admin/cruises/${cruise.id}/distribution`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ add_ids: added, remove_ids: removed }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) throw new Error("Your session has expired. Please log in again.");
        throw new Error(typeof body.detail === "string" ? body.detail : "Couldn't save the distribution. Please try again.");
      }
      setSaved(true);
      onSaved?.(body);
      closeTimer.current = setTimeout(onClose, 900);
    } catch (err) {
      setSaveError(err.message || "Couldn't save the distribution. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button type="button" onClick={onClose} aria-label="Close"
        className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-2 rounded-full hover:bg-gray-100 cursor-pointer">
        <X size={18} />
      </button>

      <div className="flex items-center gap-3 pr-8">
        <span className="w-10 h-10 rounded-xl bg-[#E6F1FF] flex items-center justify-center shrink-0">
          <Share2 size={18} className="text-[#2563EB]" />
        </span>
        <div className="min-w-0">
          <Dialog.Title className="text-xl font-bold text-[#141414]">External Distribution</Dialog.Title>
          <p className="text-sm text-gray-500 truncate">
            Cruise: <span className="font-semibold text-[#141414]">{cruise.cruiseName}</span>
          </p>
        </div>
      </div>

      <p className="text-sm text-gray-500 mt-4">Select the distribution agencies this cruise is offered to.</p>
      <p className="mt-2 flex items-start gap-2 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-3 py-2">
        <Info size={14} className="shrink-0 mt-px" />
        Share this cruise with as many agencies as you like. Ticking an agency adds it; unticking removes only that agency — the others keep the cruise.
      </p>

      <div className="mt-3 flex-1 min-h-0 flex flex-col">
        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-gray-400" role="status">
            <Loader2 size={16} className="animate-spin" /> Loading agencies…
          </div>
        ) : error ? (
          <div className="py-8 text-center">
            <p className="text-sm text-red-600 mb-3" role="alert">{error}</p>
            <button type="button" onClick={retry}
              className="border border-gray-300 text-gray-700 font-semibold text-sm px-5 py-2 rounded-lg hover:bg-gray-50 cursor-pointer">
              Try Again
            </button>
          </div>
        ) : agencies.length === 0 ? (
          <div className="py-8 text-center">
            <span className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
              <Building2 size={20} className="text-gray-400" />
            </span>
            <p className="text-sm font-semibold text-[#141414]">No distribution agencies yet</p>
            <p className="text-sm text-gray-500 mt-1">Add an agency in Agency Management to distribute this cruise.</p>
            <Link to="/agency-management" onClick={onClose}
              className="inline-block mt-4 text-sm font-semibold text-[#2563EB] hover:underline">
              Go to Agency Management
            </Link>
          </div>
        ) : (
          <>
            {agencies.length > SEARCH_FROM && (
              <SearchSuggest value={query} onChange={setQuery} rows={agencies} fields={AGENCY_FIELDS} className="mb-3">
                {(input) => (
                  <div className="flex items-center gap-2 bg-[#F3F4F6] rounded-lg px-3 py-2 border border-transparent focus-within:border-blue-500">
                    <Search size={15} className="text-gray-400 shrink-0" />
                    <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={60}
                      placeholder="Search by agency name or code" aria-label="Search agencies"
                      className="bg-transparent outline-none text-sm w-full min-w-0" {...input} />
                  </div>
                )}
              </SearchSuggest>
            )}

            <div className="flex items-center justify-between gap-3 px-1 pb-2 border-b border-gray-100">
              <span className="text-xs font-semibold text-gray-600">Agencies</span>
              <span className="text-xs text-gray-400">
                {selected.size ? `Shared with ${selected.size === 1 ? "1 agency" : `${selected.size} agencies`}` : "Not shared"}
              </span>
            </div>
            {changed && (
              <p className="mt-2 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2" role="status">
                {[
                  added.length ? `Adding ${added.length} ${added.length === 1 ? "agency" : "agencies"}` : "",
                  removed.length ? `${added.length ? "removing" : "Removing"} ${removed.length} ${removed.length === 1 ? "agency" : "agencies"}` : "",
                ].filter(Boolean).join(" · ")} — saved when you click Save Distribution.
              </p>
            )}

            <ul className="flex-1 min-h-0 overflow-y-auto max-h-72 divide-y divide-gray-100">
              {visible.map((agency) => {
                const locked = isLocked(agency);
                const checked = selected.has(agency.id);
                return (
                  <li key={agency.id}>
                    <label className={`flex items-center gap-3 px-1 py-3 ${locked ? "cursor-not-allowed" : "cursor-pointer hover:bg-gray-50"}`}
                      title={locked ? "This agency is inactive and can't receive new cruises" : undefined}>
                      <input type="checkbox" checked={checked} disabled={locked}
                        onChange={() => toggle(agency)}
                        className="w-4 h-4 rounded accent-blue-600 cursor-pointer disabled:cursor-not-allowed shrink-0" />
                      <span className={`min-w-0 flex-1 ${locked ? "opacity-50" : ""}`}>
                        <span className="block text-sm font-semibold text-[#141414] truncate"><HighlightText text={agency.name} query={query} /></span>
                        <span className="block text-xs text-gray-500 font-mono"><HighlightText text={agency.agency_code} query={query} /></span>
                      </span>
                      {agency.status !== "Active" && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-100 px-2 py-0.5 rounded shrink-0">
                          Inactive
                        </span>
                      )}
                    </label>
                  </li>
                );
              })}
              {visible.length === 0 && (
                <li className="py-6 text-center text-sm text-gray-400">No agencies match your search.</li>
              )}
            </ul>
          </>
        )}
      </div>

      {saveError && (
        <p className="mt-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2" role="alert">{saveError}</p>
      )}

      <div className="flex justify-end gap-3 mt-6">
        <button type="button" onClick={onClose}
          className="border border-gray-300 text-gray-700 font-semibold text-sm px-6 py-2.5 rounded-lg hover:bg-gray-50 cursor-pointer">
          Cancel
        </button>
        {!loading && !error && agencies.length > 0 && (
          <button type="button" onClick={save} disabled={saving || saved || !changed}
            className={`flex items-center gap-1.5 text-white font-semibold text-sm px-6 py-2.5 rounded-lg transition-colors ${
              saved ? "bg-emerald-600" : "bg-[#2563EB] hover:bg-blue-700 disabled:bg-blue-300 disabled:cursor-not-allowed cursor-pointer"
            }`}>
            {saving && <Loader2 size={15} className="animate-spin" />}
            {saved && <Check size={15} />}
            {saved ? "Saved" : saving ? "Saving…" : "Save Distribution"}
          </button>
        )}
      </div>
    </>
  );
}
