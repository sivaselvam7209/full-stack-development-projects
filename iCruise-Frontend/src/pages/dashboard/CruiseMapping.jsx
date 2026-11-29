import React, { useState, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import SuccessPage from "./SuccessPage";

const BASE = import.meta.env.VITE_API_BASE_URL;

const SelectField = ({ label, value, onChange, options, placeholder, error }) => (
  <div className="flex flex-col gap-4">
    <span className="text-sm font-semibold text-gray-700 px-1">{label}</span>
    <div className="relative">
      <select
        title={value || placeholder}
        className={`w-full appearance-none border rounded-xl px-3 py-3 pr-10 bg-gray-50/50 text-gray-600 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer transition-all ${error ? "border-red-400" : "border-gray-200"}`}
        value={value}
        onChange={onChange}
      >
        <option value="" disabled>{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>{opt.name}</option>
        ))}
      </select>
      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
        <ChevronDown size={18} strokeWidth={2.5} />
      </div>
    </div>
    {error && <p className="text-red-500 text-xs -mt-2 px-1">{error}</p>}
  </div>
);

export default function CruiseMapping({ onBack, isFirst }) {
  const [openSuccess, setOpenSuccess] = useState(false);
  const [loading, setLoading]         = useState(true);
  const [saving, setSaving]           = useState(false);
  const [fetchError, setFetchError]   = useState("");

  const [cruises, setCruises]           = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [durations, setDurations]       = useState([]);
  const [budgets, setBudgets]           = useState([]);
  const [travelStyles, setTravelStyles] = useState([]);

  const [form, setForm] = useState({
    cruise: "", destination: "", duration: "", budget: "", travelStyle: "",
  });

  // Per-field error messages (CM_09–CM_13)
  const [formErrors, setFormErrors] = useState({
    cruise: "", destination: "", duration: "", budget: "", travelStyle: "",
  });
  const [duplicateError, setDuplicateError] = useState("");

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      setFetchError("");
      try {
        const [listingCruises, cmList, d, dur, b, ts] = await Promise.all([
          // Fetch main cruise LISTING (active only for the dropdown)
          fetch(`${BASE}/admin/cruises`, { credentials: "include" }).then((r) => r.ok ? r.json() : []).catch(() => []),
          // Fetch cruise_masters (for ID lookup)
          fetch(`${BASE}/cruise-master`, { credentials: "include" }).then((r) => r.ok ? r.json() : []).catch(() => []),
          fetch(`${BASE}/destinations/`,           { credentials: "include" }).then((r) => r.json()),
          fetch(`${BASE}/durations`,                { credentials: "include" }).then((r) => r.json()),
          fetch(`${BASE}/budget_categories`,       { credentials: "include" }).then((r) => r.json()),
          fetch(`${BASE}/travel-styles?skip=0&limit=100`, { credentials: "include" }).then((r) => r.json()),
        ]);

        // CM_01: Show ALL active, non-deleted listing cruises.
        // Use listing_cruise_name field so the backend can auto-create cruise_master if needed.
        const activeListing = (Array.isArray(listingCruises) ? listingCruises : [])
          .filter((c) => String(c.Status || c.status || "").toLowerCase() === "active" && !c.is_deleted);

        const cruiseOptions = activeListing.map((listing) => {
          const name = listing.cruiseName || listing.name || "";
          if (!name) return null;
          // Find cruise_master if it already exists (for backward compat)
          const cm = (Array.isArray(cmList) ? cmList : []).find(
            (m) => (m.listing_cruise_name || "").toLowerCase() === name.toLowerCase()
          );
          return {
            id: name,                          // use cruise NAME as the select value (always unique)
            name,
            cruise_master_id: cm ? cm.id : null,   // existing CM id if any
            listing_cruise_name: name,
          };
        }).filter(Boolean);

        setCruises(cruiseOptions);

        // CM_02: Boolean coercion for destinations — show label (includes cruise name if set)
        setDestinations(
          (Array.isArray(d) ? d : [])
            .filter((x) => Boolean(x.is_active))
            .map((x) => ({
              id: x.id,
              name: x.cruise_name ? `${x.name} (${x.cruise_name})` : x.name,
            }))
        );

        // CM_03 / CM_04: Boolean coercion for durations (is_active)
        setDurations(
          (Array.isArray(dur) ? dur : [])
            .filter((x) => Boolean(x.is_active))
            .map((x) => ({
              id:   x.id,
              name: x.category_name || x.name || `${x.min_nights}–${x.max_nights} nights`,
            }))
        );

        // CM_05: handle both status formats for budget
        setBudgets(
          (Array.isArray(b) ? b : [])
            .filter((x) => String(x.status).toUpperCase() === "ACTIVE" || Boolean(x.is_active))
            .map((x) => ({
              id:   x.id,
              name: x.category_name + (x.range_price ? ` (${x.range_price})` : ""),
            }))
        );

        // CM_06 / CM_07: filter active travel styles by is_active
        setTravelStyles(
          (Array.isArray(ts) ? ts : [])
            .filter((x) => Boolean(x.is_active))
            .map((x) => ({ id: x.id, name: x.name }))
        );
      } catch (err) {
        setFetchError("Failed to load data. Please refresh the page.");
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
  }, []);

  // CM_09–CM_13: per-field validation with specific messages
  const validateForm = () => {
    const errs = {
      cruise:      !form.cruise      ? "Cruise selection required"       : "",
      destination: !form.destination ? "Destination required"            : "",
      duration:    !form.duration    ? "Duration required"               : "",
      budget:      !form.budget      ? "Budget segment required"         : "",
      travelStyle: !form.travelStyle ? "Travel style required"           : "",
    };
    setFormErrors(errs);
    return Object.values(errs).every((e) => e === "");
  };

  const handleSubmit = async () => {
    setDuplicateError("");
    if (!validateForm()) return;

    setSaving(true);
    try {
      // Find selected cruise option (id = cruise name string)
      const selectedCruise = cruises.find((c) => c.id === form.cruise || c.name === form.cruise);
      const cmId = selectedCruise?.cruise_master_id;  // null if cruise_master doesn't exist yet

      const body = cmId
        ? {
            cruise_id:       cmId,
            destination_id:  parseInt(form.destination),
            duration_id:     parseInt(form.duration),
            budget_id:       parseInt(form.budget),
            travel_style_id: parseInt(form.travelStyle),
          }
        : {
            listing_cruise_name: selectedCruise?.listing_cruise_name || selectedCruise?.name,
            destination_id:      parseInt(form.destination),
            duration_id:         parseInt(form.duration),
            budget_id:           parseInt(form.budget),
            travel_style_id:     parseInt(form.travelStyle),
          };

      const res = await fetch(`${BASE}/cruise-mappings`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        alert("Session expired. Please log in again.");
        window.location.href = "/admin-partner-login";
        return;
      }

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        setDuplicateError(error.detail === "duplicate_mapping" || res.status === 409
          ? "Mapping already exists"
          : (error.detail || "Failed to save mapping. Please try again.")
        );
        return;
      }

      // CM_15 / CM_20: success message shown via SuccessPage
      setOpenSuccess(true);
      setForm({ cruise: "", destination: "", duration: "", budget: "", travelStyle: "" });
      setFormErrors({ cruise: "", destination: "", duration: "", budget: "", travelStyle: "" });
      setDuplicateError("");
    } catch (err) {
      console.error(err);
      alert("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6">
      <div className="bg-white rounded-xl border border-gray-100 p-6 mb-6">
        <h2 className="text-xl font-semibold text-gray-800 mb-6">Cruise Mapping</h2>

        {fetchError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-6">
            <p className="text-red-500 text-sm">{fetchError}</p>
          </div>
        )}

        {loading ? (
          <p className="text-sm text-gray-400 text-center py-10">Loading options...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <SelectField
              label="Select Cruise"    placeholder="Choose Cruise"
              value={form.cruise}      options={cruises}
              error={formErrors.cruise}
              onChange={(e) => {
                setForm((p) => ({ ...p, cruise: e.target.value }));
                if (e.target.value) setFormErrors((p) => ({ ...p, cruise: "" }));
                setDuplicateError("");
              }}
            />
            <SelectField
              label="Destination"      placeholder="Choose Destination"
              value={form.destination} options={destinations}
              error={formErrors.destination}
              onChange={(e) => {
                setForm((p) => ({ ...p, destination: e.target.value }));
                if (e.target.value) setFormErrors((p) => ({ ...p, destination: "" }));
                setDuplicateError("");
              }}
            />
            <SelectField
              label="Duration"         placeholder="Choose Duration"
              value={form.duration}    options={durations}
              error={formErrors.duration}
              onChange={(e) => {
                setForm((p) => ({ ...p, duration: e.target.value }));
                if (e.target.value) setFormErrors((p) => ({ ...p, duration: "" }));
                setDuplicateError("");
              }}
            />
            <SelectField
              label="Budget"           placeholder="Choose Budget"
              value={form.budget}      options={budgets}
              error={formErrors.budget}
              onChange={(e) => {
                setForm((p) => ({ ...p, budget: e.target.value }));
                if (e.target.value) setFormErrors((p) => ({ ...p, budget: "" }));
                setDuplicateError("");
              }}
            />
            <SelectField
              label="Travel Style"     placeholder="Choose Travel Style"
              value={form.travelStyle} options={travelStyles}
              error={formErrors.travelStyle}
              onChange={(e) => {
                setForm((p) => ({ ...p, travelStyle: e.target.value }));
                if (e.target.value) setFormErrors((p) => ({ ...p, travelStyle: "" }));
                setDuplicateError("");
              }}
            />
          </div>
        )}

        {/* Inline duplicate / backend error */}
        {duplicateError && (
          <div className="mt-4 flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" className="shrink-0">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <p className="text-red-600 text-sm font-medium">{duplicateError}</p>
          </div>
        )}
      </div>

      <div className="flex justify-center gap-6 mt-10">
        <button onClick={onBack}
          className="border border-[#2563EB] text-[#2563EB] px-4 py-2 rounded-lg text-sm font-medium cursor-pointer">
          Back
        </button>
        <button onClick={handleSubmit} disabled={saving || loading}
          className="bg-[#2563eb] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
          {saving ? "Saving..." : "Save Mapping"}
        </button>
      </div>

      <SuccessPage open={openSuccess} onClose={() => setOpenSuccess(false)}
        title="Congratulations!" message="Your Cruise Mapping has been saved successfully." />
    </div>
  );
}
