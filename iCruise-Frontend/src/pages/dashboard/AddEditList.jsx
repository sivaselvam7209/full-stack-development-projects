import { Dialog } from "@headlessui/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { X, Plus, Minus, Search, Check, Loader2, ChevronDown, CalendarDays, Ship, Hourglass, Baby, Lock, Image as ImageIcon } from "lucide-react";
import { portLabel, toStops } from "@/utils/itinerary";
import HighlightText from "@/components/HighlightText";
import AddCommission from "@/pages/bookings/AddCommission";
import { descriptionError, nameError } from "@/utils/textRules";
import { addDays, daysBetween, formatDayShort, todayIso } from "@/utils/sailingDates";
import { CHILD_AGE_MAX, CHILD_AGE_MIN, OFFER_AMOUNT_MAX, childFareText } from "@/utils/childFares";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// Same limits as the backend (app/services/cruise_form_service.py)
const MAX_PORTS = 15;
const MAX_PROGRAMS_PER_PORT = 12;
const PORT_DESCRIPTION_MAX = 300;
const MAX_CABIN_TYPES = 12;
const MAX_AMENITIES = 30;
// Amenity names stay short, as cruise lines write them ("In-room safe",
// "Mini-bar refrigerator", "40-inch flat-screen TV")
const AMENITY_NAME_MAX = 50;
const MAX_VIEW_LOCATIONS = 6;
const VIEW_LOCATION_MAX = 40;
const MAX_IMAGES = 4;
const MAX_SEATS_PER_CABIN = 3000;   // per cabin type
const MAX_NEXT_SAILINGS = 24;       // same as the backend (app/services/cruise_schedule.py)
const MAX_BOOKING_CLOSE_DAYS = 60;  // same as the backend (app/services/cruise_schedule.py)
const MIN_IMAGE_BYTES = 150 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;   // 10 MB per image
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const LOCATION_CHECK_DELAY_MS = 600;
// Port-location results that stop the form from being saved. "unavailable"
// (map lookup down) does not — the backend skips the check in that case too.
const BLOCKING_LOCATION = new Set(["far", "port_not_found", "location_not_found"]);
// …and for the starting point / destination: a city without a port, or one
// not on the map
const BLOCKING_CITY = new Set(["no_port", "not_found"]);

const DEFAULT_OPTIONS = {
  amenities: ["TV", "Wi-Fi", "Air Conditioning", "Sea Balcony View", "Room Service"],
  viewLocations: ["Interior", "Window View", "Ocean View", "River View", "Balcony", "Forward", "Midship", "Aft"],
};

// Admin form: the cruise belongs to a partner, or to iCruise itself
const ADMIN_OWNER = "admin";

const FIELD_NAMES = ["cruiseName", "starting_point", "Destination", "Duration", "base_price", "Description"];

// Stable keys for list rows, so removing a port / programme / cabin in the
// middle keeps every other row's input and validation state where it was.
let lastKey = 0;
const newKey = () => `r${++lastKey}`;

const makeProgram = (text = "") => ({ key: newKey(), text });
const emptyStop = () => ({ key: newKey(), port: "", description: "", programs: [makeProgram()] });
const emptyCabin = () => ({
  key: newKey(), id: null, cabin_type: "", deck: "", seat_capacity: "", price: "", amenities: [], description: "",
  view_locations: [],
});

const cabinIsBlank = (c) =>
  !c.id && !String(c.cabin_type).trim() && !String(c.deck).trim() &&
  !String(c.seat_capacity).trim() && !String(c.price).trim() && c.amenities.length === 0 &&
  !String(c.description).trim() && c.view_locations.length === 0;

// A cabin type's description (optional): letters, spaces and . , ' " - ( ) ! ? : ; & /
// — up to 300 characters; the box lets typing go past so the error shows live
const CABIN_DESCRIPTION_MAX = 300;
const CABIN_DESCRIPTION_CHARS = /^[\p{L}\p{M}\s.,'"()!?:;&/\-\u2018\u2019\u201C\u201D\u2013\u2014]*$/u;
function cabinDescriptionError(text) {
  const v = String(text || "").replace(/\s+/g, " ").trim();
  if (!v) return "";
  if (!CABIN_DESCRIPTION_CHARS.test(v)) return "Use letters, spaces and . , ' \" - ( ) ! ? : ; & / only — no numbers or other symbols.";
  if (v.length > CABIN_DESCRIPTION_MAX) return `Cabin description must be ${CABIN_DESCRIPTION_MAX} characters or fewer (${String(text).length} entered).`;
  if (!/\p{L}/u.test(v)) return "Cabin description must contain letters.";
  if (/(.)\1{3,}/u.test(v)) return "Don't repeat the same character 4 or more times in a row.";
  if (/[.,'"()!?:;&/-]{4,}/.test(v)) return "Too many symbols in a row.";
  return "";
}

const filledPrograms = (stop) => stop.programs.map((p) => p.text.trim()).filter(Boolean);
const stopIsBlank = (stop) => !stop.port.trim() && !stop.description.trim() && filledPrograms(stop).length === 0;

// ── Validation (the backend re-checks everything on save) ─────────────────────
// Names (cruise, places, ports, programmes, cabin / deck types): letters only
// (- ' . allowed inside place names), 3–50 letters — typing past 50 shows the
// error — and no "kkk" repeats or "abcd" runs. Descriptions: ordinary text.
const NAME_MAX = 50;
const NAME_INPUT_MAX = 80;   // room to type past NAME_MAX so the message can say so
const hasRep = (v) => /(.)\1{2,}/u.test(v.toLowerCase());
const hasLetter = (v) => /\p{L}/u.test(v);
const AMENITY_CHARS = /^[\p{L}\p{N}_\s\-&'()/+.,]+$/u;

function validateName(label, value, { min = 3, required = true } = {}) {
  return nameError(value, label, { min, max: NAME_MAX, place: true, required });
}

function validateField(name, value) {
  const v = String(value ?? "").trim();
  switch (name) {
    case "cruiseName":
      return validateName("Cruise Name", v);
    case "starting_point":
      return validateName("Starting Point", v);
    case "Destination":
      return validateName("Destination", v);
    case "Duration": {
      if (!v) return "Duration is required.";
      if (!/^\d+$/.test(v)) return "Duration must be a whole number of days (e.g. 7).";
      const days = parseInt(v, 10);
      if (days < 1) return "Duration must be at least 1 day.";
      if (days > 365) return "Duration cannot exceed 365 days.";
      return "";
    }
    case "base_price": {
      if (!v) return "Base Price is required.";
      const price = Number(v);
      if (Number.isNaN(price) || price < 0) return "Base Price must be a positive number.";
      if (!Number.isInteger(price)) return "Base Price must be a whole number (no decimals).";
      if (price > 999999) return "Base Price cannot exceed $999,999.";
      return "";
    }
    case "Description":
      if (!v) return "Description is required.";
      if (!hasLetter(v)) return "Description must contain at least one letter.";
      return descriptionError(v, "Description", { min: 15, max: 500 });
    default:
      return "";
  }
}

function portNameError(stops, index) {
  const name = stops[index].port.trim();
  if (!name) return "Enter the port name.";
  const ruleError = validateName("Port name", name);
  if (ruleError) return ruleError;
  if (index > 0 && name.toLowerCase() === stops[index - 1].port.trim().toLowerCase()) {
    return `This is the same as Port ${index}. Enter the next port of call.`;
  }
  return "";
}

function portDescriptionError(text) {
  const v = text.trim();
  if (!v) return "";
  if (v.length < 10) return "Write at least 10 characters, or leave the description empty.";
  if (!hasLetter(v)) return "The description must contain letters.";
  const ruleError = descriptionError(v, "Port description", { max: PORT_DESCRIPTION_MAX });
  if (ruleError) return ruleError;
  return "";
}

function programError(programs, index) {
  const v = programs[index].text.trim();
  if (!v) return "";   // empty rows are simply left out
  const ruleError = validateName("Programme", v, { required: false });
  if (ruleError) return ruleError;
  if (programs.slice(0, index).some((p) => p.text.trim().toLowerCase() === v.toLowerCase())) {
    return "This programme is already listed for this port.";
  }
  return "";
}

function labelError(label, value) {
  return validateName(label, value);
}

function cabinErrors(cabin, others) {
  const errs = {};
  const name = String(cabin.cabin_type).trim();
  const typeError = labelError("Cabin Type", name);
  if (typeError) errs.cabin_type = typeError;
  else if (others.some((o) => String(o.cabin_type).trim().toLowerCase() === name.toLowerCase())) {
    errs.cabin_type = "This cabin type is already listed.";
  }
  const deckError = deckTypeError(cabin.deck);
  if (deckError) errs.deck = deckError;
  const seats = String(cabin.seat_capacity).trim();
  if (!seats) errs.seat_capacity = "Seat Capacity is required.";
  else if (!/^\d+$/.test(seats) || Number(seats) < 1) errs.seat_capacity = "Seat Capacity must be a whole number (1 or more).";
  else if (Number(seats) > MAX_SEATS_PER_CABIN) {
    errs.seat_capacity = `Seat Capacity cannot exceed ${MAX_SEATS_PER_CABIN.toLocaleString()}.`;
  }
  const priceText = String(cabin.price).trim();
  const price = Number(priceText);
  if (!priceText) errs.price = "Price is required.";
  else if (Number.isNaN(price) || price <= 0) errs.price = "Price must be greater than 0.";
  else if (price > 999999) errs.price = "Price cannot exceed $999,999.";
  const tooLong = cabin.amenities.find((a) => a.length > AMENITY_NAME_MAX);
  if (cabin.amenities.length === 0) errs.amenities = "Choose at least one amenity for this cabin type.";
  else if (tooLong) {
    errs.amenities = `"${tooLong.slice(0, 50)}…" is longer than ${AMENITY_NAME_MAX} characters — untick it and choose a shorter amenity.`;
  } else if (cabin.amenities.length > MAX_AMENITIES) errs.amenities = `Choose at most ${MAX_AMENITIES} amenities.`;
  if (cabin.view_locations.length === 0) errs.view_locations = "Choose at least one view / location for this cabin type.";
  else if (cabin.view_locations.length > MAX_VIEW_LOCATIONS) {
    errs.view_locations = `Choose at most ${MAX_VIEW_LOCATIONS} views / locations.`;
  }
  const descriptionProblem = cabinDescriptionError(cabin.description);
  if (descriptionProblem) errs.description = descriptionProblem;
  return errs;
}

// Deck names may carry numbers ("Deck 2", "DES1"); they still need a letter
const DECK_CHARS = /^[\p{L}\p{N}][\p{L}\p{N}\s.'-]*$/u;
function deckTypeError(value) {
  const v = String(value || "").replace(/\s+/g, " ").trim();
  if (!v) return "Deck Type is required.";
  if (v.length < 2) return "Deck Type must be at least 2 characters.";
  if (v.length > NAME_MAX) return `Deck Type must be ${NAME_MAX} characters or fewer (${v.length} entered).`;
  if (!DECK_CHARS.test(v)) return "Deck Type can contain letters and numbers (spaces, - ' . allowed between words).";
  if (!hasLetter(v)) return "Deck Type must contain a letter, e.g. Deck 2.";
  if (hasRep(v)) return "Deck Type can't repeat the same character 3 times in a row.";
  return "";
}

// A cabin type's view / location ("Ocean View", "Forward"…): letters and - ' & / ( ) .
const VIEW_LOCATION_CHARS = /^\p{L}[\p{L}\p{M}\s'&/().-]*$/u;
function viewLocationNameError(name) {
  const v = name.replace(/\s+/g, " ").trim();
  if (v.length < 2) return "A view / location must be at least 2 characters.";
  if (v.length > VIEW_LOCATION_MAX) return `A view / location cannot exceed ${VIEW_LOCATION_MAX} characters.`;
  if (!VIEW_LOCATION_CHARS.test(v)) return "A view / location can only contain letters, spaces and - ' & / ( ) .";
  if (hasRep(v)) return "Don't repeat the same character 3 times in a row.";
  return "";
}

function amenityNameError(name) {
  const v = name.replace(/\s+/g, " ").trim();
  if (v.length < 2) return "An amenity name must be at least 2 characters.";
  if (v.length > AMENITY_NAME_MAX) return `An amenity name can be at most ${AMENITY_NAME_MAX} characters (${v.length} entered).`;
  if (!hasLetter(v)) return "An amenity name must contain letters.";
  if (!AMENITY_CHARS.test(v)) return "An amenity name can only contain letters, numbers, spaces and - & ' ( ) / + . ,";
  if (hasRep(v)) return "Don't repeat the same character 3 times in a row.";
  return "";
}

// ── Sailing dates ────────────────────────────────────────────────────────────
// Start sailing is today or later — always, even with ALLOW_PAST_DATES (testing)
// on; return sailing is the last day — start + duration − 1, filled in from the
// duration, and the duration follows a return date picked by hand.
const MAX_YEARS_AHEAD = 3;   // same as the backend (app/services/cruise_schedule.py)
const durationDays = (value) => (/^\d+$/.test(String(value).trim()) ? parseInt(value, 10) : 0);

// A start date in the past: an edit may keep a saved sailing that is under way
// (travelers on board); one that has finished needs a new date. These errors
// show as soon as the form opens (pastDateErrorPaths).
function pastStartError(start, end, kept, today, first) {
  if (!start || start >= today || (kept && end && end >= today)) return "";
  if (kept) {
    return first
      ? `This sailing ended on ${formatDayShort(end)} — choose a new start date, today (${formatDayShort(today)}) or later.`
      : `This sailing ended on ${formatDayShort(end)} — choose ${formatDayShort(today)} or later, or remove it.`;
  }
  return first
    ? `Start sailing date can't be in the past — choose today (${formatDayShort(today)}) or a later date.`
    : `Can't be in the past — choose ${formatDayShort(today)} or later.`;
}

function pastDateErrorPaths(form, keptStart, keptPairs) {
  const today = todayIso();
  const paths = new Set();
  if (pastStartError(form.sailing_start_date, form.sailing_end_date, form.sailing_start_date === keptStart, today, true)) {
    paths.add("sailing_start_date");
  }
  form.next_sailings.forEach((row) => {
    if (pastStartError(row.start, row.end, keptPairs.has(sailingKey(row.start, row.end)), today, false)) {
      paths.add(`next:${row.key}:start`);
    }
  });
  return paths;
}

function sailingErrors(form, keptStart) {
  const errors = {};
  const start = form.sailing_start_date;
  const end = form.sailing_end_date;
  const today = todayIso();
  const pastError = pastStartError(start, end, start === keptStart, today, true);
  if (!start) errors.sailing_start_date = "Start sailing date is required.";
  else if (pastError) errors.sailing_start_date = pastError;
  else if (start > addDays(today, 366 * MAX_YEARS_AHEAD)) {
    errors.sailing_start_date = `Start sailing date can be at most ${MAX_YEARS_AHEAD} years ahead.`;
  }
  if (!end) errors.sailing_end_date = "Return sailing date is required.";
  else if (start && end < start) errors.sailing_end_date = "Return sailing must be on or after the start sailing date.";
  else if (start && !errors.sailing_start_date) {
    const days = durationDays(form.Duration);
    if (days >= 1 && days <= 365 && end !== addDays(start, days - 1)) {
      errors.sailing_end_date = `A ${days}-day cruise returns on ${formatDayShort(addDays(start, days - 1))} — update the duration or the dates.`;
    }
  }
  return errors;
}

// Next sailings, in order after the first: each like the first (not in the
// past unless saved that way and under way, the duration long), and each starting after the
// sailing before it returns. Keyed "next:<row key>:start|end".
const sailingKey = (start, end) => `${start}|${end}`;

function nextSailingErrors(form, keptPairs) {
  const errors = {};
  const today = todayIso();
  const days = durationDays(form.Duration);
  let previousEnd = form.sailing_end_date;
  form.next_sailings.forEach((row, i) => {
    const label = `Next sailing ${i + 1}`;
    const pastError = pastStartError(row.start, row.end, keptPairs.has(sailingKey(row.start, row.end)), today, false);
    if (!row.start) errors[`next:${row.key}:start`] = `Choose the ${label.toLowerCase()} start date.`;
    else if (pastError) errors[`next:${row.key}:start`] = pastError;
    else if (row.start > addDays(today, 366 * MAX_YEARS_AHEAD)) {
      errors[`next:${row.key}:start`] = `At most ${MAX_YEARS_AHEAD} years ahead.`;
    } else if (previousEnd && row.start <= previousEnd) {
      errors[`next:${row.key}:start`] = `Must start after the sailing before it returns (${formatDayShort(previousEnd)}).`;
    }
    if (!row.end) errors[`next:${row.key}:end`] = "Choose the return date.";
    else if (row.start && row.end < row.start) errors[`next:${row.key}:end`] = "Must be on or after the start date.";
    else if (row.start && days >= 1 && days <= 365 && row.end !== addDays(row.start, days - 1)) {
      errors[`next:${row.key}:end`] = `A ${days}-day cruise returns on ${formatDayShort(addDays(row.start, days - 1))}.`;
    }
    if (row.end) previousEnd = row.end;
  });
  return errors;
}

// Where a saved sailing stands today (edit form)
function sailingChip(start, end) {
  const today = todayIso();
  if (!start || !end) return null;
  if (end < today) return { text: "Completed", cls: "bg-gray-100 text-gray-600" };
  if (start <= today) return { text: "Sailing now", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" };
  return null;
}

// ── Booking close ────────────────────────────────────────────────────────────
// Each sailing has its own booking close: travelers can book it until N days
// before it departs (its last booking day: start − N). The first sailing's N
// is form.booking_close_days, a next sailing's its row's close_days; a date
// picked instead ("Booking closes on") becomes N, counted from that sailing.
// A sailing that has left (sailing now, completed) takes none. Suggested by
// cruise length, as real lines do: short repeating cruises (up to 4 nights)
// 2 days, 5–9 nights 3 days, 10+ nights 7.
function suggestedCloseDays(durationValue) {
  const days = durationDays(durationValue);
  if (days < 1 || days > 365) return null;
  const nights = Math.max(days - 1, 0);
  if (nights <= 4) return { days: 2, why: "short cruise, up to 4 nights" };
  if (nights <= 9) return { days: 3, why: "5–9 night cruise" };
  return { days: 7, why: "10+ night cruise" };
}

const closeDaysValue = (value) => (/^\d+$/.test(String(value ?? "").trim()) ? parseInt(value, 10) : 0);
const closeDaysOk = (days) => days >= 1 && days <= MAX_BOOKING_CLOSE_DAYS;

// Every sailing's booking close, first sailing included, with whether the
// sailing was saved as it is (a saved one may have closed)
function closeEntries(form, keptAll) {
  const first = {
    n: 1, start: form.sailing_start_date, end: form.sailing_end_date,
    days: form.booking_close_days ?? "", date: form.booking_close_date ?? "",
    daysPath: "booking_close_days", datePath: "booking_close_date",
  };
  const next = form.next_sailings.map((row, i) => ({
    n: i + 2, key: row.key, start: row.start, end: row.end,
    days: row.close_days ?? "", date: row.close_date ?? "",
    daysPath: `next:${row.key}:close_days`, datePath: `next:${row.key}:close_date`,
  }));
  return [first, ...next].map((e) => ({ ...e, kept: Boolean(e.start && e.end && keptAll.has(sailingKey(e.start, e.end))) }));
}

// Only a sailing that hasn't left yet takes a booking close
const takesClose = (e) => Boolean(e.start) && e.start > todayIso();
const hasLeft = (e) => Boolean(e.start) && e.start <= todayIso();

// A booking close date that fits its sailing: the days it means
function closeDateDays(date, start) {
  const days = date && start ? daysBetween(date, start) : null;
  return days != null && closeDaysOk(days) ? days : null;
}

// One sailing's booking-close problems: { days, date, conflict } — conflict:
// a sailing this form adds or changes would already be closed today (shown
// at once, whichever field caused it)
function closeEntryErrors(e) {
  const out = {};
  if (e.date) {
    if (!e.start) {
      out.date = e.n === 1
        ? "Select the Start Sailing date first — the booking close date is counted back from it."
        : "Select this sailing's date first — the booking close date is counted back from it.";
    } else if (e.date >= e.start) {
      out.date = `Booking must close before the sailing departs — pick a date before ${formatDayShort(e.start)}.`;
    } else if (daysBetween(e.date, e.start) > MAX_BOOKING_CLOSE_DAYS) {
      out.date = `Booking can close at most ${MAX_BOOKING_CLOSE_DAYS} days before departure — pick ${formatDayShort(addDays(e.start, -MAX_BOOKING_CLOSE_DAYS))} or later.`;
    }
  }
  if (!takesClose(e)) return out;
  const raw = String(e.days).trim();
  if (!raw) {
    if (!e.date) out.days = "Enter how many days before departure booking closes, or pick the date.";
    return out;
  }
  if (!/^\d+$/.test(raw)) {
    out.days = "Enter a whole number of days.";
    return out;
  }
  const days = parseInt(raw, 10);
  if (!closeDaysOk(days)) {
    out.days = `Booking can close 1 to ${MAX_BOOKING_CLOSE_DAYS} days before departure.`;
    return out;
  }
  const lead = daysBetween(todayIso(), e.start);
  if (!e.kept && lead < days) {
    out.days = `With booking closing ${days} days before departure, this sailing would already be closed (on ${formatDayShort(addDays(e.start, -days))}). Close booking at most ${lead} day${lead === 1 ? "" : "s"} before, or choose a later date.`;
    out.conflict = true;
  }
  return out;
}

// Where one sailing's booking stands today
function bookingCloseChip(e) {
  const sailed = sailingChip(e.start, e.end);
  if (sailed) return sailed;
  const days = closeDaysValue(e.days);
  if (!e.start || !closeDaysOk(days)) return null;
  return addDays(e.start, -days) >= todayIso()
    ? { text: "Open", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" }
    : { text: "Booking closed", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" };
}

/** Every problem in the form, keyed by field path. Recomputed on each change. */
// Child fares (optional): children up to the free age travel free; older
// children up to the offer age get the offer — a percentage (1–99) or an
// amount ($) off their fare. Ages 1–17, the offer age above the free one.
const CHILD_FARE_FIELDS = ["child_free_max_age", "child_offer_max_age", "child_offer_value"];
function childFareErrors(form) {
  const errs = {};
  const age = (name, label) => {
    const v = String(form[name] ?? "").trim();
    if (!v) return null;
    if (!/^\d+$/.test(v)) { errs[name] = `${label} must be a whole number.`; return null; }
    const n = Number(v);
    if (n < CHILD_AGE_MIN || n > CHILD_AGE_MAX) {
      errs[name] = `${label} must be between ${CHILD_AGE_MIN} and ${CHILD_AGE_MAX}.`;
      return null;
    }
    return n;
  };
  const free = age("child_free_max_age", "Free up to age");
  const offerAge = age("child_offer_max_age", "Offer up to age");
  const ageTyped = Boolean(String(form.child_offer_max_age ?? "").trim());
  const value = String(form.child_offer_value ?? "").trim();
  if (value && form.child_offer_type === "amount") {
    if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) <= 0 || Number(value) > OFFER_AMOUNT_MAX) {
      errs.child_offer_value = `Enter an amount above $0 and up to $${OFFER_AMOUNT_MAX.toLocaleString()} (at most 2 decimals).`;
    }
  } else if (value && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 99)) {
    errs.child_offer_value = "Enter a whole percentage from 1 to 99 (for 100%, use Free up to age).";
  }
  if (ageTyped && !value) errs.child_offer_value = "Enter the offer for this age group.";
  if (value && !ageTyped) errs.child_offer_max_age = "Enter the age the offer goes up to.";
  if (free != null && offerAge != null && offerAge <= free) {
    errs.child_offer_max_age = `Offer up to age must be more than the free age (${free}).`;
  }
  return errs;
}

function validateForm({ form, stops, cabins, isEdit, choosePartner, keptStart, keptPairs, keptAll }) {
  const errors = {};
  FIELD_NAMES.forEach((name) => {
    const message = validateField(name, form[name]);
    if (message) errors[name] = message;
  });
  Object.assign(errors, sailingErrors(form, keptStart), nextSailingErrors(form, keptPairs), childFareErrors(form));
  closeEntries(form, keptAll).forEach((e) => {
    const closeErrors = closeEntryErrors(e);
    if (closeErrors.days) errors[e.daysPath] = closeErrors.days;
    if (closeErrors.date) errors[e.datePath] = closeErrors.date;
  });
  if (choosePartner && !form.partner) errors.partner = "Select the partner this cruise belongs to.";

  if (stops.length > MAX_PORTS) errors["section:itinerary"] = `A cruise can have at most ${MAX_PORTS} ports.`;
  stops.forEach((stop, index) => {
    const portError = portNameError(stops, index);
    if (portError) errors[`stop:${stop.key}:port`] = portError;
    const descriptionError = portDescriptionError(stop.description);
    if (descriptionError) errors[`stop:${stop.key}:description`] = descriptionError;
    // Every port needs at least one programme
    if (filledPrograms(stop).length === 0) {
      errors[`stop:${stop.key}:programs`] = "Add at least one programme for this port.";
    } else if (filledPrograms(stop).length > MAX_PROGRAMS_PER_PORT) {
      errors[`stop:${stop.key}:programs`] = `Add at most ${MAX_PROGRAMS_PER_PORT} programmes for one port.`;
    }
    stop.programs.forEach((program, j) => {
      const message = programError(stop.programs, j);
      if (message) errors[`prog:${program.key}`] = message;
    });
  });

  const listed = cabins.filter((c) => !cabinIsBlank(c));
  listed.forEach((cabin) => {
    const errs = cabinErrors(cabin, listed.filter((other) => other !== cabin));
    Object.entries(errs).forEach(([field, message]) => { errors[`cabin:${cabin.key}:${field}`] = message; });
  });
  // A new cruise needs a cabin type so travelers can pick their cabins; an
  // older cruise can still be edited without adding one.
  if (!isEdit && listed.length === 0) errors["section:cabins"] = "Add at least one cabin type for this cruise.";
  return errors;
}

// ── Live "is this port in that place?" check ────────────────────────────────
const locationCache = new Map();

/**
 * query: { port, location, role: "departure" | "destination", label } or null.
 * Returns null (nothing to check), { status: "checking" }, or the backend's
 * { status, distance_km, message }. Waits until typing pauses before asking.
 */
function usePortLocationCheck(query) {
  const key = query ? JSON.stringify([query.role, query.port, query.location, query.label]) : "";
  const [result, setResult] = useState({ key: "", data: null });

  useEffect(() => {
    if (!key || locationCache.has(key)) return undefined;
    const [role, port, location, label] = JSON.parse(key);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ port, location, role, label });
      fetch(`${BASE}/cruises/form-options/check-port?${params}`, { credentials: "include", signal: controller.signal })
        .then((res) => (res.ok ? res.json() : { status: "unavailable" }))
        .then((data) => {
          if (data.status !== "unavailable") locationCache.set(key, data);
          setResult({ key, data });
        })
        .catch((err) => {
          if (err.name !== "AbortError") setResult({ key, data: { status: "unavailable" } });
        });
    }, LOCATION_CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  if (!key) return null;
  if (locationCache.has(key)) return locationCache.get(key);
  return result.key === key ? result.data : { status: "checking" };
}

const cityPortCache = new Map();

/**
 * city: a starting point / destination to check ("" = nothing to check).
 * Returns null, { status: "checking" }, or the backend's
 * { status: ok | no_port | not_found | unavailable, message }.
 */
function useCityPortCheck(city, role) {
  // Cached by the name in any case; asked (and named in the message) as typed
  const key = city ? JSON.stringify([role, city.toLowerCase()]) : "";
  const typedRef = useRef(city);
  useEffect(() => { typedRef.current = city; });
  const [result, setResult] = useState({ key: "", data: null });

  useEffect(() => {
    if (!key || cityPortCache.has(key)) return undefined;
    const [checkRole] = JSON.parse(key);
    const name = typedRef.current;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ city: name, role: checkRole });
      fetch(`${BASE}/cruises/form-options/check-city?${params}`, { credentials: "include", signal: controller.signal })
        .then((res) => (res.ok ? res.json() : { status: "unavailable" }))
        .then((data) => {
          if (data.status !== "unavailable") cityPortCache.set(key, data);
          setResult({ key, data });
        })
        .catch((err) => {
          if (err.name !== "AbortError") setResult({ key, data: { status: "unavailable" } });
        });
    }, LOCATION_CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  if (!key) return null;
  if (cityPortCache.has(key)) return cityPortCache.get(key);
  return result.key === key ? result.data : { status: "checking" };
}

// While checking (or when the map lookup is down) — nothing once it passed;
// a city without a port shows as the field's error instead
function CityPortNote({ check, city }) {
  if (!check) return null;
  if (check.status === "checking") {
    return (
      <p className="text-gray-400 text-xs mt-1 flex items-center gap-1.5" role="status">
        <Loader2 size={12} className="animate-spin shrink-0" /> Checking for a port in {city}…
      </p>
    );
  }
  if (check.status === "unavailable") {
    return <p className="text-amber-600 text-xs mt-1">The map lookup is unavailable right now, so we couldn&apos;t confirm {city} has a port.</p>;
  }
  return null;
}

function LocationNote({ check, port, location }) {
  if (!check) return null;
  if (check.status === "checking") {
    return (
      <p className="text-gray-400 text-xs mt-1 flex items-center gap-1.5" role="status">
        <Loader2 size={12} className="animate-spin shrink-0" /> Checking that {port} is in {location}…
      </p>
    );
  }
  // Passed: nothing more to say (only problems show)
  if (BLOCKING_LOCATION.has(check.status)) {
    return <p className="text-red-500 text-xs mt-1" data-error="true" role="alert">{check.message}</p>;
  }
  if (check.status === "unavailable") {
    return (
      <p className="text-amber-600 text-xs mt-1">
        The map lookup is unavailable right now, so we couldn&apos;t confirm that {port} is in {location}.
      </p>
    );
  }
  return null;
}

// ── Small building blocks ────────────────────────────────────────────────────
const inputCls = (error) =>
  `w-full bg-[#F3F4F6] rounded-lg px-3.5 py-2.5 text-sm text-[#141414] placeholder-gray-400 outline-none border transition-colors focus:bg-white ${
    error ? "border-red-400" : "border-transparent focus:border-blue-500"
  }`;

// A mandatory field's "*" (optional ones say "(optional)")
const RequiredMark = () => <span className="text-red-500 ms-0.5" aria-hidden="true">*</span>;

function Field({ label, error, hint, required = false, children }) {
  return (
    <div className="min-w-0">
      <label className="block text-xs font-semibold text-gray-700 mb-1">{label}{required && <RequiredMark />}</label>
      {children}
      {error ? (
        <p className="text-red-500 text-xs mt-1" data-error="true">{error}</p>
      ) : hint ? (
        <p className="text-gray-400 text-xs mt-1">{hint}</p>
      ) : null}
    </div>
  );
}

function RemoveLink({ label, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="flex items-center gap-1 text-xs font-medium text-gray-600 hover:text-red-500 cursor-pointer shrink-0">
      <X size={13} /> {label}
    </button>
  );
}

/**
 * Amenity checklist with search. A name that isn't in the list yet can be
 * added: it is stored in the amenities catalog right away, so it shows up as a
 * checkbox on every cruise form (admin and partner) from then on.
 */
/** Search / tick / add checklist — the cabin's Amenities, and its View / Location. */
function AmenitiesPicker({
  options, selected, onChange, onAdd, error, required = false,
  title = "Amenities", noun = "amenity", listName = "amenities list", max = MAX_AMENITIES,
  checkName = amenityNameError, inputMax = AMENITY_NAME_MAX, placeholder = "Search or add an amenity",
  emptyText = "No amenities match your search.", addedNote = (name) => `"${name}" was added to the amenities list.`,
}) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [added, setAdded] = useState("");

  const typed = query.replace(/\s+/g, " ").trim();
  const needle = typed.toLowerCase();
  const all = useMemo(() => {
    const seen = new Set(options.map((o) => o.toLowerCase()));
    return [...options, ...selected.filter((s) => !seen.has(s.toLowerCase()))];
  }, [options, selected]);
  const visible = needle ? all.filter((o) => o.toLowerCase().includes(needle)) : all;
  const exists = all.some((o) => o.toLowerCase() === needle);
  const nameError = typed && !exists ? checkName(typed) : "";
  const canAdd = Boolean(typed) && !exists && !nameError;
  const isChecked = (item) => selected.some((s) => s.toLowerCase() === item.toLowerCase());
  const atLimit = selected.length >= max;

  const toggle = (item) => {
    if (isChecked(item)) onChange(selected.filter((s) => s.toLowerCase() !== item.toLowerCase()));
    else if (!atLimit) onChange([...selected, item]);
  };

  const add = async () => {
    if (!canAdd || adding) return;
    setAdding(true);
    setAddError("");
    setAdded("");
    try {
      const name = await onAdd(typed);
      if (!isChecked(name) && !atLimit) onChange([...selected, name]);
      setQuery("");
      setAdded(name);
    } catch (err) {
      setAddError(err.message || `Couldn't add this ${noun}. Please try again.`);
    } finally {
      setAdding(false);
    }
  };

  // While the text still matches something it may just be a search — only
  // complain about the name once nothing in the list matches it.
  const shownNameError = visible.length === 0 ? nameError : "";

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h3 className="min-w-0 text-base font-bold text-[#141414] [overflow-wrap:anywhere]">{title}{required && <RequiredMark />}</h3>
        <span className={`shrink-0 whitespace-nowrap text-xs ${atLimit ? "text-orange-500" : "text-gray-400"}`}>
          {selected.length} selected{atLimit ? ` — up to ${max}` : ""}
        </span>
      </div>
      <div className={`flex items-center gap-2 bg-[#F3F4F6] rounded-lg px-3 py-2 w-full sm:w-1/2 border ${
        shownNameError || addError ? "border-red-400" : "border-transparent focus-within:border-blue-500"
      }`}>
        <Search size={15} className="text-gray-400 shrink-0" />
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setAddError(""); setAdded(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder={placeholder}
          maxLength={inputMax + 20}
          aria-label={placeholder}
          className="bg-transparent outline-none text-sm w-full min-w-0"
        />
      </div>
      {(shownNameError || addError) && (
        <p className="text-red-500 text-xs mt-1" data-error="true">{addError || shownNameError}</p>
      )}
      {added && <p className="text-emerald-600 text-xs mt-1">{addedNote(added)}</p>}
      {error && <p className="text-red-500 text-xs mt-1" data-error="true">{error}</p>}
      <div className="mt-3 flex flex-col gap-2.5 max-h-48 overflow-y-auto pr-1">
        {visible.map((item) => (
          <label key={item} className={`flex items-center gap-2.5 text-xs font-medium text-gray-700 w-fit ${
            atLimit && !isChecked(item) ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
          }`}>
            <input type="checkbox" checked={isChecked(item)} onChange={() => toggle(item)}
              disabled={atLimit && !isChecked(item)}
              className="w-3.5 h-3.5 accent-blue-600 cursor-pointer" />
            <HighlightText text={item} query={query} />
          </label>
        ))}
        {visible.length === 0 && !canAdd && !shownNameError && (
          <p className="text-xs text-gray-400">{emptyText}</p>
        )}
        {canAdd && (
          <button type="button" onClick={add} disabled={adding}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline disabled:opacity-60 w-fit cursor-pointer">
            {adding ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
            {adding ? "Adding…" : `Add "${typed}" to the ${listName}`}
          </button>
        )}
      </div>
    </div>
  );
}

// ── Initial state from the cruise being edited ───────────────────────────────
function toFormStops(itinerary) {
  const stops = toStops(itinerary).map((stop) => ({
    key: newKey(),
    port: stop.port,
    description: stop.description,
    programs: stop.programs.length ? stop.programs.map((p) => makeProgram(p)) : [makeProgram()],
  }));
  return stops.length ? stops : [emptyStop()];
}

function initialState(editData) {
  if (!editData) {
    return {
      form: {
        cruiseName: "", starting_point: "", Destination: "", Duration: "", base_price: "", Status: "active", Description: "",
        partner: "", sailing_start_date: "", sailing_end_date: "", next_sailings: [], booking_close_days: "", booking_close_date: "",
        child_free_max_age: "", child_offer_max_age: "", child_offer_type: "percent", child_offer_value: "",
      },
      stops: [emptyStop()],
      cabins: [emptyCabin()],
    };
  }
  const cabins = (Array.isArray(editData.cabins) ? editData.cabins : []).map((c) => ({
    ...emptyCabin(),
    id: c.id ?? null,
    cabin_type: c.cabin_type || "",
    deck: c.deck || "",
    seat_capacity: c.seat_capacity != null ? String(c.seat_capacity) : "",
    price: c.price != null ? String(Math.round(Number(c.price) * 100) / 100) : "",
    amenities: Array.isArray(c.amenities) ? c.amenities : [],
    description: c.description || "",
    view_locations: Array.isArray(c.view_locations) ? c.view_locations : [],
  }));
  return {
    form: {
      cruiseName: editData.cruiseName || "",
      starting_point: editData.starting_point || "",
      Destination: editData.Destination || "",
      Duration: editData.Duration != null ? String(editData.Duration) : "",
      base_price: editData.base_price != null ? String(Math.round(Number(editData.base_price))) : "",
      Status: String(editData.Status || "active").toLowerCase() === "inactive" ? "inactive" : "active",
      Description: editData.Description || "",
      partner: editData.partner_id != null ? String(editData.partner_id) : ADMIN_OWNER,
      sailing_start_date: String(editData.sailing_start_date || "").slice(0, 10),
      sailing_end_date: String(editData.sailing_end_date || "").slice(0, 10),
      next_sailings: (Array.isArray(editData.next_sailings) ? editData.next_sailings : []).map((n) => ({
        key: newKey(), start: String(n.start || "").slice(0, 10), end: String(n.end || "").slice(0, 10),
        // its own booking close, else the first sailing's
        close_days: String(n.close_days ?? editData.booking_close_days ?? 1), close_date: "",
      })),
      // A cruise saved before booking close existed closes the day before
      booking_close_days: editData.booking_close_days != null ? String(editData.booking_close_days) : "1",
      booking_close_date: "",
      child_free_max_age: editData.child_free_max_age != null ? String(editData.child_free_max_age) : "",
      child_offer_max_age: editData.child_offer_max_age != null ? String(editData.child_offer_max_age) : "",
      child_offer_type: editData.child_offer_type === "amount" ? "amount" : "percent",
      child_offer_value: editData.child_offer_value != null ? String(Number(editData.child_offer_value)) : "",
    },
    stops: toFormStops(editData.itinerary),
    cabins: cabins.length ? cabins : [emptyCabin()],
  };
}

function resolveImageUrl(img) {
  if (!img) return "";
  if (img.startsWith("http") || img.startsWith("blob:")) return img;
  try {
    return `${new URL(BASE).origin}${img.startsWith("/") ? img : `/${img}`}`;
  } catch {
    return img;
  }
}

// ── The form (remounted on every open so its state always starts fresh) ──────
function CruiseForm({ editData, mode, onClose, onDone }) {
  const isPartner = mode === "partner";
  const isEdit = Boolean(editData?.id);
  // Partner: this cruise already has an edit request waiting for the admin
  // (the form starts from what it asks for; sending again updates it)
  const pendingEdit = isPartner && isEdit ? editData?.pending_edit || null : null;
  const pendingEditSent = pendingEdit?.created_at
    ? new Date(pendingEdit.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : "";
  const [initial] = useState(() => initialState(editData));

  const [form, setForm] = useState(initial.form);
  // Child fares box: + opens it, − closes it (open when the cruise has them)
  const [childFaresOpen, setChildFaresOpen] = useState(
    () => Boolean(initial.form.child_free_max_age || initial.form.child_offer_max_age),
  );
  const [stops, setStops] = useState(initial.stops);
  const [cabins, setCabins] = useState(initial.cabins);
  // Errors show for a field once it was edited or left, and for every field
  // after a save attempt
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  // Admin only: every iCruise partner, for "Partner Name"
  const [partners, setPartners] = useState({ loaded: false, list: [], failed: false });

  const [images, setImages] = useState([]);
  const [existingImages, setExistingImages] = useState(() =>
    (Array.isArray(editData?.images) ? editData.images : []).map((img) => ({ preview: resolveImageUrl(img), originalUrl: img }))
  );
  const [removedImageUrls, setRemovedImageUrls] = useState([]);
  const [imageError, setImageError] = useState("");
  const [imagesTouched, setImagesTouched] = useState(false);
  const [apiError, setApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [commissionOpen, setCommissionOpen] = useState(false);   // the Add Commission step (admin, partner cruise)
  const formRef = useRef(null);
  const focusPortKey = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE}/cruises/form-options`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || cancelled) return;
        setOptions({
          amenities: Array.isArray(data.amenities) && data.amenities.length
            ? data.amenities.filter((a) => a.length <= AMENITY_NAME_MAX) : DEFAULT_OPTIONS.amenities,
          viewLocations: Array.isArray(data.view_locations) && data.view_locations.length
            ? data.view_locations : DEFAULT_OPTIONS.viewLocations,
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (isPartner) return undefined;
    let cancelled = false;
    fetch(`${BASE}/admin/partners`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (cancelled) return;
        const list = (Array.isArray(data) ? data : [])
          .filter((p) => p.user_id != null)
          .map((p) => ({
            value: String(p.user_id),
            label: p.company_name && p.company_name !== p.partner_name
              ? `${p.partner_name || p.email} (${p.company_name})`
              : p.partner_name || p.email,
            suspended: String(p.status || "").toLowerCase() === "suspended",
          }))
          .sort((a, b) => a.label.localeCompare(b.label));
        setPartners({ loaded: true, list, failed: false });
      })
      .catch(() => { if (!cancelled) setPartners({ loaded: true, list: [], failed: true }); });
    return () => { cancelled = true; };
  }, [isPartner]);

  // An edit may keep sailings whose start date has since passed
  const keptStart = initial.form.sailing_start_date;
  const keptPairs = useMemo(
    () => new Set(initial.form.next_sailings.map((n) => sailingKey(n.start, n.end))),
    [initial],
  );
  // …the first sailing too, for booking close (a saved sailing may have closed)
  const keptAll = useMemo(
    () => new Set([...keptPairs, ...(isEdit ? [sailingKey(initial.form.sailing_start_date, initial.form.sailing_end_date)] : [])]),
    [keptPairs, initial, isEdit],
  );
  const formErrors = useMemo(
    () => validateForm({ form, stops, cabins, isEdit, choosePartner: !isPartner, keptStart, keptPairs, keptAll }),
    [form, stops, cabins, isEdit, isPartner, keptStart, keptPairs, keptAll],
  );
  // No two cruises share a name: once the name itself is fine, ask the server
  // (a pause after typing). On an edit the cruise doesn't count against
  // itself, but an older cruise with the same name does — shown as soon as
  // the form opens, not only once the name is touched.
  const typedName = form.cruiseName.replace(/\s+/g, " ").trim();
  const [nameCheck, setNameCheck] = useState(null);   // { name, available, message }
  const checkName = Boolean(typedName) && !formErrors.cruiseName;
  useEffect(() => {
    if (!checkName) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ name: typedName });
      if (isEdit) params.set("exclude_id", editData.id);
      fetch(`${BASE}/cruises/name-check?${params}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => { if (live && data) setNameCheck({ ...data, name: typedName.toLowerCase() }); })
        .catch(() => {});
    }, 500);
    return () => { live = false; clearTimeout(timer); };
  }, [checkName, typedName, isEdit, editData?.id]);
  const nameTaken = checkName && nameCheck?.name === typedName.toLowerCase() && nameCheck.available === false;
  const errors = useMemo(
    () => (nameTaken ? { ...formErrors, cruiseName: nameCheck.message } : formErrors),
    [formErrors, nameTaken, nameCheck],
  );
  const touch = (path) => setTouched((prev) => (prev[path] ? prev : { ...prev, [path]: true }));
  // A past sailing date shows at once — an edit can open on a sailing that has since finished
  const pastPaths = useMemo(() => pastDateErrorPaths(form, keptStart, keptPairs), [form, keptStart, keptPairs]);
  // …and a sailing that would already be closed for booking, whichever field caused it
  const closeNowPaths = useMemo(
    () => new Set(closeEntries(form, keptAll).filter((e) => closeEntryErrors(e).conflict).map((e) => e.daysPath)),
    [form, keptAll],
  );
  const errorFor = (path) => (
    submitted || touched[path] || pastPaths.has(path) || closeNowPaths.has(path)
      || (path === "cruiseName" && nameTaken) ? errors[path] || "" : ""
  );

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    touch(name);
  };

  // A sailing's booking close by days (its date follows from the sailing) or by
  // date (the days are counted from it — only once the sailing has a date)
  const setSailingClose = (entry, field, value) => {
    setForm((prev) => {
      const apply = (days, start) => {
        if (field === "days") return { days: value, date: "" };
        const fit = closeDateDays(value, start);
        return fit ? { days: String(fit), date: "" } : { days, date: value };
      };
      if (entry.n === 1) {
        const r = apply(prev.booking_close_days, prev.sailing_start_date);
        return { ...prev, booking_close_days: r.days, booking_close_date: r.date };
      }
      return {
        ...prev,
        next_sailings: prev.next_sailings.map((row) => {
          if (row.key !== entry.key) return row;
          const r = apply(row.close_days, row.start);
          return { ...row, close_days: r.days, close_date: r.date };
        }),
      };
    });
    touch(field === "days" ? entry.daysPath : entry.datePath);
  };
  // A date picked before its sailing had one counts once it does
  useEffect(() => {
    setForm((prev) => {
      const first = closeDateDays(prev.booking_close_date, prev.sailing_start_date);
      let changed = Boolean(first);
      const rows = prev.next_sailings.map((row) => {
        const fit = closeDateDays(row.close_date, row.start);
        if (!fit) return row;
        changed = true;
        return { ...row, close_days: String(fit), close_date: "" };
      });
      if (!changed) return prev;
      return { ...prev, ...(first ? { booking_close_days: String(first), booking_close_date: "" } : {}), next_sailings: rows };
    });
  }, [form.booking_close_date, form.sailing_start_date, form.next_sailings]);
  // "Use suggested" fills every sailing that hasn't left yet
  const applySuggestedClose = (days) => {
    const today = todayIso();
    setForm((prev) => ({
      ...prev,
      ...(!prev.sailing_start_date || prev.sailing_start_date > today
        ? { booking_close_days: String(days), booking_close_date: "" } : {}),
      next_sailings: prev.next_sailings.map((row) => (
        row.start && row.start > today ? { ...row, close_days: String(days), close_date: "" } : row)),
    }));
  };

  // Start sailing, return sailing and duration move together: a start date or
  // a duration fills in the return date; a return date sets the duration.
  const setSchedule = (name, value) => {
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      const days = durationDays(next.Duration);
      if (name === "Duration" && days >= 1 && days <= 365) {
        next.next_sailings = next.next_sailings.map((row) => (row.start ? { ...row, end: addDays(row.start, days - 1) } : row));
      }
      if ((name === "sailing_start_date" || name === "Duration") && next.sailing_start_date && days >= 1 && days <= 365) {
        next.sailing_end_date = addDays(next.sailing_start_date, days - 1);
      } else if (name === "sailing_start_date" && next.sailing_start_date && next.sailing_end_date) {
        const span = daysBetween(next.sailing_start_date, next.sailing_end_date);
        if (span != null && span >= 0 && span < 365) next.Duration = String(span + 1);
      } else if (name === "sailing_end_date" && next.sailing_start_date && value) {
        const span = daysBetween(next.sailing_start_date, value);
        if (span != null && span >= 0 && span < 365) next.Duration = String(span + 1);
      }
      return next;
    });
    touch(name);
  };
  // Next sailings: added one by one; a new one starts the day after the last returns
  const addNextSailing = () => {
    setForm((prev) => {
      if (prev.next_sailings.length >= MAX_NEXT_SAILINGS) return prev;
      const days = durationDays(prev.Duration);
      const lastEnd = prev.next_sailings.length ? prev.next_sailings[prev.next_sailings.length - 1].end : prev.sailing_end_date;
      const start = lastEnd ? addDays(lastEnd, 1) : "";
      const end = start && days >= 1 && days <= 365 ? addDays(start, days - 1) : "";
      const lastClose = closeDaysValue(prev.next_sailings.length
        ? prev.next_sailings[prev.next_sailings.length - 1].close_days : prev.booking_close_days);
      return {
        ...prev,
        next_sailings: [...prev.next_sailings, {
          key: newKey(), start, end, close_days: closeDaysOk(lastClose) ? String(lastClose) : "", close_date: "",
        }],
      };
    });
  };
  const setNextSailing = (key, field, value) => {
    setForm((prev) => {
      const days = durationDays(prev.Duration);
      return {
        ...prev,
        next_sailings: prev.next_sailings.map((row) => {
          if (row.key !== key) return row;
          if (field === "start") {
            return { ...row, start: value, end: value && days >= 1 && days <= 365 ? addDays(value, days - 1) : row.end };
          }
          return { ...row, end: value };
        }),
      };
    });
    touch(`next:${key}:${field}`);
  };
  const removeNextSailing = (key) => setForm((prev) => ({ ...prev, next_sailings: prev.next_sailings.filter((row) => row.key !== key) }));
  const firstChip = isEdit ? sailingChip(form.sailing_start_date, form.sailing_end_date) : null;

  const scheduleDays = durationDays(form.Duration);
  const scheduleReady = form.sailing_start_date && form.sailing_end_date
    && !errors.sailing_start_date && !errors.sailing_end_date && scheduleDays >= 1;

  // ── Itinerary ──
  const updateStop = (key, patch) => setStops((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const setStopField = (key, field, value) => {
    updateStop(key, { [field]: value });
    touch(`stop:${key}:${field}`);
  };
  const addStop = () => {
    if (stops.length >= MAX_PORTS) return;
    const stop = emptyStop();
    focusPortKey.current = stop.key;
    setStops((prev) => [...prev, stop]);
  };
  const removeStop = (key) => setStops((prev) => (prev.length === 1 ? prev : prev.filter((s) => s.key !== key)));
  const setProgram = (stopKey, programKey, text) => {
    setStops((prev) => prev.map((s) => (s.key !== stopKey ? s : {
      ...s, programs: s.programs.map((p) => (p.key === programKey ? { ...p, text } : p)),
    })));
    touch(`prog:${programKey}`);
  };
  const addProgram = (stopKey) => setStops((prev) => prev.map((s) => (
    s.key !== stopKey || s.programs.length >= MAX_PROGRAMS_PER_PORT ? s : { ...s, programs: [...s.programs, makeProgram()] }
  )));
  const removeProgram = (stopKey, programKey) => setStops((prev) => prev.map((s) => {
    if (s.key !== stopKey) return s;
    // The last row is emptied rather than removed, so there is always one to type in
    if (s.programs.length === 1) return { ...s, programs: [{ ...s.programs[0], text: "" }] };
    return { ...s, programs: s.programs.filter((p) => p.key !== programKey) };
  }));

  // Port 1 must be in the starting point and the last port in the destination
  const firstStop = stops[0];
  const lastStop = stops[stops.length - 1];
  const startingPoint = form.starting_point.trim();
  const destination = form.Destination.trim();
  // Different starting point and destination → a departure port and a
  // destination port: Port 2 appears by itself (and goes again, while still
  // empty, if both become the same place). Waits for the typing to pause.
  const startValid = Boolean(startingPoint) && !errors.starting_point;
  const destinationValid = Boolean(destination) && !errors.Destination;
  useEffect(() => {
    if (!startValid || !destinationValid) return undefined;
    const different = startingPoint.toLowerCase() !== destination.toLowerCase();
    const timer = setTimeout(() => {
      setStops((prev) => {
        if (different && prev.length === 1) return [...prev, emptyStop()];
        if (!different && prev.length === 2 && stopIsBlank(prev[1])) return [prev[0]];
        return prev;
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [startingPoint, destination, startValid, destinationValid]);
  // The starting point and destination must be cities / towns with a port
  const startCityCheck = useCityPortCheck(startingPoint && !errors.starting_point ? startingPoint : "", "departure");
  const destinationCityCheck = useCityPortCheck(destination && !errors.Destination ? destination : "", "destination");
  const startCityError = startCityCheck && BLOCKING_CITY.has(startCityCheck.status) ? startCityCheck.message : "";
  const destinationCityError = destinationCityCheck && BLOCKING_CITY.has(destinationCityCheck.status) ? destinationCityCheck.message : "";
  const departureCheck = usePortLocationCheck(
    firstStop.port.trim() && startingPoint && !errors[`stop:${firstStop.key}:port`] && !errors.starting_point && !startCityError
      ? { port: firstStop.port.trim(), location: startingPoint, role: "departure", label: portLabel(0, stops.length) }
      : null
  );
  const destinationCheck = usePortLocationCheck(
    lastStop.port.trim() && destination && !errors[`stop:${lastStop.key}:port`] && !errors.Destination && !destinationCityError
      ? { port: lastStop.port.trim(), location: destination, role: "destination", label: portLabel(stops.length - 1, stops.length) }
      : null
  );
  const cityBlocked = Boolean(startCityError || destinationCityError);
  const locationBlocked = [departureCheck, destinationCheck].some((check) => check && BLOCKING_LOCATION.has(check.status));
  // A single port that is both the departure and destination port, checked
  // against the same city twice: say it once
  const sameCheck = stops.length === 1 && startingPoint.toLowerCase() === destination.toLowerCase();

  // ── Cabins ──
  const setCabinField = (key, field, value) => {
    setCabins((prev) => prev.map((c) => (c.key === key ? { ...c, [field]: value } : c)));
    touch(`cabin:${key}:${field}`);
  };
  const addCabin = () => {
    if (cabins.length >= MAX_CABIN_TYPES) return;
    setCabins((prev) => [...prev, emptyCabin()]);
  };
  const removeCabin = (key) => setCabins((prev) => (prev.length === 1 ? [emptyCabin()] : prev.filter((c) => c.key !== key)));

  const addAmenity = async (name) => {
    const res = await fetch(`${BASE}/cruises/form-options/amenities`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) throw new Error("Your session has expired. Please log in again.");
      throw new Error(typeof body.detail === "string" ? body.detail : "Couldn't add this amenity. Please try again.");
    }
    if (Array.isArray(body.amenities) && body.amenities.length) {
      setOptions((prev) => ({ ...prev, amenities: body.amenities }));
    }
    return body.name || name;
  };

  // ── Images ──
  const imageInputRef = useRef(null);
  const handleUpload = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    for (const file of files) {
      if (!IMAGE_TYPES.includes(file.type)) {
        setImageError(`Invalid file format "${file.name}". Only JPG, PNG, WEBP, GIF are allowed.`);
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setImageError(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Each image can be at most 10 MB.`);
        return;
      }
      if (file.size < MIN_IMAGE_BYTES) {
        setImageError(`File "${file.name}" is too small (${Math.round(file.size / 1024)} KB). Please upload an image of at least 150 KB.`);
        return;
      }
    }
    const slots = MAX_IMAGES - (existingImages.length + images.length);
    if (files.length > slots) setImageError(`Only ${MAX_IMAGES} images can be uploaded per cruise.`);
    else setImageError("");
    setImages((prev) => [...prev, ...files.slice(0, Math.max(0, slots)).map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
  };
  const removeImage = (item) => {
    if (item.type === "existing") {
      setRemovedImageUrls((prev) => [...prev, item.originalUrl]);
      setExistingImages((prev) => prev.filter((_, i) => i !== item.index));
    } else {
      setImages((prev) => prev.filter((_, i) => i !== item.index));
    }
    setImageError("");
    setImagesTouched(true);
  };
  const previews = [
    ...existingImages.map((img, index) => ({ ...img, type: "existing", index })),
    ...images.map((img, index) => ({ ...img, type: "new", index })),
  ].slice(0, MAX_IMAGES);
  const noImageError = previews.length === 0 && (submitted || imagesTouched) ? "Upload at least one image of the cruise." : "";

  const showFirstError = () => {
    requestAnimationFrame(() => {
      formRef.current?.querySelector('[data-error="true"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  // Admin adding a cruise for a partner: the Add Commission step comes first
  // (like approving a partner's own cruise) — the cruise is saved, and listed,
  // only once its commission is entered. iCruise's own cruises save directly.
  const needsCommission = !isPartner && !isEdit && Boolean(form.partner) && form.partner !== ADMIN_OWNER;

  const submit = async (commission = null) => {
    if (submitting) return;
    setApiError("");
    setSubmitted(true);
    if (Object.keys(errors).length > 0 || previews.length === 0) {
      setApiError("Please fix the highlighted fields before saving.");
      showFirstError();
      return;
    }
    if (cityBlocked) {
      setApiError("The starting point and destination must be cities or towns with a port.");
      showFirstError();
      return;
    }
    if (locationBlocked) {
      setApiError("Please fix the port locations highlighted in the itinerary before saving.");
      showFirstError();
      return;
    }
    if (needsCommission && !commission) {
      setCommissionOpen(true);
      return;
    }
    setSubmitting(true);
    try {
      const data = new FormData();
      data.append("cruiseName", form.cruiseName.trim());
      data.append("starting_point", form.starting_point.trim());
      data.append("Destination", form.Destination.trim());
      data.append("Duration", form.Duration.trim());
      data.append("sailing_start_date", form.sailing_start_date);
      data.append("sailing_end_date", form.sailing_end_date);
      // Each sailing's own booking close (one that has left sends none)
      const closeOut = (value, start) => (start && start > todayIso() && closeDaysOk(closeDaysValue(value)) ? closeDaysValue(value) : null);
      data.append("next_sailings", JSON.stringify(form.next_sailings.map(({ start, end, close_days }) => (
        { start, end, close_days: closeOut(close_days, start) }))));
      data.append("booking_close_days", String(closeOut(form.booking_close_days, form.sailing_start_date) ?? ""));
      // one JSON field, so "no child fares" (both null) is sent too
      data.append("child_fares", JSON.stringify({
        free: form.child_free_max_age.trim() ? Number(form.child_free_max_age) : null,
        offer_age: form.child_offer_max_age.trim() ? Number(form.child_offer_max_age) : null,
        offer_type: form.child_offer_type,
        offer_value: form.child_offer_value.trim() ? Number(form.child_offer_value) : null,
      }));
      data.append("Status", form.Status);
      data.append("Description", form.Description.trim());
      if (form.base_price !== "") data.append("base_price", form.base_price);
      data.append("itinerary", JSON.stringify(
        stops.map((stop) => ({
          port: stop.port.trim(),
          description: stop.description.trim(),
          programs: filledPrograms(stop),
        }))
      ));
      data.append("cabins", JSON.stringify(
        cabins.filter((c) => !cabinIsBlank(c)).map((c) => ({
          id: c.id,
          cabin_type: String(c.cabin_type).trim(),
          deck: String(c.deck).trim(),
          seat_capacity: Number(c.seat_capacity),
          price: Number(c.price),
          amenities: c.amenities,
          description: String(c.description).replace(/\s+/g, " ").trim(),
          view_locations: c.view_locations,
        }))
      ));
      // Admin: the partner the cruise belongs to, or "admin" for iCruise's own
      // cruise (an empty form value would read as "not sent")
      if (!isPartner) data.append("partner_id", form.partner);
      if (needsCommission && commission) data.append("commission", JSON.stringify(commission));
      images.forEach((img) => data.append("images", img.file));
      if (removedImageUrls.length > 0) data.append("remove_image_urls", removedImageUrls.join(","));

      // Admin saves straight to the listing; a partner's form goes to the
      // admin as an add / edit request.
      let url;
      let method = "POST";
      if (isPartner) {
        url = isEdit ? `${BASE}/partner/cruise-requests/edit/${editData.id}` : `${BASE}/partner/cruise-requests/add`;
      } else {
        url = isEdit ? `${BASE}/admin/cruises/${editData.id}` : `${BASE}/admin/cruises`;
        if (isEdit) method = "PATCH";
      }

      const res = await fetch(url, { method, credentials: "include", body: data });
      if (res.status === 401) {
        setApiError("Your session has expired. Please log in again.");
        setTimeout(() => { window.location.href = "/admin-partner-login"; }, 2000);
        return;
      }
      if (res.status === 413) {
        setImageError("One or more images are too large. Please upload smaller images.");
        setApiError("Upload failed: image file size too large.");
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const detail = body.detail === "read_only_access"
          ? "Your account is in read-only mode. Contact the admin to enable access."
          : typeof body.detail === "string" ? body.detail : "Something went wrong. Please try again.";
        setApiError(detail);
        return;
      }
      onDone();
    } catch {
      setApiError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const title = isEdit ? "Edit Cruise" : "Add New Cruise";
  const submitLabel = isPartner
    ? (submitting ? "Submitting…" : isEdit ? "Submit Edit Request" : "Submit Request")
    : (submitting ? (isEdit ? "Updating…" : "Adding…") : isEdit ? "Update Cruise" : "Add Cruise");

  return (
    <div ref={formRef}>
      <button type="button" onClick={onClose} aria-label="Close"
        className="absolute right-5 top-5 text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100 transition-colors cursor-pointer">
        <X size={20} />
      </button>

      <h2 className="text-xl sm:text-2xl font-bold text-[#141414]">{title}</h2>
      {isPartner ? (
        <p className={`text-sm text-gray-400 mt-1 ${pendingEdit ? "mb-3" : "mb-6"}`}>Your request will be reviewed by the admin before it appears in the listings.</p>
      ) : <div className="mb-6" />}
      {pendingEdit && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3" role="status">
          <Hourglass size={18} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-semibold text-amber-800">Your edit is waiting for admin approval</p>
            <p className="mt-0.5 text-amber-700">
              You sent changes to this cruise{pendingEditSent && ` on ${pendingEditSent}`}. The form shows them — send it again
              to update that request. Your listing keeps the current details until the admin approves.
            </p>
          </div>
        </div>
      )}

      {/* Basics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 mb-7">
        <Field label="Cruise Name" required error={errorFor("cruiseName")}>
          <input value={form.cruiseName} onChange={(e) => setField("cruiseName", e.target.value)}
            onBlur={() => touch("cruiseName")}
            placeholder="Enter value" maxLength={NAME_INPUT_MAX} className={inputCls(errorFor("cruiseName"))} />
        </Field>
        <Field label="Starting Point" required error={errorFor("starting_point") || startCityError}
          hint={startCityCheck?.status === "checking" || startCityCheck?.status === "unavailable" ? "" : "City or town with a port the cruise departs from, e.g. Chennai"}>
          <input value={form.starting_point} onChange={(e) => setField("starting_point", e.target.value)}
            onBlur={() => touch("starting_point")}
            placeholder="Enter value" maxLength={NAME_INPUT_MAX} autoComplete="off" className={inputCls(errorFor("starting_point") || startCityError)} />
          {!errorFor("starting_point") && <CityPortNote check={startCityCheck} city={startingPoint} />}
        </Field>
        <Field label="Destination" required error={errorFor("Destination") || destinationCityError}
          hint={destinationCityCheck?.status === "checking" || destinationCityCheck?.status === "unavailable" ? "" : "City or town with a port the cruise ends in, e.g. Visakhapatnam"}>
          <input value={form.Destination} onChange={(e) => setField("Destination", e.target.value)}
            onBlur={() => touch("Destination")}
            placeholder="Enter value" maxLength={NAME_INPUT_MAX} autoComplete="off" className={inputCls(errorFor("Destination") || destinationCityError)} />
          {!errorFor("Destination") && <CityPortNote check={destinationCityCheck} city={destination} />}
        </Field>
        {isPartner ? (
          <div className="hidden md:block" />
        ) : (
          <Field
            label="Partner Name"
            required
            error={errorFor("partner")}
            hint={partners.failed
              ? "Couldn't load the partner list — reopen the form to try again."
              : "The cruise appears in this partner's listings."}
          >
            <div className="relative">
              <select
                value={form.partner}
                onChange={(e) => setField("partner", e.target.value)}
                onBlur={() => touch("partner")}
                aria-label="Partner Name"
                className={`appearance-none pr-9 cursor-pointer ${inputCls(errorFor("partner"))} ${form.partner ? "" : "text-gray-400"}`}
              >
                <option value="" disabled>{partners.loaded ? "Select a partner" : "Loading partners…"}</option>
                <option value={ADMIN_OWNER} className="text-[#141414]">iCruise (Admin)</option>
                {partners.list.map((p) => (
                  <option key={p.value} value={p.value} disabled={p.suspended && p.value !== form.partner} className="text-[#141414]">
                    {p.label}{p.suspended ? " — suspended" : ""}
                  </option>
                ))}
                {form.partner && form.partner !== ADMIN_OWNER && partners.loaded
                  && !partners.list.some((p) => p.value === form.partner) && (
                  <option value={form.partner} className="text-[#141414]">Current partner</option>
                )}
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#141414] pointer-events-none" />
            </div>
          </Field>
        )}
        <Field label="Start Sailing" required error={errorFor("sailing_start_date")}
          hint="The day the cruise departs — today or later">
          <input type="date" value={form.sailing_start_date}
            min={keptStart && keptStart < todayIso() && initial.form.sailing_end_date >= todayIso() ? keptStart : todayIso()}
            max={addDays(todayIso(), 366 * MAX_YEARS_AHEAD)}
            onChange={(e) => setSchedule("sailing_start_date", e.target.value)} onBlur={() => touch("sailing_start_date")}
            aria-label="Start sailing date" className={`${inputCls(errorFor("sailing_start_date"))} cursor-pointer`} />
        </Field>
        <Field label="Return Sailing" required error={errorFor("sailing_end_date")} hint="The day it returns — filled in from the duration">
          <input type="date" value={form.sailing_end_date}
            min={form.sailing_start_date || todayIso()}
            onChange={(e) => setSchedule("sailing_end_date", e.target.value)} onBlur={() => touch("sailing_end_date")}
            aria-label="Return sailing date" className={`${inputCls(errorFor("sailing_end_date"))} cursor-pointer`} />
        </Field>
        {scheduleReady && (
          <div className="md:col-span-2 -mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-blue-50 border border-blue-100 px-3.5 py-2.5 text-xs text-[#1E3A8A]">
            <CalendarDays size={15} className="text-[#2563EB] shrink-0" aria-hidden="true" />
            <span className="font-semibold">
              {formatDayShort(form.sailing_start_date)} → {formatDayShort(form.sailing_end_date)}, {form.sailing_end_date.slice(0, 4)}
            </span>
            <span className="text-[#2563EB]">
              {scheduleDays} {scheduleDays === 1 ? "day" : "days"} · {Math.max(scheduleDays - 1, 0)} {scheduleDays - 1 === 1 ? "night" : "nights"}
            </span>
            {firstChip && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${firstChip.cls}`}>{firstChip.text}</span>}
          </div>
        )}

        {/* Child fares (optional): free, or an offer (% / $ off), up to an age —
            the travelers' ages set their fare in both booking flows. + opens
            the box, − closes it (it opens by itself when a save finds an error) */}
        {(() => {
          const open = childFaresOpen || (submitted && CHILD_FARE_FIELDS.some((name) => errors[name]));
          const valid = !CHILD_FARE_FIELDS.some((name) => errors[name]);
          // An offer age needs an offer and the other way round — shown as soon
          // as either one is filled in
          const offerAgeError = errorFor("child_offer_max_age") || (touched.child_offer_value ? errors.child_offer_max_age || "" : "");
          const offerValueError = errorFor("child_offer_value") || (touched.child_offer_max_age ? errors.child_offer_value || "" : "");
          const preview = valid ? childFareText({
            free: form.child_free_max_age ? Number(form.child_free_max_age) : null,
            offerAge: form.child_offer_max_age ? Number(form.child_offer_max_age) : null,
            offerType: form.child_offer_type,
            offerValue: form.child_offer_value ? Number(form.child_offer_value) : null,
          }) : "";
          return (
            <div className="md:col-span-2 rounded-xl border border-gray-200">
              <button type="button" onClick={() => setChildFaresOpen(!open)} aria-expanded={open}
                aria-label={open ? "Close child fares" : "Open child fares"}
                className="w-full flex items-start justify-between gap-3 p-4 text-left rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-[#141414]">
                    <Baby size={15} className="text-[#2563EB]" aria-hidden="true" /> Child fares
                    <span className="text-xs font-normal text-gray-400">(optional)</span>
                  </span>
                  <span className={`block text-xs mt-0.5 ${preview && !open ? "text-[#1E3A8A] font-semibold" : "text-gray-500"}`}>
                    {preview && !open ? preview : "Free travel or an offer for children, by age."}
                  </span>
                </span>
                <span className="shrink-0 w-7 h-7 rounded-full border border-blue-200 bg-blue-50 text-[#2563EB] flex items-center justify-center" aria-hidden="true">
                  {open ? <Minus size={15} /> : <Plus size={15} />}
                </span>
              </button>
              {open && (
                <div className="px-4 pb-4">
                  <p className="text-xs text-gray-500">
                    Kids up to the free age sail free; older kids up to the offer age get your offer — a percentage or an amount off their fare.
                    Leave everything blank for no child fares.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-3 mt-3">
                    <Field label="Free up to age" error={errorFor("child_free_max_age")} hint={`Children up to this age travel free (${CHILD_AGE_MIN}–${CHILD_AGE_MAX})`}>
                      <input type="text" inputMode="numeric" maxLength={2} value={form.child_free_max_age} placeholder="e.g. 5"
                        onChange={(e) => setField("child_free_max_age", e.target.value.replace(/\D/g, ""))}
                        onBlur={() => touch("child_free_max_age")} aria-label="Free up to age"
                        className={inputCls(errorFor("child_free_max_age"))} />
                    </Field>
                    <Field label="Offer up to age" error={offerAgeError} hint={`Older children up to this age get the offer (${CHILD_AGE_MIN}–${CHILD_AGE_MAX})`}>
                      <input type="text" inputMode="numeric" maxLength={2} value={form.child_offer_max_age} placeholder="e.g. 11"
                        onChange={(e) => setField("child_offer_max_age", e.target.value.replace(/\D/g, ""))}
                        onBlur={() => touch("child_offer_max_age")} aria-label="Offer up to age"
                        className={inputCls(offerAgeError)} />
                    </Field>
                    <Field label="Offer" error={offerValueError}
                      hint={form.child_offer_type === "amount" ? "Amount off each child's fare, in USD" : "Percentage off each child's fare (1–99)"}>
                      <div className="flex gap-2">
                        <input type="text" inputMode={form.child_offer_type === "amount" ? "decimal" : "numeric"} maxLength={8}
                          value={form.child_offer_value} placeholder={form.child_offer_type === "amount" ? "e.g. 200" : "e.g. 50"}
                          onChange={(e) => setField("child_offer_value", form.child_offer_type === "amount"
                            ? e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1")
                            : e.target.value.replace(/\D/g, ""))}
                          onBlur={() => touch("child_offer_value")} aria-label="Offer amount"
                          className={`${inputCls(offerValueError)} flex-1 min-w-0`} />
                        <select value={form.child_offer_type} aria-label="Offer type"
                          onChange={(e) => setField("child_offer_type", e.target.value)}
                          className="shrink-0 bg-[#F3F4F6] rounded-lg px-2.5 text-sm text-[#141414] outline-none border border-transparent focus:border-blue-500 cursor-pointer">
                          <option value="percent">% off</option>
                          <option value="amount">$ off</option>
                        </select>
                      </div>
                    </Field>
                  </div>
                  {preview && (
                    <p className="mt-2.5 text-xs text-[#1E3A8A] bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                      Travelers see: <span className="font-semibold">{preview}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Next sailings after the first — travelers see one sailing at a time:
            the next opens for booking once the one before it sets sail */}
        <div className="md:col-span-2 rounded-xl border border-gray-200 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[#141414]">
                <Ship size={15} className="text-[#2563EB]" aria-hidden="true" /> Next sailings
                <span className="text-xs font-normal text-gray-400">(optional)</span>
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Travelers see one sailing at a time — the next opens for booking once the one before it sets sail.
              </p>
            </div>
            <button type="button" onClick={addNextSailing} disabled={form.next_sailings.length >= MAX_NEXT_SAILINGS}
              className="flex items-center gap-1.5 rounded-lg border border-[#2563EB] px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0">
              <Plus size={14} /> Add next sailing
            </button>
          </div>
          {form.next_sailings.length === 0 ? (
            <p className="text-xs text-gray-400 mt-3">No next sailings yet.</p>
          ) : (
            <ol className="mt-3 space-y-3">
              {form.next_sailings.map((row, i) => {
                const startPath = `next:${row.key}:start`;
                const endPath = `next:${row.key}:end`;
                const chip = isEdit && keptPairs.has(sailingKey(row.start, row.end)) ? sailingChip(row.start, row.end) : null;
                return (
                  <li key={row.key} className="grid grid-cols-[auto_1fr_auto] sm:grid-cols-[auto_1fr_1fr_auto] items-start gap-x-3 gap-y-2">
                    <span className="mt-2.5 w-6 h-6 rounded-full bg-blue-50 text-[#2563EB] text-xs font-bold flex items-center justify-center">
                      {i + 2}
                    </span>
                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">
                        Sailing date<RequiredMark />{chip && <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] ${chip.cls}`}>{chip.text}</span>}
                      </label>
                      <input type="date" value={row.start}
                        min={keptPairs.has(sailingKey(row.start, row.end)) && row.start < todayIso() && row.end >= todayIso()
                          ? row.start : todayIso()}
                        max={addDays(todayIso(), 366 * MAX_YEARS_AHEAD)}
                        onChange={(e) => setNextSailing(row.key, "start", e.target.value)} onBlur={() => touch(startPath)}
                        aria-label={`Next sailing ${i + 1} start date`} className={`${inputCls(errorFor(startPath))} cursor-pointer`} />
                      {errorFor(startPath) && <p className="text-red-500 text-xs mt-1" data-error="true">{errorFor(startPath)}</p>}
                    </div>
                    <div className="min-w-0 col-start-2 sm:col-start-auto">
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">Return date<RequiredMark /></label>
                      <input type="date" value={row.end} min={row.start || todayIso()}
                        onChange={(e) => setNextSailing(row.key, "end", e.target.value)} onBlur={() => touch(endPath)}
                        aria-label={`Next sailing ${i + 1} return date`} className={`${inputCls(errorFor(endPath))} cursor-pointer`} />
                      {errorFor(endPath) && <p className="text-red-500 text-xs mt-1" data-error="true">{errorFor(endPath)}</p>}
                    </div>
                    <button type="button" onClick={() => removeNextSailing(row.key)} aria-label={`Remove next sailing ${i + 1}`}
                      className="mt-7 p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 cursor-pointer row-start-1 col-start-3 sm:col-start-auto sm:row-start-auto">
                      <X size={16} />
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Booking close — each sailing its own: travelers can book it until N days before it departs */}
        {(() => {
          const entries = closeEntries(form, keptAll);
          const suggestion = suggestedCloseDays(form.Duration);
          const anyError = entries.some((e) => errorFor(e.daysPath) || errorFor(e.datePath));
          const showSuggest = suggestion && entries.some((e) => !hasLeft(e) && closeDaysValue(e.days) !== suggestion.days);
          return (
            <div className={`md:col-span-2 rounded-xl border p-4 ${anyError ? "border-red-300" : "border-gray-200"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[#141414]">
                    <Lock size={15} className="text-[#2563EB]" aria-hidden="true" /> Booking close<RequiredMark />
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Each sailing has its own booking close — enter the days before departure, or pick the date. After it,
                    that sailing shows “Booking closed” on Explore and SeShat stops offering it until the next sailing opens.
                  </p>
                </div>
                {showSuggest && (
                  <button type="button" onClick={() => applySuggestedClose(suggestion.days)}
                    title={`Suggested for a ${suggestion.why}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 cursor-pointer shrink-0">
                    Use suggested: {suggestion.days} days
                    <span className="hidden sm:inline font-normal text-[#1E3A8A]/70">({suggestion.why})</span>
                  </button>
                )}
              </div>

              <ol className="mt-3 space-y-2">
                {entries.map((e) => {
                  const chip = bookingCloseChip(e);
                  const left = hasLeft(e);
                  const days = closeDaysValue(e.days);
                  const daysErr = errorFor(e.daysPath);
                  const dateErr = errorFor(e.datePath);
                  const dateValue = e.date || (e.start && closeDaysOk(days) ? addDays(e.start, -days) : "");
                  return (
                    <li key={e.daysPath} className={`rounded-lg border px-3 py-2.5 ${daysErr || dateErr ? "border-red-200 bg-red-50/30" : "border-gray-100 bg-gray-50/60"}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[#141414]">
                          <span className="font-semibold">Sailing {e.n}</span>
                          {e.start
                            ? <> · departs {formatDayShort(e.start)}</>
                            : <span className="text-gray-400"> · {e.n === 1 ? "Start Sailing date not set yet" : "sailing date not set yet"}</span>}
                        </p>
                        {chip && <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${chip.cls}`}>{chip.text}</span>}
                      </div>
                      {left ? (
                        <p className="mt-1 text-xs text-gray-500">
                          {chip?.text === "Completed"
                            ? "This sailing has returned — no booking close needed."
                            : "Sailing now — this sailing is under way and its booking has already closed, so it needs no booking close date."}
                        </p>
                      ) : (
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-[auto_auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-500 mb-1">Days before departure</label>
                            <div className="flex items-center gap-2 text-sm text-[#141414]">
                              <span className="w-20 shrink-0">
                                <input type="number" min={1} max={MAX_BOOKING_CLOSE_DAYS} step={1} inputMode="numeric"
                                  value={e.days}
                                  onChange={(ev) => setSailingClose(e, "days", ev.target.value)} onBlur={() => touch(e.daysPath)}
                                  placeholder="e.g. 2" aria-label={`Sailing ${e.n}: booking closes this many days before departure`}
                                  className={`${inputCls(daysErr)} text-center`} />
                              </span>
                              <span className="whitespace-nowrap">day{days === 1 ? "" : "s"}</span>
                            </div>
                          </div>
                          <span className="hidden sm:block self-center pt-5 text-xs font-semibold uppercase text-gray-400">or</span>
                          <div className="min-w-0 sm:max-w-[16rem]">
                            <label className="block text-[11px] font-semibold text-gray-500 mb-1">Booking closes on</label>
                            <input type="date" value={dateValue}
                              min={e.start ? addDays(e.start, -MAX_BOOKING_CLOSE_DAYS) : undefined}
                              max={e.start ? addDays(e.start, -1) : undefined}
                              onChange={(ev) => setSailingClose(e, "date", ev.target.value)} onBlur={() => touch(e.datePath)}
                              aria-label={`Sailing ${e.n}: booking closes on this date`}
                              className={`${inputCls(dateErr)} cursor-pointer`} />
                          </div>
                        </div>
                      )}
                      {!left && daysErr && <p className="text-red-500 text-xs mt-1.5" data-error="true">{daysErr}</p>}
                      {!left && dateErr && <p className="text-red-500 text-xs mt-1.5" data-error="true">{dateErr}</p>}
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })()}
        <Field label="Duration" required error={errorFor("Duration")} hint="Number of days (1 – 365) — the return date follows it">
          <input type="number" min={1} max={365} step={1} value={form.Duration}
            onChange={(e) => setSchedule("Duration", e.target.value)} onBlur={() => touch("Duration")}
            placeholder="Enter value" className={inputCls(errorFor("Duration"))} />
        </Field>
        <Field label="Base Price" required error={errorFor("base_price")} hint="Per person, in USD">
          <input type="number" min={0} max={999999} step={1} value={form.base_price}
            onChange={(e) => setField("base_price", e.target.value)} onBlur={() => touch("base_price")}
            placeholder="Enter value" className={inputCls(errorFor("base_price"))} />
        </Field>
      </div>

      {/* Cruise Itinerary — Port 1 departs, the last port is the destination */}
      <div className="mb-3">
        <h3 className="text-base font-bold text-[#141414]">Cruise Itinerary:</h3>
        <p className="text-xs text-gray-400 mt-0.5">
          Port 1 is the departure port and the last port is the destination port. With a single port, the cruise
          departs from and ends at that port.
        </p>
      </div>
      {errors["section:itinerary"] && (
        <p className="text-red-500 text-xs mb-2" data-error="true">{errors["section:itinerary"]}</p>
      )}
      {stops.map((stop, index) => {
        const isFirst = index === 0;
        const isLast = index === stops.length - 1;
        const portPath = `stop:${stop.key}:port`;
        const descriptionPath = `stop:${stop.key}:description`;
        const portError = errorFor(portPath);
        const programs = filledPrograms(stop);
        const port = stop.port.trim();
        return (
          <div key={stop.key} className="mb-4 rounded-xl border border-gray-200 p-4">
            <div className="flex items-center justify-between gap-3 mb-3">
              <span className="flex items-center gap-2 text-sm font-semibold text-[#141414] min-w-0">
                <span className="w-6 h-6 rounded-full bg-[#2563EB] text-white text-xs flex items-center justify-center shrink-0">
                  {index + 1}
                </span>
                {portLabel(index, stops.length)}
              </span>
              {stops.length > 1 && <RemoveLink label="Remove Port" onClick={() => removeStop(stop.key)} />}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
              <div className="min-w-0">
                <Field label="Port Name" required error={portError}>
                  <input
                    ref={(el) => {
                      if (el && focusPortKey.current === stop.key) {
                        focusPortKey.current = null;
                        el.focus();
                      }
                    }}
                    value={stop.port}
                    onChange={(e) => setStopField(stop.key, "port", e.target.value)}
                    onBlur={() => touch(portPath)}
                    placeholder="Enter port name"
                    maxLength={NAME_INPUT_MAX}
                    autoComplete="off"
                    className={inputCls(portError || (isFirst && departureCheck && BLOCKING_LOCATION.has(departureCheck.status))
                      || (isLast && destinationCheck && BLOCKING_LOCATION.has(destinationCheck.status)))}
                  />
                </Field>
                {!portError && isFirst && <LocationNote check={departureCheck} port={port} location={startingPoint} />}
                {!portError && isLast && !(isFirst && sameCheck) && <LocationNote check={destinationCheck} port={port} location={destination} />}

                <div className="mt-4">
                  <Field label="Port Description (optional)" error={errorFor(descriptionPath)}>
                    <textarea rows={2} value={stop.description} maxLength={PORT_DESCRIPTION_MAX}
                      onChange={(e) => setStopField(stop.key, "description", e.target.value)}
                      onBlur={() => touch(descriptionPath)}
                      placeholder="A short note about this port for travelers"
                      className={`${inputCls(errorFor(descriptionPath))} resize-none leading-relaxed`} />
                  </Field>
                  <p className={`text-xs mt-1 text-right ${
                    stop.description.length > PORT_DESCRIPTION_MAX - 20 ? "text-orange-500" : "text-gray-400"
                  }`}>
                    {stop.description.length}/{PORT_DESCRIPTION_MAX}
                  </p>
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Programmes<RequiredMark /></label>
                <div className="flex flex-col gap-2">
                  {stop.programs.map((program, j) => {
                    const programPath = `prog:${program.key}`;
                    const programErr = errorFor(programPath);
                    // No programme yet for this port: the first box shows it too
                    const missing = j === 0 && Boolean(errorFor(`stop:${stop.key}:programs`)) && filledPrograms(stop).length === 0;
                    return (
                      <div key={program.key}>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-5 text-right shrink-0">{j + 1}.</span>
                          <input
                            value={program.text}
                            onChange={(e) => setProgram(stop.key, program.key, e.target.value)}
                            onBlur={() => { touch(programPath); touch(`stop:${stop.key}:programs`); }}
                            placeholder={j === 0 ? "e.g. Temple visit" : "Next programme"}
                            maxLength={NAME_INPUT_MAX}
                            aria-label={`${portLabel(index, stops.length)} programme ${j + 1}`}
                            className={inputCls(programErr || missing)}
                          />
                          {(stop.programs.length > 1 || program.text) && (
                            <button type="button" onClick={() => removeProgram(stop.key, program.key)}
                              aria-label={`Remove programme ${j + 1}`}
                              className="p-1 text-gray-400 hover:text-red-500 rounded cursor-pointer shrink-0">
                              <X size={14} />
                            </button>
                          )}
                        </div>
                        {programErr && <p className="text-red-500 text-xs mt-1 ml-7" data-error="true">{programErr}</p>}
                      </div>
                    );
                  })}
                </div>
                {errorFor(`stop:${stop.key}:programs`) && (
                  <p className="text-red-500 text-xs mt-1" data-error="true">{errorFor(`stop:${stop.key}:programs`)}</p>
                )}
                <button type="button" onClick={() => addProgram(stop.key)}
                  disabled={stop.programs.length >= MAX_PROGRAMS_PER_PORT}
                  className="mt-2 ml-7 flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer disabled:cursor-not-allowed">
                  <Plus size={13} /> Add Programme
                </button>
                {stop.programs.length >= MAX_PROGRAMS_PER_PORT && (
                  <p className="text-gray-400 text-xs mt-1 ml-7">Up to {MAX_PROGRAMS_PER_PORT} programmes per port.</p>
                )}
                {programs.length > 0 && (
                  <p className="text-xs text-gray-500 mt-3 ml-7 break-words">
                    Travelers see: <span className="font-medium text-[#141414]">{programs.join(" > ")}</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <button type="button" onClick={addStop} disabled={stops.length >= MAX_PORTS}
          className="flex items-center gap-1.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold uppercase tracking-wide px-4 py-2 rounded-lg cursor-pointer">
          <Plus size={14} /> Add Port
        </button>
        <span className="text-xs text-gray-400">
          {stops.length >= MAX_PORTS
            ? `A cruise can have up to ${MAX_PORTS} ports.`
            : `${stops.length} of ${MAX_PORTS} ports`}
        </span>
      </div>

      {/* Status */}
      <div role="radiogroup" aria-label="Status" className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-5 mt-6">
        <span className="font-semibold text-xs text-gray-700">Status<RequiredMark />:</span>
        {[["active", "Active"], ["inactive", "Inactive"]].map(([value, label]) => (
          // No shared radio name: each option is its own Tab stop (a shared
          // name gives the pair one stop, Inactive reachable only by arrow keys)
          <label key={value} className="flex items-center gap-2 cursor-pointer text-xs font-medium text-gray-700">
            <input type="radio" value={value} checked={form.Status === value}
              onChange={() => setForm((prev) => ({ ...prev, Status: value }))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setForm((prev) => ({ ...prev, Status: value })); } }}
              className="accent-blue-600 w-4 h-4" />
            {label}
          </label>
        ))}
      </div>

      {/* Description */}
      <div className="mb-7">
        <Field label="Description" required error={errorFor("Description")}>
          <textarea rows={3} value={form.Description} maxLength={500}
            onChange={(e) => setField("Description", e.target.value)} onBlur={() => touch("Description")}
            placeholder="Describe the cruise — highlights, what makes it special…"
            className={`${inputCls(errorFor("Description"))} resize-none leading-relaxed`} />
        </Field>
        <p className={`text-xs mt-1 text-right ${form.Description.length > 480 ? "text-orange-500" : "text-gray-400"}`}>
          {form.Description.length}/500
        </p>
      </div>

      {/* Cabins (each cabin type carries its own amenities) */}
      <div className="flex justify-between items-center mb-3">
        <h3 className="text-base font-bold text-[#141414]">Cabins</h3>
        <button type="button" onClick={addCabin} disabled={cabins.length >= MAX_CABIN_TYPES}
          className="flex items-center gap-1.5 border border-[#2563EB] text-[#2563EB] hover:bg-blue-50 disabled:opacity-50 text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer">
          <Plus size={14} /> Add Cabin Type
        </button>
      </div>
      {errorFor("section:cabins") && (
        <p className="text-red-500 text-xs mb-2" data-error="true">{errorFor("section:cabins")}</p>
      )}
      {cabins.map((cabin) => {
        const multiple = cabins.length > 1;
        const path = (field) => `cabin:${cabin.key}:${field}`;
        const err = (field) => errorFor(path(field));
        return (
          <div key={cabin.key} className={multiple ? "mb-5 border border-gray-200 rounded-xl p-4" : "mb-7"}>
            {multiple && (
              <div className="flex justify-end mb-2">
                <RemoveLink label="Remove Cabin" onClick={() => removeCabin(cabin.key)} />
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 mb-6">
              <Field label="Cabin Type" required error={err("cabin_type")}>
                <input value={cabin.cabin_type} onChange={(e) => setCabinField(cabin.key, "cabin_type", e.target.value)}
                  onBlur={() => touch(path("cabin_type"))}
                  placeholder="e.g. Deluxe Suite" maxLength={NAME_INPUT_MAX} autoComplete="off" className={inputCls(err("cabin_type"))} />
              </Field>
              <Field label="Deck Type" required error={err("deck")} hint="e.g. Lower Deck, Main Deck or Upper Deck">
                <input value={cabin.deck} onChange={(e) => setCabinField(cabin.key, "deck", e.target.value)}
                  onBlur={() => touch(path("deck"))}
                  placeholder="Enter value" maxLength={NAME_INPUT_MAX} autoComplete="off" className={inputCls(err("deck"))} />
              </Field>
              <Field label="Seat Capacity" required error={err("seat_capacity")} hint="How many cabins of this type the ship has">
                <input type="number" min={1} max={MAX_SEATS_PER_CABIN} step={1} value={cabin.seat_capacity}
                  onChange={(e) => setCabinField(cabin.key, "seat_capacity", e.target.value)}
                  onBlur={() => touch(path("seat_capacity"))}
                  placeholder="Enter value" className={inputCls(err("seat_capacity"))} />
              </Field>
              <Field label="Price" required error={err("price")} hint="Per person, in USD">
                <input type="number" min={1} max={999999} step="any" value={cabin.price}
                  onChange={(e) => setCabinField(cabin.key, "price", e.target.value)}
                  onBlur={() => touch(path("price"))}
                  placeholder="Enter value" className={inputCls(err("price"))} />
              </Field>
            </div>
            <div className="mb-6">
              <Field label="Cabin Description (optional)" error={err("description")}>
                <textarea rows={3} value={cabin.description} maxLength={CABIN_DESCRIPTION_MAX + 50}
                  onChange={(e) => setCabinField(cabin.key, "description", e.target.value)}
                  onBlur={() => touch(path("description"))}
                  placeholder="What makes this cabin special — bed, view, space…"
                  className={`${inputCls(err("description"))} resize-none leading-relaxed`} />
              </Field>
              <p className={`text-xs mt-1 text-right ${
                cabin.description.length > CABIN_DESCRIPTION_MAX ? "text-red-500 font-semibold"
                  : cabin.description.length > CABIN_DESCRIPTION_MAX - 20 ? "text-orange-500" : "text-gray-400"
              }`}>
                {cabin.description.length}/{CABIN_DESCRIPTION_MAX}
              </p>
            </div>
            <AmenitiesPicker
              options={options.amenities}
              selected={cabin.amenities}
              onChange={(next) => setCabinField(cabin.key, "amenities", next)}
              onAdd={addAmenity}
              error={err("amenities")}
              required
            />
            <div className="mt-6">
              <AmenitiesPicker
                // "Deluxe Suite View / Location" once the cabin has a name
                title={`${cabin.cabin_type.replace(/\s+/g, " ").trim() || "Cabin"} Cabin View / Location`}
                required
                noun="view / location"
                listName="views / locations"
                placeholder="Search or add a view / location"
                emptyText="No views / locations match your search."
                max={MAX_VIEW_LOCATIONS}
                inputMax={VIEW_LOCATION_MAX}
                checkName={viewLocationNameError}
                // A new one is kept with this cruise's cabin, and offered on every
                // cruise after it's saved
                onAdd={async (name) => name.replace(/\s+/g, " ").trim()}
                addedNote={(name) => `"${name}" was added — it's saved with this cruise.`}
                options={options.viewLocations}
                selected={cabin.view_locations}
                onChange={(next) => setCabinField(cabin.key, "view_locations", next)}
                error={err("view_locations")}
              />
            </div>
          </div>
        );
      })}

      {/* Upload Image */}
      <div className="mb-6">
        <label className="block text-xs font-semibold text-gray-700 mb-2">Upload Image<RequiredMark /></label>
        <div className="bg-[#F3F4F6] rounded-2xl p-4 flex flex-wrap items-center gap-3">
          {Array.from({ length: MAX_IMAGES }).map((_, i) => {
            const item = previews[i];
            return (
              <div key={i} className="w-16 h-16 rounded-xl border border-gray-300 bg-white relative flex items-center justify-center overflow-hidden text-gray-400">
                {item ? (
                  <>
                    <img src={item.preview} alt="" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => removeImage(item)} aria-label="Remove image"
                      className="absolute top-0.5 right-0.5 bg-red-500 text-white rounded-full p-0.5 cursor-pointer">
                      <X size={10} />
                    </button>
                  </>
                ) : (
                  <ImageIcon size={26} strokeWidth={1.5} />
                )}
              </div>
            );
          })}
          {/* A real button, so Tab always stops on it (Enter / Space opens the
              file picker); the file input itself stays hidden */}
          <button type="button" onClick={() => imageInputRef.current?.click()} disabled={previews.length >= MAX_IMAGES}
            aria-label="Add more images"
            className={`text-left text-xs font-semibold leading-tight px-2 py-1 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              previews.length >= MAX_IMAGES ? "text-gray-400 cursor-not-allowed" : "text-gray-700 hover:text-[#2563EB] cursor-pointer"
            }`}>
            Add More<br />Images+
          </button>
          <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" tabIndex={-1}
            disabled={previews.length >= MAX_IMAGES} onChange={handleUpload} />
        </div>
        {(imageError || noImageError) && <p className="text-red-500 text-xs mt-1.5" data-error="true">{imageError || noImageError}</p>}
      </div>

      {apiError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg" role="alert">{apiError}</div>
      )}

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
        <button type="button" onClick={onClose}
          className="border border-gray-400 text-[#141414] font-semibold text-sm px-8 py-2.5 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer">
          Cancel
        </button>
        <button type="button" onClick={() => submit()} disabled={submitting}
          className={`text-white font-semibold text-sm px-8 py-2.5 rounded-lg transition-colors ${
            submitting ? "bg-blue-400 cursor-not-allowed" : "bg-[#2563EB] hover:bg-blue-700 cursor-pointer"
          }`}>
          {submitLabel}
        </button>
      </div>

      {/* Escape closes just this step — not the whole Add Cruise form behind it */}
      <div onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        setCommissionOpen(false);
      }}>
        <AddCommission
          isOpen={commissionOpen}
          onClose={() => setCommissionOpen(false)}
          lockedPartnerId={form.partner}
          lockedPartnerName={partners.list.find((p) => p.value === form.partner)?.label || "Partner"}
          lockedCruiseName={form.cruiseName.trim()}
          onCommissionData={(commission) => {
            setCommissionOpen(false);
            submit(commission);
          }}
        />
      </div>
    </div>
  );
}

/**
 * Add / Edit Cruise — one form for both sides:
 *   mode="admin"   saves straight to the listings (POST/PATCH /admin/cruises)
 *   mode="partner" submits an add / edit request for the admin to review
 *
 * onSaved (admin) / onRequestSubmitted (partner) fire after a successful save.
 */
export default function CruiseModal({
  open,
  setOpen,
  editData,
  setOpenSuccessModal,
  mode = "admin",
  onSaved,
  onRequestSubmitted,
}) {
  const close = () => setOpen(false);

  const handleDone = () => {
    setOpen(false);
    if (mode === "partner") {
      onRequestSubmitted?.();
      return;
    }
    setOpenSuccessModal?.(true);
    onSaved?.();
  };

  return (
    <Dialog open={open} onClose={close} className="relative z-50">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="bg-white w-full max-w-4xl rounded-3xl p-6 sm:p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto">
          {open && (
            <CruiseForm
              key={editData?.id ?? "new"}
              editData={editData}
              mode={mode}
              onClose={close}
              onDone={handleDone}
            />
          )}
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
