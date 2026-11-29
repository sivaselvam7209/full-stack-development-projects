# sea_ports.json

Ports used to check that a cruise's starting point / destination is a city or
town with a port (`app/services/port_route_service.py`, `city_port_status`).
Each entry is `[latitude, longitude, "Name", "country code"]`.

Built once from:

- **Natural Earth** 10m ports — public domain (naturalearthdata.com). All kept.
- **UN/LOCODE** (UNECE) — locations with the port function and coordinates,
  via github.com/datasets/un-locode (ODC Public Domain Dedication).
- **sea-ports** — github.com/marchah/sea-ports, MIT licence,
  © 2015 marchah.

UN/LOCODE and sea-ports also list inland container depots as "ports", so
entries from those two were kept only within 25 km of a coastline (Natural
Earth 10m coastline). Egypt's Nile and Red Sea cruise towns are built into
`STATIC_PORTS` in the same service and count as ports too.
