// Cruise itinerary helpers shared by the Add/Edit Cruise form and the partner
// request views. An itinerary is a list of stops in sailing order:
//   [{ port, description, programs: [string] }]
// Port 1 is the departure port and the last port the destination port (with a
// single port, the cruise departs from and ends at that port). Mirrors
// app/services/cruise_form_service.py.

/** "Port 1 (Departure Port)" … "Port N (Destination Port)". */
export function portLabel(index, total) {
  if (total <= 1) return "Port 1 (Departure & Destination Port)";
  if (index === 0) return "Port 1 (Departure Port)";
  if (index === total - 1) return `Port ${index + 1} (Destination Port)`;
  return `Port ${index + 1}`;
}

/** Programmes arrive as a list, or as one comma / ">" separated string (older data). */
export function splitPrograms(value) {
  return (Array.isArray(value) ? value : String(value || "").split(/[,;\n>]/))
    .map((p) => String(p || "").trim())
    .filter(Boolean);
}

/**
 * Any stored itinerary → stops. Older cruises and requests saved "legs"
 * ({start_port, start_programs, dest_port, dest_programs}); the hand-over port
 * they repeat (leg 1's destination = leg 2's start) becomes one stop.
 */
export function toStops(itinerary) {
  const stops = [];
  for (const item of Array.isArray(itinerary) ? itinerary : []) {
    if (!item || typeof item !== "object") continue;
    if ("start_port" in item || "dest_port" in item) {
      for (const [port, programs] of [[item.start_port, item.start_programs], [item.dest_port, item.dest_programs]]) {
        const name = String(port || "").trim();
        const list = splitPrograms(programs);
        if (!name && list.length === 0) continue;
        const last = stops[stops.length - 1];
        if (last && name && last.port.toLowerCase() === name.toLowerCase()) {
          list.forEach((p) => {
            if (!last.programs.some((q) => q.toLowerCase() === p.toLowerCase())) last.programs.push(p);
          });
          continue;
        }
        stops.push({ port: name, description: "", programs: list });
      }
      continue;
    }
    stops.push({
      port: String(item.port || "").trim(),
      description: String(item.description || "").trim(),
      programs: splitPrograms(item.programs),
    });
  }
  return stops.filter((s) => s.port);
}

/** Programmes the way travelers see them: "Programme 1 > Programme 2 > …". */
export const programTrail = (programs) => splitPrograms(programs).join(" > ");

/** "Luxor → Edfu → Aswan" */
export const routeText = (stops) => stops.map((s) => s.port).join(" → ");
