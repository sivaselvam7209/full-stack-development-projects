/**
 * Cruise_mapping_table.jsx
 * Temporary table — reflects cruise_mappings DB to frontend. Supports delete.
 * Triggered by clicking "AI-Powered" on the landing page header.
 * All backend + frontend logic for this feature lives here.
 */
import { useState, useEffect, useMemo } from "react";
import { X, Search, RefreshCw, Trash2 } from "lucide-react";

const BASE = import.meta.env.VITE_API_BASE_URL;
const API_URL    = `${BASE}/cruise-mapping-table`;
const DELETE_URL = `${BASE}/cruise-mapping-table`;  // public delete — no auth needed

// All columns shown in the table
const COLUMNS = [
  { key: "id",           label: "#",            width: "w-12"  },
  { key: "cruise",       label: "Cruise",       width: "w-48"  },
  { key: "destination",  label: "Destination",  width: "w-36"  },
  { key: "duration",     label: "Duration",     width: "w-28"  },
  { key: "budget",       label: "Budget",       width: "w-28"  },
  { key: "travel_style", label: "Travel Style", width: "w-32"  },
  { key: "is_active",    label: "Status",       width: "w-24"  },
  { key: "action",       label: "Action",       width: "w-20"  },
];

const FILTER_COLS = COLUMNS.filter(c => c.key !== "id" && c.key !== "action");

// ── Main component ─────────────────────────────────────────────────
export default function CruiseMappingTable({ onClose }) {
  const [rows, setRows]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [filters, setFilters]   = useState(() =>
    Object.fromEntries(FILTER_COLS.map(c => [c.key, ""]))
  );

  const fetchData = () => {
    setLoading(true);
    setError("");
    fetch(API_URL)
      .then(r => r.ok ? r.json() : Promise.reject(`HTTP ${r.status}`))
      .then(data => { setRows(data); setLoading(false); })
      .catch(e  => { setError(String(e)); setLoading(false); });
  };

  useEffect(() => { fetchData(); }, []);

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this cruise mapping? This cannot be undone.")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`${DELETE_URL}/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok || res.status === 204) {
        setRows(prev => prev.filter(r => r.id !== id));
      } else {
        const e = await res.json().catch(() => ({}));
        alert(e.detail || `Delete failed (HTTP ${res.status}).`);
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleActive = async (row) => {
    setTogglingId(row.id);
    const nextActive = !row.is_active;
    try {
      const res = await fetch(`${API_URL}/${row.id}/status`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (res.ok) {
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, is_active: nextActive } : r));
      } else {
        const e = await res.json().catch(() => ({}));
        alert(e.detail || `Status update failed (HTTP ${res.status}).`);
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setTogglingId(null);
    }
  };

  // Unique dropdown options per filterable column
  const options = useMemo(() => {
    const o = {};
    FILTER_COLS.forEach(({ key }) => {
      o[key] = [...new Set(rows.map(r => String(r[key])))].sort();
    });
    return o;
  }, [rows]);

  // Apply all active filters
  const filtered = useMemo(() => rows.filter(row =>
    FILTER_COLS.every(({ key }) => {
      const f = filters[key];
      if (!f) return true;
      return String(row[key]).toLowerCase().includes(f.toLowerCase());
    })
  ), [rows, filters]);

  const setFilter  = (key, val) => setFilters(prev => ({ ...prev, [key]: val }));
  const clearAll   = () => setFilters(Object.fromEntries(FILTER_COLS.map(c => [c.key, ""])));
  const activeCount   = filtered.filter(r => r.is_active).length;
  const inactiveCount = filtered.filter(r => !r.is_active).length;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col">

        {/* ── Header bar ─────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-gray-800">Cruise Mapping Table</h2>
            <p className="text-xs text-amber-500 mt-0.5">
              ⚠ Temporary view — reflects DB directly. Delete removes from DB permanently.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {/* Stats */}
            <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
              {activeCount} Active
            </span>
            <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full font-medium">
              {inactiveCount} Inactive
            </span>
            <span className="text-xs text-gray-400">{filtered.length} / {rows.length} rows</span>

            <button
              onClick={clearAll}
              className="text-xs text-blue-500 hover:underline"
            >
              Clear Filters
            </button>
            <button
              onClick={fetchData}
              title="Refresh"
              className="text-gray-400 hover:text-blue-500 transition"
            >
              <RefreshCw size={15} />
            </button>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* ── Table ──────────────────────────────────────────────── */}
        <div className="overflow-auto flex-1">
          {loading ? (
            <div className="flex items-center justify-center h-48 text-gray-400 text-sm gap-2">
              <RefreshCw size={16} className="animate-spin" /> Loading from database...
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center h-48 gap-3">
              <p className="text-red-400 text-sm">{error}</p>
              <button onClick={fetchData} className="text-xs text-blue-500 underline">Retry</button>
            </div>
          ) : (
            <table className="w-full text-sm" style={{ minWidth: 900 }}>
              <thead className="sticky top-0 z-10">
                <tr className="bg-gray-50 text-xs font-semibold text-gray-500 uppercase tracking-wide text-left">
                  {COLUMNS.map(col => (
                    <th key={col.key} className={`px-4 py-2.5 ${col.width}`}>{col.label}</th>
                  ))}
                </tr>
                {/* Filter row — one empty td for # column, then filter per filterable column */}
                <tr className="bg-white border-b border-gray-100"><td className="px-4 py-1.5" />{FILTER_COLS.map(({ key }) => (
                    <td key={key} className="px-2 py-1.5">
                      {key === "is_active" ? (
                        <select
                          value={filters[key]}
                          onChange={e => setFilter(key, e.target.value)}
                          className="w-full border border-gray-200 rounded-md px-2 py-1 text-xs bg-gray-50 focus:outline-none focus:border-blue-300"
                        >
                          <option value="">All</option>
                          <option value="true">Active</option>
                          <option value="false">Inactive</option>
                        </select>
                      ) : (
                        <div className="relative">
                          <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none" />
                          <input
                            type="text"
                            value={filters[key]}
                            onChange={e => setFilter(key, e.target.value)}
                            placeholder="Filter…"
                            className="w-full pl-6 pr-2 py-1 border border-gray-200 rounded-md text-xs bg-gray-50 focus:outline-none focus:border-blue-300"
                          />
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              </thead>

              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNS.length} className="py-12 text-center text-gray-400 text-sm">
                      No rows match the current filters.
                    </td>
                  </tr>
                ) : filtered.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={`border-t border-gray-50 hover:bg-blue-50/20 transition-colors ${!row.is_active ? "opacity-50" : ""}`}
                  >
                    <td className="px-4 py-2.5 text-gray-400 text-xs font-mono">{idx + 1}</td>
                    <td className="px-4 py-2.5 font-medium text-gray-800">{row.cruise}</td>
                    <td className="px-4 py-2.5 text-gray-600">{row.destination}</td>
                    <td className="px-4 py-2.5 text-gray-600">{row.duration}</td>
                    <td className="px-4 py-2.5 text-gray-600">{row.budget}</td>
                    <td className="px-4 py-2.5 text-gray-600">{row.travel_style}</td>
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => handleToggleActive(row)}
                        disabled={togglingId === row.id}
                        title={row.is_active ? "Click to set inactive" : "Click to set active"}
                        className={`inline-block px-2.5 py-0.5 rounded text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                          row.is_active
                            ? "bg-green-100 text-green-700 hover:bg-green-200"
                            : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                        }`}
                      >
                        {row.is_active ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => handleDelete(row.id)}
                        disabled={deletingId === row.id}
                        title="Delete mapping"
                        className="p-1.5 rounded hover:bg-red-50 transition-colors disabled:opacity-40"
                      >
                        <Trash2 size={14} className="text-red-500" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* ── Footer ─────────────────────────────────────────────── */}
        <div className="px-6 py-3 border-t border-gray-100 flex items-center justify-between shrink-0">
          <span className="text-xs text-gray-400 font-mono">
            GET {API_URL}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
