import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchAvailability, holdUnit, releaseAllHolds, releaseHold, saveSeatSelection,
} from "../utils/cabinInventory";

const POLL_MS = 15000;

/**
 * Live seat inventory for one cruise + the traveler's cabin picks.
 *
 * The object it returns is the `inventory` prop of ShipSeatMap / ShipSeatMap3D:
 *   availability  { cabins: [...] }      every unit with its live status
 *   holds         the cabins this traveler currently has on hold
 *   select(cabin) pick an available cabin, or un-pick one of yours
 *   release(id) / releaseAll()
 *   selectedCount / requiredCount / isComplete
 *   remaining     ms until the picks lapse (null when nothing is held)
 *   hasInventory  false for cruises without a seat map — callers skip the picker
 *
 * One booking = one cabin type: picking a cabin of another type swaps the
 * selection over to that type, so the price shown always matches the cabins.
 */
export function useMultiInventoryHold({ cruiseId, requiredCount = 1, enabled = true }) {
  const active = Boolean(enabled && cruiseId);
  // Tagged with the cruise it was loaded for, so switching cruises never
  // flashes the previous cruise's map.
  const [loaded, setLoaded] = useState({ cruiseId: null, data: null });
  const [error, setError] = useState("");
  const [busyUnitId, setBusyUnitId] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  // Server clock minus ours, so the countdown is right even if this device's clock is off
  const skewRef = useRef(0);

  const availability = active && loaded.cruiseId === cruiseId ? loaded.data : null;

  const refresh = useCallback(async () => {
    if (!active) return null;
    try {
      const data = await fetchAvailability(cruiseId);
      if (data.server_time) skewRef.current = new Date(data.server_time).getTime() - Date.now();
      setLoaded({ cruiseId, data });
      return data;
    } catch (err) {
      if (err.status === 404) {
        setLoaded({ cruiseId, data: { cabins: [] } });   // not bookable → no seat map
      } else {
        setError(err.message || "Unable to load the seat map.");
      }
      return null;
    }
  }, [active, cruiseId]);

  useEffect(() => {
    if (!active) return undefined;
    refresh();
    // Other travelers' picks and bookings show up without a manual reload
    const poll = setInterval(refresh, POLL_MS);
    return () => clearInterval(poll);
  }, [active, refresh]);

  const holds = useMemo(
    () => (availability?.cabins || [])
      .filter((c) => c.held_by_current_requester)
      .map((c) => ({
        hold_id: c.hold_id,
        inventory_unit_id: c.inventory_unit_id,
        cabin_id: c.cabin_id,
        cabin_code: c.cabin_code,
        cabin_type: c.cabin_type,
        view_type: c.view_type,
        deck: c.deck,
        price: c.price,
        expires_at: c.hold_expires_at,
      })),
    [availability]
  );

  // Whoever creates the booking reads the picks from sessionStorage
  useEffect(() => {
    if (availability) saveSeatSelection(cruiseId, holds);
  }, [availability, cruiseId, holds]);

  const expiresAt = useMemo(() => {
    const times = holds.map((h) => new Date(h.expires_at).getTime()).filter((t) => !Number.isNaN(t));
    return times.length ? Math.min(...times) : null;
  }, [holds]);

  useEffect(() => {
    if (!expiresAt) return undefined;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [expiresAt]);

  const remaining = expiresAt ? Math.max(0, expiresAt - (now + skewRef.current)) : null;

  // The hold clock ran out — reload so the map shows those cabins as free again
  const lapsed = remaining === 0;
  useEffect(() => {
    if (lapsed) refresh();
  }, [lapsed, refresh]);

  const release = useCallback(async (holdId) => {
    const target = holdId ?? holds[0]?.hold_id;
    if (!target) return;
    try { await releaseHold(target); } finally { await refresh(); }
  }, [holds, refresh]);

  const releaseAll = useCallback(async () => {
    if (!cruiseId) return;
    try { await releaseAllHolds(cruiseId); } finally { await refresh(); }
  }, [cruiseId, refresh]);

  const select = useCallback(async (cabin) => {
    if (!cruiseId || busyUnitId !== null) return null;
    setError("");
    setBusyUnitId(cabin.inventory_unit_id);
    try {
      if (cabin.held_by_current_requester) {
        await releaseHold(cabin.hold_id);
        await refresh();
        return { action: "released", cabin };
      }
      const otherType = holds.length > 0 && holds[0].cabin_id !== cabin.cabin_id;
      if (otherType) {
        await releaseAllHolds(cruiseId);
      } else if (holds.length >= requiredCount) {
        if (requiredCount !== 1) {
          setError(`You have already selected ${requiredCount} cabins. Deselect one to choose a different cabin.`);
          return null;
        }
        await releaseHold(holds[0].hold_id);   // single traveler: a new pick replaces the old one
      }
      const hold = await holdUnit(cruiseId, cabin.inventory_unit_id);
      await refresh();
      return { action: "held", hold, switchedType: otherType };
    } catch (err) {
      setError(err.message || "Unable to select this cabin.");
      await refresh();
      if (err.status === 401) throw err;
      return null;
    } finally {
      setBusyUnitId(null);
    }
  }, [busyUnitId, cruiseId, holds, refresh, requiredCount]);

  const cabins = availability?.cabins || [];
  return {
    availability,
    loading: active && availability === null && !error,
    error,
    busyUnitId,
    holds,
    hold: holds[0] || null,
    selectedCount: holds.length,
    requiredCount,
    isComplete: holds.length === requiredCount,
    remaining,
    hasInventory: cabins.length > 0,
    select,
    release,
    releaseAll,
    refresh,
  };
}
