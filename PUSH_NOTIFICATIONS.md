# Traveler Push Notifications — Design Reference

Web Push (browser/OS-level push, not in-app toasts) for travelers. The
backend decides who is told what (below); the frontend's `public/sw.js` shows
the notification and opens its link, and `EnableNotificationsPrompt` (traveler
dashboard + explore page) asks for permission and registers the browser. See
"Requirements" at the bottom — push only works over HTTPS.

## Tables

### `push_subscriptions`
One row per browser/device a traveler granted Notification permission on.

| column | type | notes |
|---|---|---|
| user_id | FK → users.id (CASCADE) | |
| endpoint | text, unique | the browser's push service URL |
| p256dh, auth | string | encryption key + secret from the browser's subscription |
| user_agent | string, nullable | "Chrome on Windows" etc. — display only |
| is_active | boolean | flipped false when the push service reports the endpoint is gone (404/410) |
| last_seen_at | timestamp | |

### `push_notifications`
One row per **(traveler, event)** — not per device. A traveler with 3 devices
still gets one row; delivery fans out to every active subscription for that
`user_id` at send time. Doubles as in-app notification history and as the
dedup ledger every trigger checks before sending.

| column | type | notes |
|---|---|---|
| user_id | FK → users.id (CASCADE) | |
| type | string | `departure_reminder` \| `booking_confirmed` \| `booking_cancelled` \| `refund_completed` \| `new_cruise` \| `support_ticket_resolved` \| `price_update` \| `password_expiry` |
| title, body | string | |
| icon_url, url | string, nullable | image + deep link for the OS notification |
| reference | string, nullable | booking ref / cruise id / ticket id — human-readable trace |
| booking_id | FK → bookings.id (SET NULL) | nullable |
| cruise_id | FK → cruises.id (SET NULL) | nullable |
| support_ticket_id | FK → support_tickets.id (SET NULL) | nullable |
| is_read | boolean | for an in-app bell, if one is ever built on `GET /push/history` |
| delivery_status | string | `sent` / `no_subscription` / `failed` |

### `cruise_search_events`
One row per **(user, cruise)** — "this traveler is interested in this
cruise." Exists only to target rule 6 (price/discount pushes) at people who
actually looked, never a broadcast. Unique on `(user_id, cruise_id)`; a
repeat search just bumps `searched_at`.

| column | type | notes |
|---|---|---|
| user_id | FK → users.id (CASCADE) | |
| cruise_id | FK → cruises.id (CASCADE) | |
| source | string, nullable | `search` \| `seshat` |
| searched_at | timestamp | |

### New columns on existing tables (dedup guards, not new tables)
- `bookings.last_departure_reminder_at` — when rule 1 last fired for this booking
- `price_overrides.notified_at` — when rule 6 last fired for this override's current period
- `cruise_discount.notified_at` — same, for discounts

## The 7 rules → trigger points

| # | Rule | Where it fires | Dedup |
|---|---|---|---|
| 1 | Departure reminder, every 8h in the last 2 days | `_run_departure_reminder_check` (main.py, every 30 min) | `last_departure_reminder_at` (8h spacing) |
| 2 | Cancellation requested / refund completed / refund rejected | `notify_refund_event(...)` in `notification_service.py` — called from `booking_refund_service` | one-shot events |
| 2b | Booking cancelled by the admin | `update_booking_status` in `booking_api.py` (status → cancelled) | one-shot; a traveler's own cancel gets rule 2's push instead |
| 3 | New cruise listed | Goes live: admin adds it Active (`create_cruise`), approves a partner's new Active cruise (`admin_accept_cruise_request`), or switches it Inactive → Active (`update_cruise`) | once per cruise (an earlier `new_cruise` row for it); broadcasts to every traveler |
| 4 | Booking confirmed | `notify_booking_status(new_status="confirmed")` in `notification_service.py` — the single function every payment/wallet/Stripe confirm path already calls | one-shot event |
| 5 | Support ticket resolved | `resolve_ticket` / `resolve_ticket_admin` in `partner_support_service.py`, gated on the existing `notify_app` flag | one-shot; ticket can only resolve once |
| 6 | Price override / discount activated | Immediate: `upsert_override()` / `DiscountService.update()`. Safety net: `_run_price_activation_check` (main.py, hourly) catches a future-dated one whose start date arrives with nobody touching the row | `notified_at` (reset when the admin changes amount/dates/status) |
| 7 | Password expiry (reminder + expired) | Both existing password jobs in `main.py`, right where each already sends its email | reuses the existing `password_expiry_reminder_sent` / `password_expiry_notified` flags |

Scenario 6 targeting: `push_service.notify_price_change()` queries
`cruise_search_events` for that `cruise_id` within the last 30 days
(`SEARCH_INTEREST_WINDOW_DAYS`) and pushes only those `user_id`s. Search
interest is logged by `push_service.log_cruise_search()`, called from:
- `GET /traveler/cruises/{id}` (opening a cruise on the explore page)
- `GET /traveler/cruises?search=...` (searching the explore page by name /
  destination — an *unfiltered* "show everything" call is NOT logged, since
  that isn't a signal of interest in every single result)
- `GET /cruises/public/{id}` and `GET /cruises/public?destination=...`
- `GET /seshat/search` (SeShat AI cruise search)

All three are public/anonymous-friendly endpoints; logging only happens when
`get_optional_traveler()` resolves a real logged-in traveler from the request
cookie — anonymous visitors are invisible to this table by design (there's no
account to push to).

## Where tapping a notification lands

- Booking pushes (confirmed, departure reminder, cancelled):
  `/dashboardTraveller?booking=<ref>` — the dashboard opens that booking's details.
- Refund pushes: `/dashboardTraveller?booking=<ref>&view=refund` — its refund tracker.
- New cruise / price pushes: `/explore?cruise=<id>`.
- Support tickets: `/dashboardTraveller`. Password expiry: `/login` / `/forgot-password`.

Pushes sent before these links pointed at `/dashboard` (the admin's page);
`sw.js` rewrites those to the traveler dashboard when tapped.

## Traveler-facing API (`app/api/push_api.py`, mounted at `/api/push`)

- `GET /push/vapid-public-key` — public; `{ public_key, enabled }`. Frontend
  checks `enabled` before offering the "Enable notifications" prompt at all.
- `POST /push/subscribe` — body matches `PushSubscription.toJSON()`
  (`endpoint`, `keys.p256dh`, `keys.auth`, optional `user_agent`). Upserts by
  endpoint.
- `POST /push/unsubscribe` — body `{ endpoint }`.
- `GET /push/history?limit=50` — the traveler's own notification history.
- `POST /push/history/{id}/read` — marks one as read.

All four traveler routes require `require_login` (traveler session cookie).

## One-time setup

```
python app/scripts/generate_vapid_keys.py
```

Paste the printed `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_CLAIM_EMAIL`
into `.env`, then rebuild the backend. Until these are set,
`push_service.is_configured()` is `False` — every trigger above still runs and
still writes its `push_notifications` row (so nothing is silently lost), it
just can't hand anything to pywebpush yet. **Generate this keypair exactly
once per environment and never regenerate it** — every subscription a
browser creates is tied to the public key it subscribed with; rotating keys
silently breaks delivery to every previously-subscribed device.

## Requirements

- **HTTPS.** Browsers only allow service workers and the Push API on a secure
  origin (https://, or http://localhost while developing). On a plain
  `http://<IP>` address `navigator.serviceWorker` doesn't exist, so the
  "Enable notifications" offer never appears and nothing can be delivered.
- **VAPID keys in every environment** (`.env` locally, `ICRUISE_ENV` on the
  server) — `GET /api/push/vapid-public-key` answers `enabled: false` without
  them, and the frontend skips push entirely.
- **pywebpush installed** in the Python that runs the backend (the Docker
  image has it from `requirements.txt`; a local `uvicorn` needs
  `pip install -r requirements.txt`).

The backend logs at startup whether push is ON, or OFF and why
(`push_service.problem()`). A push no device received is recorded with
`delivery_status = "failed"`, not "sent".

**iOS is a hard platform constraint, not a bug**: Safari on iOS only
supports Web Push once the site has been "Added to Home Screen" (installed
as a PWA), iOS 16.4+. A plain Safari tab cannot receive push notifications
at all — Apple restriction, unrelated to anything in this codebase.
