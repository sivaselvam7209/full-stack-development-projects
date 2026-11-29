# iCruise Distribution API — guide for agency developers

The Distribution API lets a B2B distribution agency sell iCruise cruises on its own
website: list the cruises iCruise shared with the agency, show their details and live
cabin availability, block (hold) cabins while a customer books, create the booking,
confirm it once the agency has the customer's money, and cancel it.

Cabins are shared with the iCruise website in real time. A cabin your agency holds or
books is taken for everyone; a cabin someone else holds or books is taken for you.

---

## 1. Setup

| What | Where |
|---|---|
| Base URL | `http://YOUR_SERVER_IP/api/distribution` (AWS) — local dev: `http://localhost:8000/api/distribution` |
| Agency ID | iCruise admin → **Agency Management** → your agency card (e.g. `AG-567502`) |
| API key | Shown **once** when the agency is created or **Rotate API Key** is pressed (`sk_live_…`) |
| Which cruises | iCruise admin → **Listings** → share icon on a cruise → tick your agency |

A key only works on the iCruise server that created it (a key from AWS won't work on a
local server, and the other way round). **Rotate API Key** stops the old key at once.

Example `.env` for the agency backend:

```env
ICRUISE_API_URL=http://YOUR_SERVER_IP/api/distribution
AGENCY_ID=AG-567502
AGENCY_API_KEY=sk_live_...        # keep secret — server side only, never in the browser
```

## 2. Authentication

Send on **every** request:

```http
X-Agency-Id: AG-567502
X-API-Key: sk_live_...
```

`Authorization: Bearer sk_live_...` also works instead of `X-API-Key`. `X-Agency-Id` is
optional, but when it is sent it must match the key.

| Response | Meaning |
|---|---|
| `401 Missing agency API key` | No key sent |
| `401 Invalid agency credentials` | Wrong / old (rotated) key, key from another server, or `X-Agency-Id` doesn't match |
| `403 This agency is disabled` | The admin disabled the agency |

Check your setup with `GET /me`.

## 3. Endpoints

| Method | Path | What it does |
|---|---|---|
| GET | `/me` | Your agency (ID, name, status, commission rate) |
| GET | `/cruises` | Cruises shared with your agency (active only) |
| GET | `/cruises/{cruise_id}` | Full details: cabins, itinerary, amenities, images, sailing dates, prices |
| GET | `/cruises/{cruise_id}/availability?hold_token=…` | Every cabin and its live status |
| POST | `/holds` | Hold (block) a cabin for 15 minutes |
| DELETE | `/holds/{hold_id}?hold_token=…` | Release one hold |
| POST | `/holds/release-all` | Release all of a customer's holds on a cruise |
| POST | `/quote` | Price a booking before making it |
| POST | `/bookings` | Create a booking (pending, or confirmed straight away) |
| GET | `/bookings?status=&limit=&offset=` | Your bookings |
| GET | `/bookings/{reference}` | One booking with travelers, cabins and e-ticket |
| POST | `/bookings/{reference}/confirm` | Confirm (you have the customer's money) |
| POST | `/bookings/{reference}/cancel` | Cancel |

A cruise that isn't shared with your agency (or is inactive / deleted) answers
`404 Cruise not found or not shared with your agency`.

## 4. Booking flow

```
GET  /cruises                         list
GET  /cruises/15                      details page
GET  /cruises/15/availability         seat map (poll every ~10 s while it's open)
POST /holds          × passengers     customer picks cabins (15-min hold, renewed on each pick)
POST /quote                           show the price
POST /bookings                        → status "pending", cabins held for 45 min
     … take the customer's payment …
POST /bookings/AGY-XXXX/confirm       → status "confirmed", cabins booked, e-ticket issued
```

You can also send `"confirm": true` in `POST /bookings` to book and confirm in one call.

### Hold tokens

Give each customer session its own token: 16–64 characters, `A–Z a–z 0–9 _ -` (a UUID
without dashes works). Send the same token for that customer's availability, holds and
booking. Tokens are private to your agency — nobody else can see or release your holds.

`held_by_current_requester: true` in the availability means "held with this token".

### Prices

iCruise works out every price; the API never takes a price from you.

- per passenger = `base_price` (with today's price override) **+** that passenger's cabin price
- discount = the cruise's active discount, off the subtotal
- tax = 8 % of the discounted subtotal
- your commission = your agency's commission rate × total (fixed when you confirm)

`POST /quote` and `POST /bookings` use exactly the same rule, so the quote is what the
booking costs.

## 5. Requests and responses

### GET /cruises/{cruise_id}/availability

```json
{
  "cruise_id": 15, "hold_seconds": 900, "server_time": "2026-10-05T06:17:46+00:00",
  "summary": {"total": 6, "available": 4, "held": 1, "booked": 1},
  "cabins": [
    {"inventory_unit_id": 101, "cabin_code": "SUI-001", "cabin_type": "Suite", "view_type": "suite",
     "deck_name": "Upper Deck", "price": 400.0, "amenities": ["Wi-Fi"],
     "status": "available", "held_by_current_requester": false, "hold_id": null, "hold_expires_at": null}
  ]
}
```

`status` is `available`, `held` or `booked`.

### POST /holds

```json
{"cruise_id": 15, "inventory_unit_id": 101, "hold_token": "a1b2c3d4e5f6a7b8c9d0"}
```
```json
{"hold_id": 1, "inventory_unit_id": 101, "cabin_code": "SUI-001", "cabin_type": "Suite",
 "price": 400.0, "expires_at": "2026-10-05T06:32:46+00:00", "hold_seconds": 900}
```

`409` = someone else just took that cabin. All of a customer's holds share one 15-minute
clock, restarted by each new hold. Up to 15 cabins per customer.

### POST /quote

```json
{"cruise_id": 15, "passengers": 2, "cabin_unit_ids": [101, 102]}
```
(or `"cabin_type": "Suite"` instead of cabin ids)

```json
{"cruise_id": 15, "cruise_name": "Nile Majesty", "currency": "USD", "passengers": 2,
 "base_price_per_person": 1000.0, "cabin_prices": [400.0, 400.0], "subtotal": 2800.0,
 "discount_type": null, "discount_value": 0.0, "discount": 0.0, "tax_rate": 0.08, "tax": 224.0,
 "total": 3024.0, "agency_commission_pct": 10.0, "agency_commission": 302.4}
```

### POST /bookings

```json
{
  "cruise_id": 15,
  "passengers": 2,
  "travelers": [
    {"first_name": "Omar", "last_name": "Hassan", "age": "40", "gender": "Male",
     "passport_id_no": "A1234567", "email": "omar@mail.com", "phone": "+201000000001"},
    {"first_name": "Lina", "last_name": "Hassan", "age": "12", "gender": "Female", "passport_id_no": "A7654321"}
  ],
  "hold_token": "a1b2c3d4e5f6a7b8c9d0",
  "cabin_unit_ids": [101, 102],
  "travel_date": "2026-12-01",
  "agency_reference": "RS-1001",
  "special_requests": "Adjacent cabins please",
  "locale": "en",
  "confirm": false,
  "notify_traveler": true
}
```

- `travelers`: one entry per passenger; the first is the lead traveler and needs an `email`.
  Age under 18 is stored as a child.
- `cabin_unit_ids` + `hold_token`: the cabins this customer held. Passengers without one get
  a free cabin of `cabin_type` (or of the first held cabin's type; with neither, the cheapest).
- `travel_date`: only for a cruise without sailing dates. A cruise with sailing dates is always
  booked on its sailing on sale — the `sailing_start_date` / `sailing_end_date` in the cruise list
  and details (the next sailing to set sail; once it sets sail, the one after it). A cruise with no
  sailing left can't be booked (`400`).
- `agency_reference`: your own booking number (must be unique among your live bookings).
- `notify_traveler`: email the lead traveler the iCruise confirmation when it's confirmed.

Response `201`:

```json
{
  "booking_reference": "AGY-393A7847", "agency_reference": "RS-1001", "status": "pending",
  "cruise_id": 15, "cruise_name": "Nile Majesty", "travel_date": "2026-12-01", "passengers": 2,
  "cabin_type": "Suite", "cabin_codes": ["SUI-001", "SUI-002"], "lead_traveler": "Omar Hassan",
  "total_amount": 3024.0, "currency": "USD", "booked_on": "2026-10-05",
  "confirm_before": "2026-10-05T07:02:47+00:00",
  "discount": 0.0, "tax": 224.0, "agency_commission_pct": null, "agency_commission_amount": null,
  "contact": {"email": "omar@mail.com", "phone": "+201000000001"},
  "travelers": [{"full_name": "Omar Hassan", "passenger_type": "Adult", "is_primary": true, "...": "..."}],
  "eticket": null
}
```

`confirm_before` — the cabins stay held for this booking until then (45 minutes). Confirm
before it, or the cabins may be sold to someone else.

### POST /bookings/{reference}/confirm

Body optional: `{"notify_traveler": true}`. Returns the booking with `"status": "confirmed"`,
`agency_commission_pct` / `agency_commission_amount`, and the e-ticket:

```json
"eticket": {"ticket_id": "ET-5F218E54", "qr_code_url": "/api/media/etickets/ET-5F218E54_qr.png", "pdf_url": null}
```

Confirming twice is harmless. `409` = the 45 minutes ran out and the cabins were sold —
cancel the booking and book again.

### POST /bookings/{reference}/cancel

Body optional: `{"reason": "Customer ill"}`.

- **Pending** booking → `"status": "cancelled"`, its cabins go back on sale at once.
- **Confirmed** booking → `"status": "cancel_requested"` with the refund worked out by
  iCruise's cancellation policy; the iCruise admin approves it and settles it with your agency.

```json
{"booking_reference": "AGY-393A7847", "status": "cancel_requested",
 "refund": {"refund_reference": "REF20260001", "refund_amount": 756.0, "cancellation_fee": 756.0, "refund_status": "Processing"}}
```

## 6. Errors

All errors are JSON: `{"detail": "…"}`.

| Code | When |
|---|---|
| 400 | Bad input (hold token format, a cabin from another cruise, more cabins than passengers, already cancelled) |
| 401 / 403 | Credentials (see §2) |
| 404 | Cruise not shared / not active, or booking not yours |
| 409 | Cabin just taken, duplicate `agency_reference`, or cabins sold before confirm |
| 422 | Missing / invalid fields (e.g. `travelers` count ≠ `passengers`, no lead email) |

## 7. Security

- Call the API from your **backend** only; never put the API key in browser code.
- If the key may have leaked (shared screen, chat, commit), ask iCruise to **Rotate API Key**
  and update your `.env`.
