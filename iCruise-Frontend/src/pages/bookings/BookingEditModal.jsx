
import { useEffect, useState, useRef } from "react";
import { X } from "lucide-react";
import ThumbsUpImg from "@/assets/LoginThumbs.png";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const inputClass = "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-400";

const STATUS_OPTIONS = [
  { value: "confirmed", label: "Confirmed" },
  { value: "pending", label: "Pending" },
  { value: "cancelled", label: "Cancelled" },
];

const normalizeStatus = (status) => (status || "").toLowerCase();

export default function BookingEditModal({ item, onClose, onSaved }) {
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);

  const firstInputRef = useRef(null);
  const modalRef = useRef(null);

  // Initialize form with booking data
  useEffect(() => {
    if (item) {
      setForm({
        traveler_name: item?.traveler_name || "",
        cruise_name: item?.cruise_name || "",
        cabin_type: item?.cabin_type || "",
        departure_date: item?.departure_date || "",
        return_date: item?.return_date || "",
        booking_status: normalizeStatus(item?.booking_status),
      });
      setError("");
      setShowStatusConfirm(false);
    }
  }, [item]);

  // Focus management when modal opens — focus the Status select, since
  // Traveler Name / Cruise Name / Cabin Type are read-only and Status is
  // the primary editable field.
  useEffect(() => {
    if (item) {
      const timeoutId = setTimeout(() => {
        const statusSelect = document.querySelector('select[name="booking_status"]');
        if (statusSelect) {
          statusSelect.focus();
        } else if (firstInputRef.current) {
          firstInputRef.current.focus();
        }
      }, 100);
      return () => clearTimeout(timeoutId);
    }
  }, [item]);

  // Handle tab key trapping within modal
  useEffect(() => {
    const handleTabKey = (event) => {
      if (!modalRef.current) return;

      const focusableElements = modalRef.current.querySelectorAll(
        'button, [href], input:not([readonly]), select, textarea, [tabindex]:not([tabindex="-1"])'
      );

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener('keydown', handleTabKey);
    return () => {
      document.removeEventListener('keydown', handleTabKey);
    };
  }, [showStatusConfirm]);

  // Handle Escape key - just close without confirmation
  useEffect(() => {
    const handleEscapeKey = (event) => {
      if (event.key === 'Escape') {
        if (showStatusConfirm) {
          cancelStatusChange();
        } else {
          onClose(); // Just close, no confirmation
        }
      }
    };

    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('keydown', handleEscapeKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStatusConfirm, onClose]);

  const originalStatus = normalizeStatus(item?.booking_status);
  const selectedStatus = normalizeStatus(form.booking_status);
  const statusChanged = Boolean(item) && selectedStatus && selectedStatus !== originalStatus;

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  // Just update the status locally. Do NOT show the confirm dialog here —
  // confirmation must be the LAST step, after all other fields have
  // already been validated (on Save), not the first thing that pops up.
  const handleStatusChange = (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, booking_status: value }));
  };

  // "Cancel" inside the confirm dialog: revert the status back to what it
  // was and close the dialog. Nothing has been saved to the server yet.
  const cancelStatusChange = () => {
    setForm((current) => ({ ...current, booking_status: originalStatus }));
    setShowStatusConfirm(false);
  };

  // "Yes" inside the confirm dialog: this is the final confirmation, so
  // now we actually persist everything to the server.
  const confirmStatusChange = async () => {
    setShowStatusConfirm(false);
    await persistBooking();
  };

  // Simple cancel - just close without any confirmation
  const handleCancel = () => {
    onClose(); // Simply close the modal, discard all changes
  };

  const VALID_STATUS_VALUES = STATUS_OPTIONS.map((option) => option.value);

  // Business rule: only these transitions are allowed. Everything else
  // (including any transition out of "cancelled", since it's terminal)
  // is blocked. Checking this here — before the confirm dialog opens —
  // is what keeps "Are you sure?" the true final step; it must NOT be
  // re-checked after "Yes", or the error would surface after the user
  // already confirmed, which is the exact bug being fixed.
  const ALLOWED_STATUS_TRANSITIONS = {
    confirmed: ["cancelled"],
    pending: ["cancelled", "confirmed"],
    cancelled: [], // terminal state — no transitions allowed out of it
  };

  const getStatusTransitionError = (fromStatus, toStatus) => {
    const allowedTargets = ALLOWED_STATUS_TRANSITIONS[fromStatus] || [];
    if (allowedTargets.includes(toStatus)) return "";

    // Keep the specific, known message for this exact case; fall back to
    // a general message for any other blocked transition.
    if (fromStatus === "confirmed" && toStatus === "pending") {
      return "Confirmed bookings cannot be reverted to Pending. Only cancellation is allowed for confirmed bookings.";
    }
    if (fromStatus === "cancelled") {
      return "Cancelled bookings cannot be changed to another status.";
    }
    return `Booking status cannot be changed from "${STATUS_OPTIONS.find((o) => o.value === fromStatus)?.label || fromStatus}" to "${STATUS_OPTIONS.find((o) => o.value === toStatus)?.label || toStatus}".`;
  };

  // Traveler Name, Cruise Name, and Cabin Type are read-only, so they
  // always carry the original valid data — no need to validate them.
  // Status is the only field that must be actively checked, since it's
  // the only editable field that gates the confirm dialog. Status must
  // be a valid, recognized option AND a permitted transition before we
  // even consider showing the "Are you sure?" dialog — that keeps the
  // confirm dialog as the true final step, with any error surfacing
  // before it, never after.
  const runFieldValidation = () => {
    if (!selectedStatus || !VALID_STATUS_VALUES.includes(selectedStatus)) {
      setError("Please select a valid booking status.");
      const statusSelect = document.querySelector('select[name="booking_status"]');
      if (statusSelect) statusSelect.focus();
      return false;
    }

    if (statusChanged) {
      const transitionError = getStatusTransitionError(originalStatus, selectedStatus);
      if (transitionError) {
        setError(transitionError);
        const statusSelect = document.querySelector('select[name="booking_status"]');
        if (statusSelect) statusSelect.focus();
        return false;
      }
    }

    if (form.departure_date && form.return_date && form.return_date < form.departure_date) {
      setError("Return date must be on or after the departure date.");
      const returnDateInput = document.querySelector('input[name="return_date"]');
      if (returnDateInput) returnDateInput.focus();
      return false;
    }

    return true;
  };

  const persistBooking = async () => {
    setError("");
    setSaving(true);
    try {
      // Update booking details
      const fieldPayload = {
        traveler_name: form.traveler_name,
        cruise_name: form.cruise_name,
        cabin_type: form.cabin_type,
        departure_date: form.departure_date,
        return_date: form.return_date,
      };

      const response = await fetch(`${BASE}/bookings/${encodeURIComponent(item.booking_reference)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fieldPayload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Failed to update booking");

      // Update status if changed
      if (statusChanged) {
        const statusResponse = await fetch(
          `${BASE}/bookings/${encodeURIComponent(item.booking_reference)}/status`,
          {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: selectedStatus }),
          }
        );
        const statusData = await statusResponse.json().catch(() => ({}));
        if (!statusResponse.ok) throw new Error(statusData.detail || "Failed to update booking status");
      }

      await onSaved(data);
      onClose();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  // Save button: validate everything FIRST. Only after validation passes
  // do we decide whether a status-change confirmation is needed. This
  // makes "Are you sure?" the true final step — once the user clicks
  // "Yes" there, nothing else can fail on the client side.
  const handleSave = async (event) => {
    event.preventDefault();
    setError("");

    if (!runFieldValidation()) return;

    if (statusChanged) {
      setShowStatusConfirm(true);
      return;
    }

    await persistBooking();
  };

  if (!item) return null;

  return (
<div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4">
<form
        ref={modalRef}
        onSubmit={handleSave}
        className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-modal-title"
>
<div className="mb-5 flex items-center justify-between">
<div>
<h2 id="edit-modal-title" className="text-xl font-semibold text-gray-900">Edit Booking</h2>
<p className="mt-1 text-xs text-gray-500">{item.booking_reference}</p>
</div>
<button
            type="button"
            onClick={handleCancel}
            className="text-2xl leading-none text-gray-400 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 rounded-full p-1"
            aria-label="Close edit booking"
>
            &times;
</button>
</div>

        <div className="grid gap-4 sm:grid-cols-2">
<label className="text-sm font-medium text-gray-700">
            Traveler Name
<input
              ref={firstInputRef}
              name="traveler_name"
              value={form.traveler_name || ""}
              readOnly
              tabIndex={-1}
              className={`${inputClass} mt-1 bg-gray-100 text-gray-500 cursor-not-allowed`}
            />
</label>
<label className="text-sm font-medium text-gray-700">
            Cruise Name
<input
              name="cruise_name"
              value={form.cruise_name || ""}
              readOnly
              tabIndex={-1}
              className={`${inputClass} mt-1 bg-gray-100 text-gray-500 cursor-not-allowed`}
            />
</label>
<label className="text-sm font-medium text-gray-700">
            Cabin Type
<input
              name="cabin_type"
              value={form.cabin_type || ""}
              readOnly
              tabIndex={-1}
              className={`${inputClass} mt-1 bg-gray-100 text-gray-500 cursor-not-allowed`}
            />
</label>
<label className="text-sm font-medium text-gray-700">
            Status
<select
              name="booking_status"
              value={form.booking_status || ""}
              onChange={handleStatusChange}
              className={`${inputClass} mt-1 bg-white`}
>
              {STATUS_OPTIONS.map((option) => (
<option key={option.value} value={option.value}>{option.label}</option>
              ))}
</select>
</label>
<label className="text-sm font-medium text-gray-700">
            Departure Date
<input
              type="date"
              name="departure_date"
              value={form.departure_date || ""}
              onChange={updateField}
              className={`${inputClass} mt-1`}
            />
</label>
<label className="text-sm font-medium text-gray-700">
            Return Date
<input
              type="date"
              name="return_date"
              value={form.return_date || ""}
              onChange={updateField}
              className={`${inputClass} mt-1`}
            />
</label>
</div>

        {error && (
<p className="mt-4 text-sm text-red-600" role="alert">
            {error}
</p>
        )}

        <div className="mt-6 flex justify-end gap-3">
<button
            type="button"
            onClick={handleCancel}
            className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
>
            Cancel
</button>
<button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
>
            {saving ? "Saving..." : "Save"}
</button>
</div>
</form>

      {showStatusConfirm && (
<div className="absolute inset-0 z-[210] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
<div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="status-confirm-title"
            className="relative w-full max-w-[580px] max-h-[90vh] overflow-y-auto rounded-3xl bg-white px-6 sm:px-12 py-8 sm:py-10 shadow-2xl"
>
<button
              type="button"
              onClick={cancelStatusChange}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-red-100 hover:bg-red-200 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2"
              aria-label="Close status confirmation"
>
<X size={16} className="text-red-500" />
</button>

            <h2 id="status-confirm-title" className="text-[28px] font-bold text-gray-900 mb-1">
              Are you sure?
</h2>
<p className="text-[15px] text-gray-500 mb-6">
              Do you want to change the booking status?
</p>

            <div className="text-center">
<div className="relative flex items-center justify-center w-44 h-44 mx-auto">
<img src={ThumbsUpImg} alt="" className="w-20 h-20 object-contain" />
</div>
<p className="text-[17px] font-medium text-gray-800 mt-6">
                Visit Booking Management for further Information
</p>
<div className="mt-8 flex justify-center gap-4">
<button
                  type="button"
                  onClick={cancelStatusChange}
                  disabled={saving}
                  className="rounded-xl border border-[#2563EB] text-[#2563EB] px-10 py-3 text-sm font-semibold hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-60"
>
                  Cancel
</button>
<button
                  type="button"
                  onClick={confirmStatusChange}
                  disabled={saving}
                  aria-label="Confirm status change"
                  className="rounded-xl bg-[#2563EB] text-white px-10 py-3 text-sm font-semibold hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-60"
>
                  {saving ? "Saving..." : "Yes"}
</button>
</div>
</div>
</div>
</div>
      )}
</div>
  );
}
