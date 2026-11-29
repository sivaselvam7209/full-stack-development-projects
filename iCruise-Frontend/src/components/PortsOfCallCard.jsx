import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { arDest } from "../utils/arMaps";
import { useArList } from "../utils/liveTranslate";
import portsImg from "../assets/ports-img.png";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION = "&copy; OpenStreetMap contributors";

const hasArabic = (s) => /[؀-ۿ]/.test(s || "");

/* ── Route map (Leaflet + OpenStreetMap), loaded lazily ────────────────────── */
function RouteMap({ points }) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const located = points.filter((p) => p.lat != null && p.lng != null);
    if (!elRef.current || located.length === 0) return undefined;

    (async () => {
      try {
        const [{ default: L }] = await Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]);
        if (cancelled || !elRef.current) return;

        const map = L.map(elRef.current, { scrollWheelZoom: false, attributionControl: true });
        mapRef.current = map;
        L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 18 }).addTo(map);

        const latlngs = located.map((p) => [p.lat, p.lng]);
        if (latlngs.length > 1) {
          L.polyline(latlngs, { color: "#2563EB", weight: 3, opacity: 0.85, dashArray: "6 6" }).addTo(map);
        }
        located.forEach((p, i) => {
          const isFirst = i === 0;
          const isLast = i === located.length - 1 && located.length > 1;
          // circleMarker needs no image assets (Leaflet's default pin images break under bundlers)
          L.circleMarker([p.lat, p.lng], {
            radius: isFirst || isLast ? 7 : 5,
            color: "#fff",
            weight: 2,
            fillColor: isLast ? "#15803D" : "#2563EB",
            fillOpacity: 1,
          }).addTo(map).bindTooltip(p.label || p.name, { direction: "top", offset: [0, -6] });
        });

        if (latlngs.length === 1) map.setView(latlngs[0], 9);
        else map.fitBounds(L.latLngBounds(latlngs), { padding: [18, 18] });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [points]);

  if (failed) return null;
  // `isolate` keeps Leaflet's internal z-indexes (panes/controls up to 1000)
  // from painting over page headers and modals.
  return <div ref={elRef} className="relative isolate w-full h-48 rounded-lg overflow-hidden border border-gray-200" />;
}

/**
 * "Ports of Call" sidebar card for the cruise details page.
 * cruise: GET /traveler/cruises/{id} payload (ports, ports_ar, itinerary).
 * Route coordinates / distances come from GET /traveler/cruises/{id}/route.
 */
export default function PortsOfCallCard({ cruise }) {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  // Ports: the cruise's own list; fall back to the itinerary stops
  const ports = Array.isArray(cruise?.ports) && cruise.ports.length
    ? cruise.ports
    : (Array.isArray(cruise?.itinerary) ? cruise.itinerary.map((s) => s.title).filter(Boolean) : []);

  // Arabic names: stored list when it lines up and is really Arabic, else live translation
  const storedAr = Array.isArray(cruise?.ports_ar) && cruise.ports_ar.length === ports.length ? cruise.ports_ar : [];
  const liveAr = useArList(ports, isAr, arDest);
  const displayName = (p, i) =>
    !isAr ? p : (hasArabic(storedAr[i]) ? storedAr[i] : (liveAr[i] || p));

  const [route, setRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);

  useEffect(() => {
    if (!cruise?.id || ports.length === 0) { setRoute(null); return undefined; }
    let cancelled = false;
    setRouteLoading(true);
    fetch(`${BASE}/traveler/cruises/${cruise.id}/route`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setRoute(d); })
      .catch(() => { if (!cancelled) setRoute(null); })
      .finally(() => { if (!cancelled) setRouteLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cruise?.id, ports.join("|")]);

  // Stable map input — the map only re-draws when the route or display names change
  const namesKey = ports.map((p, i) => displayName(p, i)).join("|");
  const mapPoints = useMemo(
    () => (route?.ports || []).map((p, i) => ({ ...p, label: namesKey.split("|")[i] || p.name })),
    [route, namesKey]
  );

  if (ports.length === 0) return null;

  // Day label per stop: departure, day N (from the itinerary when it lines up), final destination
  const itineraryDays = Array.isArray(cruise?.itinerary) && cruise.itinerary.length === ports.length
    ? cruise.itinerary.map((s) => s.day)
    : null;
  const stopLabel = (i) => {
    if (i === 0) return isAr ? "المغادرة" : "Departure";
    if (i === ports.length - 1) return isAr ? "الوجهة النهائية" : "Final Destination";
    const day = itineraryDays?.[i] ?? i + 1;
    return isAr ? `اليوم ${day}` : `Day ${day}`;
  };

  const hasMap = mapPoints.some((p) => p.lat != null && p.lng != null);
  const totalKm = route?.total_km;

  return (
    <div className="bg-[#EEF4FB] rounded-xl p-6" dir={isAr ? "rtl" : "ltr"}>
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-lg bg-[#E0EAF7] flex items-center justify-center shrink-0">
          <img src={portsImg} alt="" className="w-4 h-4 object-contain" />
        </div>
        <div>
          <h4 className="text-xl font-semibold text-[#292D34]">{isAr ? "موانئ الرحلة" : "Ports of Call"}</h4>
          <p className="text-sm text-[#696C6C]">
            {isAr ? `${ports.length} موانئ مشمولة` : `${ports.length} Port${ports.length === 1 ? "" : "s"} Covered`}
          </p>
        </div>
      </div>

      {/* Timeline */}
      <div className="relative">
        {ports.length > 1 && (
          <div className={`absolute top-2 bottom-2 w-[2px] bg-[#2563EB] ${isAr ? "right-[9px]" : "left-[9px]"}`} />
        )}
        <div className="flex flex-col gap-5">
          {ports.map((p, i) => {
            const isFirst = i === 0;
            const isLast = i === ports.length - 1 && ports.length > 1;
            const leg = i > 0 ? route?.legs?.[i - 1] : null;
            return (
              <div key={`${p}-${i}`} className="flex items-start gap-4 relative">
                <div className="relative z-10 shrink-0">
                  {isLast ? (
                    <div className="w-5 h-5 rounded-full bg-green-700 flex items-center justify-center">
                      <div className="w-2 h-2 bg-white rounded-full" />
                    </div>
                  ) : isFirst ? (
                    <div className="w-5 h-5 rounded-full bg-[#2563EB]" />
                  ) : (
                    <div className="w-5 h-5 rounded-full border-2 border-[#60A5FA] bg-white" />
                  )}
                </div>
                <div className="min-w-0">
                  <h5 className={`font-semibold leading-tight ${isFirst || isLast ? "text-[#2563EB]" : "text-gray-800"}`}>
                    {displayName(p, i)}
                  </h5>
                  <p className="text-sm text-[#292D34]">
                    {stopLabel(i)}
                    {leg?.km != null && (
                      <span className="text-xs text-gray-500"> · {isAr ? `≈ ${Math.round(leg.km)} كم` : `≈ ${Math.round(leg.km)} km`}</span>
                    )}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Total route */}
      {ports.length > 1 && (
        <div className="mt-5 bg-white/70 rounded-lg px-4 py-2 flex justify-between items-center gap-2 text-sm">
          <span className="text-gray-500">{isAr ? "إجمالي المسار:" : "Total route:"}</span>
          <span className="font-medium text-right">
            {routeLoading
              ? (isAr ? "جارٍ الحساب…" : "Calculating…")
              : totalKm != null
                ? (isAr ? `≈ ${totalKm.toLocaleString()} كم تقريبًا` : `≈ ${totalKm.toLocaleString()} km (approx.)`)
                : "—"}
          </span>
        </div>
      )}

      {/* Route map */}
      {hasMap && (
        <div className="mt-4 space-y-2">
          <RouteMap points={mapPoints} />
          {route?.maps_url && (
            <a
              href={route.maps_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
            >
              {isAr ? "فتح في خرائط Google" : "Open in Google Maps"} ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}
