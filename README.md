# Django Blog & Community Platform — Secure Auth, Real-Time Chat and AI Assistant

A full-stack Django platform with three kinds of users: **members** who post, share images
and chat in real time; **editors** who moderate content with permissions granted by admins;
and **admins** who manage users, subscriptions and analytics. It includes an **AI chat
assistant** powered by Google Gemini and a companion **FastAPI** service on the same database.

> Passwords, API keys and user data are not included. Copy `auth_project/.env.example`
> to `auth_project/.env` and add your own values.

## Highlights

**Accounts and security**
- Sign up, log in and profiles, with separate dashboards for members, editors and admins
- Forgot password with a 6-digit email OTP: find the account by email, or search by username and pick from matching accounts shown with masked emails (`johxxxx@gxxxx.com`)
- OTPs are stored hashed, expire in 10 minutes, allow 5 attempts and have a resend cooldown and hourly cap
- Password strength rules, 1-hour session timeout, secrets loaded from `.env`, and HTTPS, HSTS and secure cookies when `DEBUG` is off
- Activity logs for members, editors and admins

**Posts, gallery and notifications**
- Posts with likes and comments; comment likes and comment search
- Image gallery with multi-image upload; video upload for subscribers with an active plan
- Real-time notifications over WebSockets, plus email alerts to authors when their posts or comments are liked or commented on

**Real-time chat and support**
- Global chat room and private one-to-one chats over WebSockets, with a live online-users list and user search
- Live support chat between members and admins

**AI assistant**
- AI chat powered by Google Gemini (`gemini-2.5-flash`), over WebSockets and REST
- Admin AI dashboard: turn AI auto-replies on or off for everyone, enable or disable AI per user, and track each user's AI usage time

**Subscriptions and billing**
- Post and Video plans with a plan duration and a daily post limit (0 = unlimited)
- Subscribe, cancel and billing history; PDF invoices and cancellation receipts (ReportLab), emailed as attachments and downloadable

**Admins and editors**
- Admin dashboard with analytics charts, user management and user detail pages
- Promote members to editors and grant or revoke editor permissions (edit posts, edit comments, delete users)
- Editor dashboard

**APIs**
- REST API (Django REST Framework) for auth, posts, images and comments, with Swagger and ReDoc docs
- Per-user API keys with regeneration and usage tracking
- Companion FastAPI service on the same database: profiles, posts, comments, likes, subscriptions, invoices, API-key usage, and admin and editor endpoints

## Tech stack

| Layer | Technologies |
| --- | --- |
| Backend | Python, Django 6, Django REST Framework, Django Channels, Daphne (ASGI) |
| Companion API | FastAPI, Uvicorn, Pydantic |
| AI | Google Gemini (`google-generativeai`) |
| Database | SQLite (WAL mode); Redis optional for Channels and Celery |
| Background tasks | Celery |
| API docs | drf-yasg (Swagger / ReDoc), FastAPI OpenAPI docs |
| Other services | SMTP email (Gmail), PDF generation (ReportLab), image uploads (Pillow) |
| Frontend | Django templates, HTML, CSS, JavaScript, Chart.js |
| Testing | Django test framework |

## Project structure

```
auth_project/               Django project: settings, URLs, ASGI (HTTP + WebSockets), Celery
  .env.example              environment variables to copy into .env
blog_app/                   main Django app
  models.py                 users, posts, plans, billing, chat, notifications, AI, OTP…
  views.py                  web pages (posts, gallery, billing, dashboards, chat, AI…)
  views_password_reset.py   forgot password with email OTP
  api_views.py              REST API endpoints
  consumers*.py             WebSocket consumers (chat, notifications, support, AI chat)
  templates/                HTML and email templates
  migrations/               database migrations
  tests.py                  tests
fast_api/                   companion FastAPI service on the same database
static/                     static files
requirements.txt            Python dependencies
```

## Run it locally

Requirements: Python 3.12 or newer.

1. Create a virtual environment and install the dependencies:
   ```bash
   python -m venv venv
   venv\Scripts\activate          # macOS/Linux: source venv/bin/activate
   pip install -r requirements.txt
   ```
2. Copy `auth_project/.env.example` to `auth_project/.env` and fill in a Django secret key,
   a Gmail address with an app password (used for OTP and invoice emails) and a Gemini API key.
   Without email settings, emails are printed to the console instead.
3. Create the database and an admin account:
   ```bash
   python manage.py migrate
   python manage.py createsuperuser
   ```
4. Start the site:
   ```bash
   python manage.py runserver
   ```
   Open `http://127.0.0.1:8000`. The Django admin is at `/admin/` (add subscription plans there)
   and the API docs are at `/api/docs/` and `/api/redoc/`.
5. Optional: start the FastAPI service and open its docs at `http://127.0.0.1:8001/docs`:
   ```bash
   python -m uvicorn fast_api.main:app --port 8001
   ```
6. Run the tests:
   ```bash
   python manage.py test blog_app
   ```

For several server processes or real Celery workers, run Redis, set `REDIS_URL` in `.env`
and `pip install channels-redis redis`.
