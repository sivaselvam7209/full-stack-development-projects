# iCruise Egypt — AI-Powered Cruise Booking Platform

A full-stack platform for booking Nile and Red Sea cruises in Egypt. It serves three
kinds of users: **travelers** who search, book and pay; **partners** (cruise operators)
who list their cruises and get paid; and **admins** who run the marketplace.
It includes **SeShat**, an AI trip planner and chat assistant.

> This is a cleaned copy of a project I worked on as a full-stack developer.
> Passwords, API keys, server addresses and customer data are not included.

## Highlights

**Travelers**
- Explore and search cruises by destination, month, nights and cruise; live seat and cabin availability with "Sold out" and "Booking closed" states
- Booking with per-traveler details, child fares, and cabin and seat inventory held during checkout
- Payments by card (Stripe Checkout) or the in-app wallet, with OTP confirmation
- E-tickets as PDF, cancellations with a tiered refund policy, refund tracking, ratings and saved cruises
- Web push notifications, English and Arabic (full right-to-left layout), mobile-friendly screens

**SeShat AI**
- Trip planner that recommends cruises from a traveler's destination, dates, budget and travel style
- Chat assistant grounded in the platform's own cruises, FAQs and policies (retrieval-augmented generation)
- Personalized recommendations based on a traveler's history

**Partners**
- Add and edit cruises through an approval workflow: itinerary, cabins, sailing schedule and per-sailing booking close
- Booking management, revenue view and payouts (Stripe Connect / Global Payouts)

**Admins**
- Listings with multiple sailings, booking close per sailing, commission rules and agency distribution
- Refund and cancellation management with the policy applied, payment reconciliation and analytics
- Support tickets with email resolution, announcements, FAQs and traveler activity
- Distribution API for external travel agencies (API keys, rotation)

**Security and accounts**
- Email and password with OTP, Google and Microsoft sign-in (including device-code sign-in)
- Role-based access (traveler / partner / admin), session timeout, input validation on every form

## Tech stack

| Layer | Technologies |
| --- | --- |
| Backend | Python, FastAPI, SQLAlchemy, Alembic, Pydantic, PostgreSQL |
| Frontend | React, Vite, Tailwind CSS, React Router, i18next, Framer Motion, Three.js, Leaflet, Recharts, React Hook Form + Zod |
| AI | LangChain, Groq LLMs, retrieval over the platform's own data |
| Payments | Stripe (Checkout, Connect, refunds), in-app wallet |
| Other services | Web Push (VAPID), SMTP email, PDF generation (WeasyPrint, ReportLab), AWS S3 media storage |
| DevOps | Docker, Docker Compose, GitHub Actions, Jenkins, AWS EC2 |

## Project structure

```
app/                  FastAPI backend
  api/                REST endpoints (traveler, partner, admin, SeShat, payments…)
  services/           business logic (bookings, refunds, payouts, schedules…)
  models/ schemas/    SQLAlchemy models and Pydantic schemas
  ai/                 SeShat's retrieval and recommendation code
alembic/              database migrations
iCruise-Frontend/     React frontend (Vite)
scripts/              admin and maintenance scripts
docker-compose.yml    PostgreSQL + backend + frontend
```

## Run it locally

Requirements: Docker and Docker Compose.

1. Create a `.env` file in the project root with your own values: database settings,
   a JWT secret, Stripe test keys, SMTP account, Google/Microsoft OAuth client IDs,
   VAPID keys for push notifications and a Groq API key (S3 is optional).
2. Start everything:
   ```bash
   docker compose up -d --build
   ```
3. Open the site at `http://localhost` and the API docs at `http://localhost:8000/docs`.
4. Create an admin account:
   ```bash
   docker compose exec -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD=choose-one backend python create_admin.py
   ```
