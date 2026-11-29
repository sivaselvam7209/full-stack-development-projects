import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, X } from "lucide-react";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const MotionDiv = motion.div;

const money = (value) => (value == null || value === ""
  ? "—"
  : `$${(Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`);
const duration = (value) => {
  const s = String(value ?? "").trim();
  if (!s) return "—";
  return /^\d+$/.test(s) ? `${s} Day${s === "1" ? "" : "s"}` : s;
};

export function Field({ label, children }) {
  return (
    <div className="grid grid-cols-[42%_58%] sm:grid-cols-[180px_1fr] items-start gap-x-2">
      <span className="text-gray-500 font-medium">{label}</span>
      <span className="font-semibold text-gray-900 break-words min-w-0">: {children}</span>
    </div>
  );
}

export function ModalShell({ label, maxWidth, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-6">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <MotionDiv
        role="dialog"
        aria-modal="true"
        aria-label={label}
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className={`relative z-10 bg-white rounded-[24px] shadow-2xl w-full ${maxWidth} max-h-[90vh] overflow-y-auto border border-gray-100 text-left`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 p-2 rounded-full hover:bg-gray-100 transition-colors z-20 cursor-pointer"
        >
          <X size={18} />
        </button>
        {children}
      </MotionDiv>
    </div>
  );
}

const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const samePort = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const MAX_CABINS = 3;

function PartnerCell({ partner }) {
  const count = partner.cruises.length;
  return (
    <div className="flex items-start gap-3 min-w-0">
      <span className="w-9 h-9 rounded-full bg-[#EEF2FF] text-[#2563EB] text-xs font-bold flex items-center justify-center shrink-0">
        {initials(partner.partner_name)}
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-[#141414] capitalize break-words leading-tight">{partner.partner_name}</p>
        {partner.company_name && <p className="text-xs text-gray-500 mt-0.5 capitalize break-words">{partner.company_name}</p>}
        <p className="text-[11px] text-gray-400 mt-1">
          {count ? `${count} cruise${count === 1 ? "" : "s"} · ${partner.active} active` : "No cruises yet"}
        </p>
      </div>
    </div>
  );
}

/** The ports in order — first and last marked — e.g. ● Chennai → Goa ●. */
function Route({ ports }) {
  if (!ports?.length) return <span className="text-gray-400">—</span>;
  const last = ports.length - 1;
  const roundTrip = last > 0 && samePort(ports[0], ports[last]);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {ports.map((port, i) => (
          // the arrow stays with the port after it, so a wrapped route never ends on an arrow
          <span key={`${port}-${i}`} className="inline-flex items-center gap-1.5">
            {i > 0 && <ArrowRight size={12} className="text-gray-300 shrink-0" aria-hidden="true" />}
            <span className={`inline-flex items-center gap-1.5 capitalize ${i === 0 || i === last ? "font-semibold text-gray-800" : "text-gray-600"}`}>
              {(i === 0 || i === last) && (
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${i === 0 ? "bg-emerald-500" : "bg-[#2563EB]"}`} aria-hidden="true" />
              )}
              {port}
            </span>
          </span>
        ))}
      </div>
      {(roundTrip || last > 1) && (
        <p className="text-[11px] text-gray-400 mt-1">
          {roundTrip ? "Round trip" : `${last - 1} stop${last - 1 === 1 ? "" : "s"} on the way`}
        </p>
      )}
    </div>
  );
}

/** The first few cabin types; "+N more" opens the rest, "Show less" folds them again. */
function Cabins({ cabins }) {
  const [open, setOpen] = useState(false);
  if (!cabins?.length) return <span className="text-gray-400">—</span>;
  const hidden = cabins.length - MAX_CABINS;
  const shown = open ? cabins : cabins.slice(0, MAX_CABINS);
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((cabin) => (
        <span key={cabin} className="inline-block text-[11px] font-medium bg-gray-50 border border-gray-200 text-gray-700 rounded-md px-2 py-0.5 whitespace-nowrap capitalize">
          {cabin}
        </span>
      ))}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          title={open ? "Show fewer cabins" : `Show all ${cabins.length} cabins`}
          className="inline-block text-[11px] font-semibold bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#2563EB] rounded-md px-2 py-0.5 whitespace-nowrap select-none cursor-pointer transition-colors"
        >
          {open ? "Show less" : `+${hidden} more`}
        </button>
      )}
    </div>
  );
}

function Status({ status }) {
  if (!status) return <span className="text-gray-400 text-xs">—</span>;
  const active = status === "Active";
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold rounded-full px-2.5 py-1 whitespace-nowrap ${
      active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600"}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-gray-400"}`} aria-hidden="true" />
      {status}
    </span>
  );
}

/**
 * Admin "Partner's Cruise Details" (Partner Management page): which partner
 * runs which cruise — duration, base price, cabins, the ports it covers in
 * order (Chennai → Goa) and whether it is active — one block per partner.
 * Payments live in Partner Payouts below. search: the page's search box.
 * refreshSignal: bump to reload.
 */
export default function PartnerAccountDetails({ search = "", refreshSignal = 0 }) {
  const [state, setState] = useState({ rows: [], loading: true, error: "" });

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/partner_account/admin/partner-cruises`, { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && typeof data.detail === "string" && data.detail) || `Failed to load partner cruises (${res.status})`);
      setState({ rows: Array.isArray(data) ? data : [], loading: false, error: "" });
    } catch (e) {
      setState((prev) => ({ ...prev, loading: false, error: e.message || "Failed to load partner cruises" }));
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshSignal]);

  // One group per partner (rows arrive sorted by partner, then cruise)
  const partners = useMemo(() => {
    const q = search.trim().toLowerCase();
    const has = (values) => values.some((value) => String(value || "").toLowerCase().includes(q));
    const map = new Map();
    state.rows.forEach((row) => {
      if (!map.has(row.partner_user_id)) {
        map.set(row.partner_user_id, { partner_user_id: row.partner_user_id, partner_name: row.partner_name, company_name: row.company_name, cruises: [] });
      }
      if (row.cruise_id) map.get(row.partner_user_id).cruises.push(row);
    });
    return [...map.values()]
      .map((p) => {
        const cruises = !q || has([p.partner_name, p.company_name]) ? p.cruises
          : p.cruises.filter((c) => has([c.cruise_name, ...(c.ports || []), ...(c.cabins || [])]));
        return { ...p, cruises, active: cruises.filter((c) => c.status === "Active").length };
      })
      .filter((p) => !q || p.cruises.length || has([p.partner_name, p.company_name]));
  }, [state.rows, search]);

  const totals = useMemo(() => {
    const cruises = partners.flatMap((p) => p.cruises);
    const active = cruises.filter((c) => c.status === "Active").length;
    return [
      ["Partners", partners.length, "text-[#141414]"],
      ["Cruises", cruises.length, "text-[#141414]"],
      ["Active", active, "text-emerald-600"],
      ["Inactive", cruises.length - active, "text-gray-500"],
    ];
  }, [partners]);

  const emptyText = state.error || (search.trim() ? "No partner cruises match your search." : "No partners found.");

  return (
    <section id="sec-partner-cruises" className="bg-white rounded-lg p-4 sm:p-6 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Partner&apos;s Cruise Details</h2>
          <p className="text-sm text-gray-400 mt-0.5">Which partner runs which cruise — duration, base price, cabins and the ports it covers</p>
        </div>
        {!state.loading && !state.error && (
          <div className="flex flex-wrap gap-2">
            {totals.map(([label, value, cls]) => (
              <div key={label} className="bg-[#F8FAFC] border border-gray-100 rounded-lg px-3 py-1.5 text-center min-w-[72px]">
                <p className={`text-sm font-bold leading-tight ${cls}`}>{value}</p>
                <p className="text-[10px] text-gray-500 font-medium uppercase tracking-wide">{label}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Table — desktop */}
      <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
        <table className="w-full table-fixed text-sm text-left min-w-[980px]">
          <colgroup>
            <col className="w-[18%]" />
            <col className="w-[14%]" />
            <col className="w-[9%]" />
            <col className="w-[11%]" />
            <col className="w-[19%]" />
            <col className="w-[20%]" />
            <col className="w-[9%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-gray-100 bg-[#F8F8F8]">
              <th className="py-3 px-4 text-[#141414] font-semibold">Partner Name</th>
              <th className="py-3 px-4 text-[#141414] font-semibold">Cruise Name</th>
              <th className="py-3 px-4 text-[#141414] font-semibold">Duration</th>
              <th className="py-3 px-4 text-[#141414] font-semibold">Base Price</th>
              <th className="py-3 pl-6 pr-4 text-[#141414] font-semibold">Cabin Names</th>
              <th className="py-3 px-4 text-[#141414] font-semibold">Ports Covered</th>
              <th className="py-3 px-4 text-[#141414] font-semibold">Status</th>
            </tr>
          </thead>
          {state.loading || partners.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={7} className={`text-center py-8 text-sm ${state.error ? "text-red-500" : "text-gray-400"}`}>
                  {state.loading ? "Loading partner cruises…" : emptyText}
                </td>
              </tr>
            </tbody>
          ) : partners.map((partner) => (
            <tbody key={partner.partner_user_id} className="border-b border-gray-200 last:border-b-0">
              {partner.cruises.length === 0 ? (
                <tr className="align-top">
                  <td className="py-4 px-4"><PartnerCell partner={partner} /></td>
                  <td colSpan={6} className="py-4 px-4 text-xs text-gray-400 italic">No cruise listed yet</td>
                </tr>
              ) : partner.cruises.map((row, i) => (
                <tr key={row.cruise_id} className={`align-top hover:bg-gray-50/60 transition-colors ${i > 0 ? "border-t border-gray-100" : ""}`}>
                  {i === 0 && (
                    <td rowSpan={partner.cruises.length} className="py-4 px-4 bg-white border-r border-gray-100">
                      <PartnerCell partner={partner} />
                    </td>
                  )}
                  <td className="py-4 px-4 font-medium text-gray-800 capitalize break-words">{row.cruise_name}</td>
                  <td className="py-4 px-4 text-gray-600 whitespace-nowrap">{duration(row.duration)}</td>
                  <td className="py-4 px-4 font-semibold text-gray-900 whitespace-nowrap tabular-nums">{money(row.base_price)}</td>
                  <td className="py-4 pl-6 pr-4"><Cabins cabins={row.cabins} /></td>
                  <td className="py-4 px-4 text-xs"><Route ports={row.ports} /></td>
                  <td className="py-4 px-4"><Status status={row.status} /></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      {/* Cards — mobile */}
      <div className="block md:hidden space-y-3">
        {state.loading || partners.length === 0 ? (
          <p className={`text-center py-6 text-sm ${state.error ? "text-red-500" : "text-gray-400"}`}>
            {state.loading ? "Loading partner cruises…" : emptyText}
          </p>
        ) : partners.map((partner) => (
          <div key={partner.partner_user_id} className="rounded-xl border border-gray-200/80 overflow-hidden">
            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-gray-100"><PartnerCell partner={partner} /></div>
            {partner.cruises.length === 0 ? (
              <p className="px-4 py-3 text-xs text-gray-400 italic">No cruise listed yet</p>
            ) : (
              <div className="divide-y divide-gray-100">
                {partner.cruises.map((row) => (
                  <div key={row.cruise_id} className="px-4 py-3 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sm text-gray-900 capitalize break-words">{row.cruise_name}</p>
                      <Status status={row.status} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><p className="text-gray-400">Duration</p><p className="text-gray-800 font-medium">{duration(row.duration)}</p></div>
                      <div><p className="text-gray-400">Base price</p><p className="text-gray-900 font-semibold">{money(row.base_price)}</p></div>
                    </div>
                    <div><p className="text-gray-400 mb-1">Cabins</p><Cabins cabins={row.cabins} /></div>
                    <div><p className="text-gray-400 mb-1">Ports covered</p><Route ports={row.ports} /></div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
