from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
import os
import sys
import logging
import threading
import time

# On Windows, the console's default stdout/stderr encoding (cp1252) can't encode
# emoji or other non-ASCII characters used throughout this codebase's print()/log
# statements. Uncaught, that raises UnicodeEncodeError from the print() call itself
# — which, inside an except block, escapes the block entirely and surfaces as an
# unrelated 500 error, masking whatever the real exception was. Force UTF-8 so any
# character we print is safe to encode, on every platform.
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8")
        except Exception:
            pass
from datetime import datetime, timedelta, timezone
from starlette.middleware.sessions import SessionMiddleware

# ── Patch bcrypt compatibility (bcrypt 4.x removed __about__) ──
import bcrypt as _bcrypt
if not hasattr(_bcrypt, "__about__"):
    _bcrypt.__about__ = type("_about", (), {"__version__": getattr(_bcrypt, "__version__", "4.x")})()

# from dot
from dotenv import load_dotenv  
from app.core.config import settings
from app.db.base import Base
from app.db.session import engine

# Import all models (ensures tables are registered with SQLAlchemy metadata)
from app.models import (
    User, Admin, Cruise, CruiseImage, Booking, CruiseRequest, PartnerRequest,
    Destination, Duration, BudgetCategory, TravelStyle, cruise_travel_styles,
    TripPlannerSession, UserPasswordHistory,
    Cabin, TravelerDetails, Discount, ETicket,
)
from app.models.partner import Partner
from app.models.commission_rule import CommissionRule
from app.models.commission_rate_history import CommissionRateHistory
from app.models.refund import Refund
from app.models.notification import Notification
from app.models.cruise_change_request import CruiseChangeRequest
from app.models.saved_cruise import SavedCruise
from app.models.Faq import FAQ
from app.models.announcement import Announcement

# Import routers
from app.api import auth, users, admin_dashboard, partner, cruises
from app.api import countries as countries_api
from app.api import partner_requests, admin_requests
from app.api import partner_dashboard
from app.api import traveler_support
from app.api import admin_support
from app.api import destination
from app.api import duration_api
from app.api import budget_categories
from app.api import travel_style_api
from app.api import trip_planner_api
from app.api import booking_api
from app.api import seshat_api
from app.api import cruise_master
from app.api import cruise_mapping_api
from app.api import Cruise_mapping_table
from app.api import price_override as price_override_api
from app.api import recommendations as recommendations_api
from app.api import recommendations_api as sprint4_recommendations
from app.api import ai_itinerary_api
from app.api import discount_api
from app.api import traveler_details_api
from app.api import traveler_booking as traveler_booking_api
from app.api import booking_summary_api
from app.api import booking_dashboard_api
from app.api import stripe_api
from app.api import cabin_api
from app.api import wallet
from app.api import eticket_api
from app.api import partner_management
from app.api import commission_api
from app.api import booking_refund_api
from app.api import revenue_api
from app.api import alert_notification_api
from app.api import payment_reconciliation_api
from app.api import booking_insights_api
from app.api import cruise_change_request_api
from app.api import push_api
from app.api import rating_api
from app.api import chat as chat_api
from app.api import amenity_api
from app.api import deck_api
from app.api import cabins_aminites_api
from app.api import partner_account_api
from app.api import agency_api
from app.api import distribution_api
from app.api import inventory_api


load_dotenv()

# -----------------------------------------
# Logging Configuration
# -----------------------------------------
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# -----------------------------------------
# Create Database Tables
# -----------------------------------------
logger.info("Creating database tables...")
try:
    Base.metadata.create_all(bind=engine)
    logger.info("✅ Tables ensured (no data deleted)")

    from sqlalchemy import inspect, text
    inspector = inspect(engine)
    tables = inspector.get_table_names()
    logger.info(f"📋 Tables in database: {tables}")

    # ── Add password_expiry_reminder_sent to users (idempotent) ──
    with engine.connect() as conn:
        try:
            existing = [c["name"] for c in inspector.get_columns("users")]
            if "password_expiry_reminder_sent" not in existing:
                conn.execute(text("ALTER TABLE users ADD COLUMN password_expiry_reminder_sent BOOLEAN DEFAULT FALSE"))
                conn.execute(text("UPDATE users SET password_expiry_reminder_sent = FALSE WHERE password_expiry_reminder_sent IS NULL"))
                logger.info("✅ Added column: users.password_expiry_reminder_sent")
            else:
                # Backfill NULL → FALSE for existing rows
                conn.execute(text("UPDATE users SET password_expiry_reminder_sent = FALSE WHERE password_expiry_reminder_sent IS NULL"))
        except Exception:
            pass
        # Also backfill password_expiry_notified NULLs
        conn.execute(text("UPDATE users SET password_expiry_notified = FALSE WHERE password_expiry_notified IS NULL"))
        # Add password_expiry_last_prompted (once-per-day traveler expiry tracking)
        try:
            existing = [c["name"] for c in inspector.get_columns("users")]
            if "password_expiry_last_prompted" not in existing:
                conn.execute(text("ALTER TABLE users ADD COLUMN password_expiry_last_prompted TIMESTAMP DEFAULT NULL"))
                logger.info("✅ Added column: users.password_expiry_last_prompted")
        except Exception:
            pass
        conn.commit()

    # ── Add full_name_ar to users (idempotent) ──
    with engine.connect() as conn:
        try:
            existing = [c["name"] for c in inspector.get_columns("users")]
            if "full_name_ar" not in existing:
                conn.execute(text("ALTER TABLE users ADD COLUMN full_name_ar VARCHAR(100)"))
                logger.info("✅ Added column: users.full_name_ar")
        except Exception:
            pass
        conn.commit()

    # ── Add is_deleted soft-delete column to STP tables (idempotent) ──
    stp_tables = ["cruise_durations", "destinations", "budget_categories", "travel_style_tags"]
    with engine.connect() as conn:
        for tbl in stp_tables:
            try:
                existing = [c["name"] for c in inspector.get_columns(tbl)]
                if "is_deleted" not in existing:
                    conn.execute(text(f"ALTER TABLE {tbl} ADD COLUMN is_deleted BOOLEAN DEFAULT FALSE"))
                    logger.info(f"✅ Added column: {tbl}.is_deleted")
            except Exception:
                pass
        conn.commit()

    # ── Add listing_cruise_name to cruise_master (idempotent) ───────────────
    if "cruise_master" in tables:
        with engine.connect() as conn:
            cm_cols = [c["name"] for c in inspector.get_columns("cruise_master")]
            if "listing_cruise_name" not in cm_cols:
                conn.execute(text("ALTER TABLE cruise_master ADD COLUMN listing_cruise_name VARCHAR(255)"))
                logger.info("✅ Added column: cruise_master.listing_cruise_name")
            # Drop old unique constraints on cruise_name and cruise_code
            try:
                conn.execute(text("ALTER TABLE cruise_master DROP CONSTRAINT IF EXISTS cruise_master_cruise_name_key"))
                conn.execute(text("ALTER TABLE cruise_master DROP CONSTRAINT IF EXISTS cruise_master_cruise_code_key"))
                conn.execute(text("DROP INDEX IF EXISTS ix_cruise_master_cruise_name"))
                conn.execute(text("DROP INDEX IF EXISTS ix_cruise_master_cruise_code"))
            except Exception:
                pass
            conn.commit()

    # ── Add name reference columns + is_active to cruise_mappings (idempotent) ──
    if "cruise_mappings" in tables:
        mapping_name_cols = [
            ("cruise_name",       "VARCHAR(255)"),
            ("destination_name",  "VARCHAR(255)"),
            ("duration_name",     "VARCHAR(100)"),
            ("budget_name",       "VARCHAR(100)"),
            ("travel_style_name", "VARCHAR(100)"),
            ("is_active",         "BOOLEAN DEFAULT TRUE NOT NULL"),
        ]
        with engine.connect() as conn:
            existing_map_cols = [c["name"] for c in inspector.get_columns("cruise_mappings")]
            for col_name, col_type in mapping_name_cols:
                if col_name not in existing_map_cols:
                    conn.execute(text(f"ALTER TABLE cruise_mappings ADD COLUMN {col_name} {col_type}"))
                    logger.info(f"✅ Added column: cruise_mappings.{col_name}")
            conn.commit()

        # Fill only NULL name columns in cruise_mapping — never overwrite existing values
        # set by the admin (destination_name etc. are admin-set and must not be changed).
        try:
            from app.db.session import SessionLocal
            from app.models.cruise_mapping import CruiseMapping
            from app.models.cruise_master import CruiseMaster
            from app.models.destination import Destination
            from app.models.duration import Duration
            from app.models.budget_category import BudgetCategory
            from app.models.travel_style import TravelStyle
            db = SessionLocal()
            try:
                rows = db.query(CruiseMapping).filter(
                    (CruiseMapping.cruise_name == None) |
                    (CruiseMapping.destination_name == None) |
                    (CruiseMapping.duration_name == None),
                ).all()
                for m in rows:
                    cm   = db.query(CruiseMaster).filter(CruiseMaster.id == m.cruise_id).first()
                    dest = db.query(Destination).filter(Destination.id == m.destination_id).first()
                    dur  = db.query(Duration).filter(Duration.id == m.duration_id).first()
                    bc   = db.query(BudgetCategory).filter(BudgetCategory.id == m.budget_id).first()
                    ts   = db.query(TravelStyle).filter(TravelStyle.id == m.travel_style_id).first()
                    if not m.cruise_name:
                        m.cruise_name = (cm.listing_cruise_name or cm.cruise_name) if cm else None
                    if not m.destination_name:
                        m.destination_name = dest.name if dest else None
                    if not m.duration_name:
                        m.duration_name = dur.category_name if dur else None
                    if not m.budget_name:
                        m.budget_name = bc.category_name if bc else None
                    if not m.travel_style_name:
                        m.travel_style_name = ts.name if ts else None
                if rows:
                    db.commit()
                    logger.info(f"✅ Backfilled {len(rows)} cruise_mapping rows (NULL only)")
            finally:
                db.close()
        except Exception as e:
            logger.warning(f"⚠️ cruise_mapping name backfill: {e}")

    # ── Restore destinations wrongly deactivated by old auto-sync ──
    # Old _sync_stp_from_listing used to set destinations inactive based on cruise status.
    # That logic is removed. Re-activate any destination that has a cruise_name set
    # (admin-created) so admins get full control back.
    try:
        from app.models.destination import Destination as _Dest
        with SessionLocal() as _db:
            wrongly_inactive = _db.query(_Dest).filter(
                _Dest.is_active == False,
                _Dest.is_deleted != True,
                _Dest.cruise_name != None,
            ).all()
            if wrongly_inactive:
                for d in wrongly_inactive:
                    d.is_active = True
                _db.commit()
                logger.info(f"✅ Restored {len(wrongly_inactive)} destination(s) deactivated by old sync")
    except Exception as _e:
        logger.warning(f"⚠️ Destination restore skipped: {_e}")

    # ── Seed country_list table with all 195 world countries ──
    from app.models.country_list import CountryList
    from app.utils.world_countries import WORLD_COUNTRIES as _WORLD_COUNTRIES
    CountryList.__table__.create(bind=engine, checkfirst=True)
    with SessionLocal() as _db:
        existing_names = {r[0] for r in _db.query(CountryList.name).all()}
        to_insert = [
            CountryList(name=c, is_custom=False)
            for c in _WORLD_COUNTRIES if c not in existing_names
        ]
        if to_insert:
            _db.bulk_save_objects(to_insert)
            _db.commit()
            logger.info(f"✅ Seeded {len(to_insert)} countries into country_list")
        else:
            logger.info("✅ country_list already seeded")

    # ── Make partner_requests.region nullable (region removed from partner form) ──
    if "partner_requests" in tables:
        with engine.connect() as conn:
            try:
                conn.execute(text("ALTER TABLE partner_requests ALTER COLUMN region DROP NOT NULL"))
                conn.commit()
                logger.info("✅ partner_requests.region is now nullable")
            except Exception:
                pass   # already nullable or column doesn't exist

    # ── Add partners.suspended_until (auto-lift date for suspensions) — idempotent ──
    if "partners" in tables:
        with engine.connect() as conn:
            _partner_cols = [c["name"] for c in inspector.get_columns("partners")]
            if "suspended_until" not in _partner_cols:
                try:
                    conn.execute(text("ALTER TABLE partners ADD COLUMN suspended_until TIMESTAMP WITH TIME ZONE"))
                    conn.commit()
                    logger.info("✅ Added column: partners.suspended_until")
                except Exception:
                    pass

    # ── Widen cruise_port to TEXT so it can hold a JSON array of port names ──
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE cruises ALTER COLUMN cruise_port TYPE TEXT"))
            conn.commit()
        except Exception:
            pass   # already TEXT or no change needed

    # ── Add Arabic translation columns to cruises (idempotent) ──
    ar_columns = [
        ("cruise_name_ar", "VARCHAR(200)"),
        ("cruise_line_ar", "VARCHAR(100)"),
        ("destination_ar", "VARCHAR(100)"),
        ("cruise_port_ar", "VARCHAR(100)"),
        ("description_ar", "TEXT"),
        ("cruise_port_names_ar", "TEXT"),
        ("ship_name_ar", "VARCHAR(100)"),
    ]
    with engine.connect() as conn:
        existing_cols = [c["name"] for c in inspector.get_columns("cruises")]
        for col_name, col_type in ar_columns:
            if col_name not in existing_cols:
                conn.execute(text(f"ALTER TABLE cruises ADD COLUMN {col_name} {col_type}"))
                logger.info(f"✅ Added column: cruises.{col_name}")
        conn.commit()

    # ── Add trip-planner preference snapshot columns to bookings (idempotent) ──
    if "bookings" in tables:
        with engine.connect() as conn:
            _bk_cols = [c["name"] for c in inspector.get_columns("bookings")]
            _pref_cols = [
                ("duration_text",     "VARCHAR(100)"),
                ("budget_range",      "VARCHAR(50)"),
                ("travel_style_text", "VARCHAR(100)"),
            ]
            for _cn, _ct in _pref_cols:
                if _cn not in _bk_cols:
                    conn.execute(text(f"ALTER TABLE bookings ADD COLUMN {_cn} {_ct}"))
                    logger.info(f"✅ Added column: bookings.{_cn}")
            conn.commit()

    # ── Add all SeShat booking columns to bookings (idempotent) ──
    if "bookings" in tables:
        with engine.connect() as conn:
            booking_cols = [c["name"] for c in inspector.get_columns("bookings")]
            _booking_additions = [
                ("cruise_name",       "VARCHAR(200)"),
                ("cabin_type",        "VARCHAR(50)"),
                ("cabin_price",       "FLOAT"),
                ("departure_date",    "VARCHAR(50)"),
                ("return_date",       "VARCHAR(50)"),
                ("traveler_name",     "VARCHAR(150)"),
                ("traveler_age",      "VARCHAR(10)"),
                ("traveler_passport", "VARCHAR(100)"),
                ("traveler_contact",  "VARCHAR(50)"),
                ("traveler_email",    "VARCHAR(150)"),
                ("payment_method",    "VARCHAR(50)"),
                ("payment_reference", "VARCHAR(120)"),
                ("taxes",             "FLOAT"),
                ("discount",          "FLOAT"),
            ]
            for col, col_type in _booking_additions:
                if col not in booking_cols:
                    conn.execute(text(f"ALTER TABLE bookings ADD COLUMN {col} {col_type}"))
                    logger.info(f"✅ Added column: bookings.{col}")
            conn.commit()

    # ── Backfill bookings.payment_reference for historical wallet payments ──
    # (Stripe-paid bookings before this column existed have no recoverable
    # reference — they'll show as unmatched in the reconciliation dashboard.)
    if "bookings" in tables:
        try:
            from app.db.session import SessionLocal as _SL_pr
            from app.models.booking import Booking as _PRBooking
            from app.models.wallet import WalletTransaction as _PRTxn
            _db_pr = _SL_pr()
            try:
                _unlinked = (
                    _db_pr.query(_PRBooking)
                    .filter(
                        _PRBooking.payment_method == "wallet",
                        _PRBooking.payment_reference.is_(None),
                    )
                    .all()
                )
                _linked = 0
                for _b in _unlinked:
                    _txn = (
                        _db_pr.query(_PRTxn)
                        .filter(_PRTxn.payment_reference == _b.booking_reference)
                        .first()
                    )
                    if _txn:
                        _b.payment_reference = _txn.transaction_reference
                        _linked += 1
                if _linked:
                    _db_pr.commit()
                    logger.info(f"✅ Backfilled payment_reference for {_linked} wallet booking(s)")
            finally:
                _db_pr.close()
        except Exception as _e_pr:
            logger.warning(f"⚠️ payment_reference backfill skipped: {_e_pr}")

    # ── Add icon column to travel_style_tags (idempotent) ──
    if "travel_style_tags" in tables:
        with engine.connect() as conn:
            ts_cols = [c["name"] for c in inspector.get_columns("travel_style_tags")]
            if "icon" not in ts_cols:
                conn.execute(text("ALTER TABLE travel_style_tags ADD COLUMN icon VARCHAR(100)"))
                logger.info("✅ Added column: travel_style_tags.icon")
            if "created_at" not in ts_cols:
                conn.execute(text("ALTER TABLE travel_style_tags ADD COLUMN created_at TIMESTAMPTZ DEFAULT now()"))
                logger.info("✅ Added column: travel_style_tags.created_at")
            if "name_ar" not in ts_cols:
                conn.execute(text("ALTER TABLE travel_style_tags ADD COLUMN name_ar VARCHAR(100)"))
                logger.info("✅ Added column: travel_style_tags.name_ar")
            conn.commit()

    # ── Push notifications: dedup columns on existing tables (idempotent) ──
    # push_subscriptions / push_notifications / cruise_search_events are
    # brand-new tables — Base.metadata.create_all() above already created
    # them from the model definitions. Only NEW COLUMNS on EXISTING tables
    # need an explicit ALTER here.
    if "bookings" in tables:
        with engine.connect() as conn:
            _booking_cols = [c["name"] for c in inspector.get_columns("bookings")]
            if "last_departure_reminder_at" not in _booking_cols:
                conn.execute(text("ALTER TABLE bookings ADD COLUMN last_departure_reminder_at TIMESTAMPTZ"))
                logger.info("✅ Added column: bookings.last_departure_reminder_at")
            # Distribution API: bookings made by a B2B agency
            for _col, _type in (
                ("agency_id",                "INTEGER"),
                ("agency_reference",         "VARCHAR(80)"),
                ("agency_commission_pct",    "FLOAT"),
                ("agency_commission_amount", "FLOAT"),
            ):
                if _col not in _booking_cols:
                    conn.execute(text(f"ALTER TABLE bookings ADD COLUMN {_col} {_type}"))
                    logger.info(f"✅ Added column: bookings.{_col}")
            if "agency_id" not in _booking_cols:
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_bookings_agency_id ON bookings (agency_id)"))
            conn.commit()
    if "price_overrides" in tables:
        with engine.connect() as conn:
            _po_cols = [c["name"] for c in inspector.get_columns("price_overrides")]
            if "notified_at" not in _po_cols:
                conn.execute(text("ALTER TABLE price_overrides ADD COLUMN notified_at TIMESTAMPTZ"))
                logger.info("✅ Added column: price_overrides.notified_at")
            conn.commit()
    if "cruise_discount" in tables:
        with engine.connect() as conn:
            _disc_cols = [c["name"] for c in inspector.get_columns("cruise_discount")]
            if "notified_at" not in _disc_cols:
                conn.execute(text("ALTER TABLE cruise_discount ADD COLUMN notified_at TIMESTAMPTZ"))
                logger.info("✅ Added column: cruise_discount.notified_at")
            conn.commit()

    # ── Sprint 9A cabin/amenity/deck builder: decks / amenities /
    # cabin_amenities / partner_accounts are brand-new tables —
    # Base.metadata.create_all() above already created them from the model
    # definitions. `cabins` already existed, so its new builder columns need
    # an explicit idempotent ALTER here.
    if "cabins" in tables:
        with engine.connect() as conn:
            _cabin_cols = [c["name"] for c in inspector.get_columns("cabins")]
            _cabin_additions = [
                ("deck_id",         "INTEGER"),
                ("admin_id",        "INTEGER"),
                ("partner_id",      "INTEGER"),
                ("capacity",        "INTEGER"),
                ("description",     "TEXT"),
                ("baseprice",       "FLOAT"),
                ("totalprice",      "FLOAT"),
                ("totalcabins",     "INTEGER"),
                ("availablecabins", "INTEGER"),
                ("status",          "VARCHAR(20)"),
            ]
            for _cn, _ct in _cabin_additions:
                if _cn not in _cabin_cols:
                    conn.execute(text(f"ALTER TABLE cabins ADD COLUMN {_cn} {_ct}"))
                    logger.info(f"✅ Added column: cabins.{_cn}")
            conn.commit()

    # ── Multi-traveler bookings: traveler_details now holds one row per
    # passenger of a booking (idempotent). A passport can appear on more than
    # one booking, and SeShat bookings may not carry a session_key.
    if "traveler_details" in tables:
        with engine.connect() as conn:
            _td_cols = [c["name"] for c in inspector.get_columns("traveler_details")]
            if "passenger_type" not in _td_cols:
                conn.execute(text("ALTER TABLE traveler_details ADD COLUMN passenger_type VARCHAR(50) DEFAULT 'Adult'"))
                logger.info("✅ Added column: traveler_details.passenger_type")
            if "is_primary" not in _td_cols:
                conn.execute(text("ALTER TABLE traveler_details ADD COLUMN is_primary INTEGER DEFAULT 0"))
                logger.info("✅ Added column: traveler_details.is_primary")
            conn.execute(text("ALTER TABLE traveler_details ALTER COLUMN session_key DROP NOT NULL"))
            conn.execute(text("ALTER TABLE traveler_details ALTER COLUMN passport_id_no DROP NOT NULL"))
            for _uc in inspector.get_unique_constraints("traveler_details"):
                if _uc.get("column_names") == ["passport_id_no"] and _uc.get("name"):
                    conn.execute(text(f'ALTER TABLE traveler_details DROP CONSTRAINT IF EXISTS "{_uc["name"]}"'))
                    logger.info(f"✅ Dropped unique constraint: traveler_details.{_uc['name']}")
            conn.commit()

    # ── Add name_ar + cruise_name to destinations (idempotent) ────────────
    if "destinations" in tables:
        with engine.connect() as conn:
            _dest_cols = [c["name"] for c in inspector.get_columns("destinations")]
            if "name_ar" not in _dest_cols:
                conn.execute(text("ALTER TABLE destinations ADD COLUMN name_ar VARCHAR(255)"))
                logger.info("✅ Added column: destinations.name_ar")
            if "cruise_name" not in _dest_cols:
                conn.execute(text("ALTER TABLE destinations ADD COLUMN cruise_name VARCHAR(255)"))
                logger.info("✅ Added column: destinations.cruise_name")
            if "cruise_name_ar" not in _dest_cols:
                conn.execute(text("ALTER TABLE destinations ADD COLUMN cruise_name_ar VARCHAR(255)"))
                logger.info("✅ Added column: destinations.cruise_name_ar")
            # Drop old unique constraint on name (now uniqueness is name+cruise_name combo)
            try:
                conn.execute(text("ALTER TABLE destinations DROP CONSTRAINT IF EXISTS destinations_name_key"))
                conn.execute(text("ALTER TABLE destinations DROP CONSTRAINT IF EXISTS ix_destinations_name"))
                conn.execute(text("DROP INDEX IF EXISTS ix_destinations_name"))
            except Exception:
                pass
            conn.commit()

        # ── Deduplicate destinations and add unique partial index ─────────
        with engine.connect() as conn:
            try:
                # Remove duplicate (name, cruise_name) pairs — keep lowest id
                conn.execute(text("""
                    DELETE FROM destinations
                    WHERE id NOT IN (
                        SELECT MIN(id)
                        FROM destinations
                        GROUP BY name, cruise_name
                    )
                """))
                # Unique partial index: prevents concurrent duplicate inserts
                # NULL cruise_name values are excluded (legacy entries, each unique by name only)
                conn.execute(text("""
                    CREATE UNIQUE INDEX IF NOT EXISTS uq_destination_name_cruise
                    ON destinations(name, cruise_name)
                    WHERE cruise_name IS NOT NULL AND (is_deleted IS NULL OR is_deleted = FALSE)
                """))
                logger.info("✅ Destinations deduplication + unique index applied")
            except Exception as e:
                logger.warning(f"⚠️ Destination dedup/index: {e}")
            conn.commit()

    # ── Add category_name_ar to cruise_durations ─────────────────────────
    if "cruise_durations" in tables:
        with engine.connect() as conn:
            _dur_cols = [c["name"] for c in inspector.get_columns("cruise_durations")]
            if "category_name_ar" not in _dur_cols:
                conn.execute(text("ALTER TABLE cruise_durations ADD COLUMN category_name_ar VARCHAR(100)"))
                logger.info("✅ Added column: cruise_durations.category_name_ar")
            conn.commit()

    # ── Add category_name_ar to budget_categories ─────────────────────────
    if "budget_categories" in tables:
        with engine.connect() as conn:
            _bc_cols = [c["name"] for c in inspector.get_columns("budget_categories")]
            if "category_name_ar" not in _bc_cols:
                conn.execute(text("ALTER TABLE budget_categories ADD COLUMN category_name_ar VARCHAR(100)"))
                logger.info("✅ Added column: budget_categories.category_name_ar")
            conn.commit()

    # ── Backfill Arabic names for ALL existing records (static map only, no HTTP) ──
    try:
        from app.db.session import SessionLocal
        from app.utils.ar_translate import translate_to_arabic
        from app.models.destination import Destination
        from app.models.duration import Duration
        from app.models.budget_category import BudgetCategory
        from app.models.travel_style import TravelStyle

        _db = SessionLocal()
        try:
            changed = 0
            for d in _db.query(Destination).filter(Destination.name_ar == None).all():
                ar = translate_to_arabic(d.name, static_only=True)
                if ar:
                    d.name_ar = ar
                    changed += 1
            for d in _db.query(Duration).filter(Duration.category_name_ar == None).all():
                ar = translate_to_arabic(d.category_name, static_only=True)
                if ar:
                    d.category_name_ar = ar
                    changed += 1
            for b in _db.query(BudgetCategory).filter(BudgetCategory.category_name_ar == None).all():
                ar = translate_to_arabic(b.category_name, static_only=True)
                if ar:
                    b.category_name_ar = ar
                    changed += 1
            for s in _db.query(TravelStyle).filter(TravelStyle.name_ar == None).all():
                ar = translate_to_arabic(s.name, static_only=True)
                if ar:
                    s.name_ar = ar
                    changed += 1
            # Backfill cruise names (cruiseName_ar, Destination_ar columns)
            try:
                from app.models.cruise import Cruise
                from app.utils.ar_translate import translate_cruise_name
                for c in _db.query(Cruise).filter(Cruise.cruiseName_ar == None).all():
                    ar = translate_cruise_name(c.cruiseName or "")
                    if ar:
                        c.cruiseName_ar = ar
                        changed += 1
                for c in _db.query(Cruise).filter(Cruise.Destination_ar == None).all():
                    ar = translate_to_arabic(c.Destination or "", static_only=True)
                    if ar:
                        c.Destination_ar = ar
                        changed += 1
            except Exception:
                pass  # cruise columns may not exist yet
            _db.commit()
            if changed:
                logger.info(f"✅ Backfilled Arabic names for {changed} existing records")
        finally:
            _db.close()
    except Exception as _e:
        logger.warning(f"⚠️  Arabic backfill skipped: {_e}")

    # ── Add range_price and status columns to budget_categories (idempotent) ──
    if "budget_categories" in tables:
        with engine.connect() as conn:
            bc_cols = [c["name"] for c in inspector.get_columns("budget_categories")]
            if "range_price" not in bc_cols:
                conn.execute(text("ALTER TABLE budget_categories ADD COLUMN range_price VARCHAR(100)"))
                logger.info("✅ Added column: budget_categories.range_price")
            if "status" not in bc_cols:
                conn.execute(text("ALTER TABLE budget_categories ADD COLUMN status VARCHAR(20) DEFAULT 'ACTIVE'"))
                logger.info("✅ Added column: budget_categories.status")
            conn.commit()

    # ── Drop NOT NULL on legacy min_price/max_price columns (idempotent) ──
    if "budget_categories" in tables:
        with engine.connect() as conn:
            try:
                conn.execute(text("ALTER TABLE budget_categories ALTER COLUMN min_price DROP NOT NULL"))
                conn.execute(text("ALTER TABLE budget_categories ALTER COLUMN max_price DROP NOT NULL"))
                conn.commit()
                logger.info("✅ Dropped NOT NULL on budget_categories.min_price, max_price")
            except Exception:
                conn.rollback()

    # ── Add code column + make region nullable in destinations (idempotent) ──
    if "destinations" in tables:
        with engine.connect() as conn:
            dest_cols = [c["name"] for c in inspector.get_columns("destinations")]
            if "code" not in dest_cols:
                conn.execute(text("ALTER TABLE destinations ADD COLUMN code VARCHAR(20)"))
                logger.info("✅ Added column: destinations.code")
            conn.commit()
        with engine.connect() as conn:
            try:
                conn.execute(text("ALTER TABLE destinations ALTER COLUMN region DROP NOT NULL"))
                conn.commit()
                logger.info("✅ Dropped NOT NULL on destinations.region")
            except Exception:
                conn.rollback()

    # ── Fix NULL is_active in cruise_durations, budget_categories, travel_style_tags, destinations ──
    for tbl in ["cruise_durations", "budget_categories", "travel_style_tags", "destinations"]:
        if tbl in tables:
            with engine.connect() as conn:
                try:
                    conn.execute(text(f"UPDATE {tbl} SET is_active = TRUE WHERE is_active IS NULL"))
                    conn.commit()
                    logger.info(f"✅ Fixed NULL is_active in {tbl}")
                except Exception:
                    conn.rollback()

    # Fix NULL status in budget_categories
    if "budget_categories" in tables:
        with engine.connect() as conn:
            try:
                conn.execute(text("UPDATE budget_categories SET status = 'ACTIVE' WHERE status IS NULL"))
                conn.commit()
                logger.info("✅ Fixed NULL status in budget_categories")
            except Exception:
                conn.rollback()

    # ── Add password expiry columns to users (idempotent) ──
    if "users" in tables:
        with engine.connect() as conn:
            user_cols = [c["name"] for c in inspector.get_columns("users")]
            if "last_login_at" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN last_login_at TIMESTAMP"))
                logger.info("✅ Added column: users.last_login_at")
            if "password_expiry_notified" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN password_expiry_notified BOOLEAN DEFAULT FALSE NOT NULL"))
                logger.info("✅ Added column: users.password_expiry_notified")
            conn.commit()

    # ── Add attempts column to temp_otps if table exists (idempotent) ──
    if "temp_otps" in tables:
        with engine.connect() as conn:
            otp_cols = [c["name"] for c in inspector.get_columns("temp_otps")]
            if "attempts" not in otp_cols:
                conn.execute(text("ALTER TABLE temp_otps ADD COLUMN attempts INTEGER DEFAULT 0 NOT NULL"))
                logger.info("✅ Added column: temp_otps.attempts")
            conn.commit()

    # ── Add cruise_master_id to cruises (idempotent) ──
    with engine.connect() as conn:
        cruise_cols = [c["name"] for c in inspector.get_columns("cruises")]
        if "cruise_master_id" not in cruise_cols:
            conn.execute(text("ALTER TABLE cruises ADD COLUMN cruise_master_id INTEGER REFERENCES cruise_master(id)"))
            logger.info("✅ Added column: cruises.cruise_master_id")
        conn.commit()

    # ── Add Sprint 5 booking FK columns (idempotent) ──
    if "bookings" in tables:
        with engine.connect() as conn:
            bk_cols = [c["name"] for c in inspector.get_columns("bookings")]
            sprint5_booking_cols = [
                ("session_id",         "INTEGER REFERENCES trip_planner_sessions(id)"),
                ("cabin_id",           "INTEGER REFERENCES cabins(id)"),
                ("traveler_detail_id", "INTEGER REFERENCES traveler_details(id)"),
            ]
            for col_name, col_type in sprint5_booking_cols:
                if col_name not in bk_cols:
                    try:
                        conn.execute(text(f"ALTER TABLE bookings ADD COLUMN {col_name} {col_type}"))
                        logger.info(f"✅ Added column: bookings.{col_name}")
                    except Exception:
                        pass
            conn.commit()

    # ── Add special_requests to bookings (idempotent) ──
    if "bookings" in tables:
        with engine.connect() as conn:
            bk_cols = [c["name"] for c in inspector.get_columns("bookings")]
            if "special_requests" not in bk_cols:
                conn.execute(text("ALTER TABLE bookings ADD COLUMN special_requests TEXT"))
                logger.info("✅ Added column: bookings.special_requests")
            conn.commit()

    # ── Add traveler_name_ar to bookings (idempotent) ──
    if "bookings" in tables:
        with engine.connect() as conn:
            bk_cols = [c["name"] for c in inspector.get_columns("bookings")]
            if "traveler_name_ar" not in bk_cols:
                conn.execute(text("ALTER TABLE bookings ADD COLUMN traveler_name_ar VARCHAR(150)"))
                logger.info("✅ Added column: bookings.traveler_name_ar")
            if "locale" not in bk_cols:
                conn.execute(text("ALTER TABLE bookings ADD COLUMN locale VARCHAR(10) DEFAULT 'en'"))
                logger.info("✅ Added column: bookings.locale")
            conn.commit()

    # ── Add category_ar/question_ar/answer_ar to faqs (idempotent) ──
    if "faqs" in tables:
        with engine.connect() as conn:
            faq_cols = [c["name"] for c in inspector.get_columns("faqs")]
            for col_name, col_type in [
                ("category_ar", "VARCHAR(100)"),
                ("question_ar", "TEXT"),
                ("answer_ar",   "TEXT"),
            ]:
                if col_name not in faq_cols:
                    conn.execute(text(f"ALTER TABLE faqs ADD COLUMN {col_name} {col_type}"))
                    logger.info(f"✅ Added column: faqs.{col_name}")
            conn.commit()

    # ── Add booking_reference to trip_planner_sessions (idempotent) ──
    if "trip_planner_sessions" in tables:
        with engine.connect() as conn:
            sess_cols = [c["name"] for c in inspector.get_columns("trip_planner_sessions")]
            if "booking_reference" not in sess_cols:
                conn.execute(text("ALTER TABLE trip_planner_sessions ADD COLUMN booking_reference VARCHAR(50)"))
                logger.info("✅ Added column: trip_planner_sessions.booking_reference")
            conn.commit()

    # ── Add new cruises columns (idempotent) ──
    new_cruise_cols = [
        ("base_price",          "FLOAT"),
        ("sailing_start_date",  "DATE"),
        ("sailing_end_date",    "DATE"),
        ("next_sailings",       "TEXT"),
        ("booking_alert_state", "VARCHAR(10)"),
        ("capacity",            "INTEGER"),
        ("available_seats",     "INTEGER"),
        ("recommendation_tag",  "VARCHAR(20)"),
        ("rating",              "FLOAT"),
        ("tag_featured",        "BOOLEAN DEFAULT FALSE NOT NULL"),
        ("tag_promotional",     "BOOLEAN DEFAULT FALSE NOT NULL"),
        ("tag_high_priority",   "BOOLEAN DEFAULT FALSE NOT NULL"),
        ("show_recommended",    "BOOLEAN DEFAULT TRUE  NOT NULL"),
        ("show_similar",        "BOOLEAN DEFAULT TRUE  NOT NULL"),
        ("show_trending",       "BOOLEAN DEFAULT TRUE  NOT NULL"),
    ]
    with engine.connect() as conn:
        existing_cols = [c["name"] for c in inspector.get_columns("cruises")]
        for col_name, col_type in new_cruise_cols:
            if col_name not in existing_cols:
                conn.execute(text(f"ALTER TABLE cruises ADD COLUMN {col_name} {col_type}"))
                logger.info(f"✅ Added column: cruises.{col_name}")
        conn.commit()

    # ── Ensure cruise_discount table has all required columns ────────────────
    if "cruise_discount" in tables:
        with engine.connect() as conn:
            try:
                _disc_col_names = [c["name"] for c in inspector.get_columns("cruise_discount")]
                _disc_additions = [
                    ("cruise_id",       "INTEGER REFERENCES cruises(id)"),
                    ("discount",        "FLOAT DEFAULT 0.0"),
                    ("discount_amount", "FLOAT DEFAULT 0.0"),
                    ("start_date",      "DATE"),
                    ("end_date",        "DATE"),
                ]
                for _cn, _ct in _disc_additions:
                    if _cn not in _disc_col_names:
                        conn.execute(text(f"ALTER TABLE cruise_discount ADD COLUMN {_cn} {_ct}"))
                        logger.info(f"✅ Added column: cruise_discount.{_cn}")

                # Add status column or convert from native enum to VARCHAR
                if "status" not in _disc_col_names:
                    conn.execute(text("ALTER TABLE cruise_discount ADD COLUMN status VARCHAR(20) DEFAULT 'inactive'"))
                    logger.info("✅ Added column: cruise_discount.status (VARCHAR)")
                else:
                    _disc_col_map = {c["name"]: c for c in inspector.get_columns("cruise_discount")}
                    _col_type_str = str(_disc_col_map["status"]["type"]).upper()
                    if "ENUM" in _col_type_str or "DISCOUNT" in _col_type_str:
                        conn.execute(text(
                            "ALTER TABLE cruise_discount "
                            "ALTER COLUMN status TYPE VARCHAR(20) USING status::TEXT, "
                            "ALTER COLUMN status SET DEFAULT 'inactive'"
                        ))
                        logger.info("✅ Migrated cruise_discount.status ENUM → VARCHAR")
                conn.commit()
            except Exception as _me:
                conn.rollback()
                logger.warning(f"⚠️ cruise_discount column migration: {_me}")

        # Drop orphaned native enum type if it still exists
        with engine.connect() as conn:
            try:
                conn.execute(text("DROP TYPE IF EXISTS discountstatusenum CASCADE"))
                conn.commit()
            except Exception:
                conn.rollback()

    # ── Sync discount entries for every existing cruise (idempotent) ──────────
    # Runs synchronously at startup — creates missing rows, fixes stale statuses.
    try:
        from app.db.session import SessionLocal as _SL_disc
        from app.models.cruise import Cruise as _DC, CruiseStatusEnum as _DCSE
        from app.models.discount import Discount as _DD
        _db_disc = _SL_disc()
        try:
            _cruises = _db_disc.query(_DC).filter(_DC.is_deleted != True).all()
            _created = 0
            _synced  = 0
            for _c in _cruises:
                _disc = _db_disc.query(_DD).filter(_DD.cruise_id == _c.id).first()
                _expected = "active" if _c.Status == _DCSE.ACTIVE else "inactive"
                if not _disc:
                    _db_disc.add(_DD(cruise_id=_c.id, discount=0.0, status=_expected))
                    _created += 1
                elif _disc.status != _expected:
                    _disc.status = _expected
                    _synced += 1
            _db_disc.commit()
            logger.info(f"✅ Discount sync: {_created} created, {_synced} status-updated")
        finally:
            _db_disc.close()
    except Exception as _e_disc:
        logger.warning(f"⚠️ Discount sync skipped: {_e_disc}")

    # ── Ensure cruise_change_requests table has all columns (idempotent) ──
    if "cruise_change_requests" in tables:
        with engine.connect() as conn:
            _ccr_cols = [c["name"] for c in inspector.get_columns("cruise_change_requests")]
            for _ccr_col, _ccr_type in [
                ("partner_user_id", "INTEGER REFERENCES users(id)"),
                ("cruise_id",       "INTEGER REFERENCES cruises(id)"),
                ("request_type",    "VARCHAR(10)"),
                ("status",          "VARCHAR(10) DEFAULT 'pending'"),
                ("cruise_data",     "TEXT"),
                ("reject_reason",   "TEXT"),
                ("reviewed_at",     "TIMESTAMPTZ"),
            ]:
                if _ccr_col not in _ccr_cols:
                    try:
                        conn.execute(text(f"ALTER TABLE cruise_change_requests ADD COLUMN {_ccr_col} {_ccr_type}"))
                        logger.info(f"✅ Added column: cruise_change_requests.{_ccr_col}")
                    except Exception:
                        pass
            conn.commit()

    # ── Add commission snapshot columns to bookings (idempotent) ──
    if "bookings" in tables:
        with engine.connect() as conn:
            _bk_cols = [c["name"] for c in inspector.get_columns("bookings")]
            for _cn, _ct in [
                ("commission_pct",    "FLOAT"),
                ("commission_amount", "FLOAT"),
            ]:
                if _cn not in _bk_cols:
                    conn.execute(text(f"ALTER TABLE bookings ADD COLUMN {_cn} {_ct}"))
                    logger.info(f"✅ Added column: bookings.{_cn}")
            conn.commit()

    # ── Add commission_type + flat_amount to commission_rules (idempotent) ──
    if "commission_rules" in tables:
        with engine.connect() as conn:
            _cr_cols = [c["name"] for c in inspector.get_columns("commission_rules")]
            for _cn, _ct in [
                ("commission_type", "VARCHAR(20) DEFAULT 'percentage'"),
                ("flat_amount",     "FLOAT"),
            ]:
                if _cn not in _cr_cols:
                    conn.execute(text(f"ALTER TABLE commission_rules ADD COLUMN {_cn} {_ct}"))
                    logger.info(f"✅ Added column: commission_rules.{_cn}")
            # "Per Booking" is the only rule type now (charged on every booking
            # of the rule's cruise, as "Per Cruise" rules already were)
            conn.execute(text("UPDATE commission_rules SET rule_type = 'Per Booking' WHERE rule_type = 'Per Cruise'"))
            conn.commit()

    # ── Add partner_id to notifications for partner-scoped alerts (idempotent) ──
    if "notifications" in tables:
        with engine.connect() as conn:
            _notif_cols = [c["name"] for c in inspector.get_columns("notifications")]
            if "partner_id" not in _notif_cols:
                conn.execute(text("ALTER TABLE notifications ADD COLUMN partner_id INTEGER"))
                logger.info("✅ Added column: notifications.partner_id")
            conn.commit()

except Exception as e:
    logger.error(f"❌ Error creating tables: {e}")


# -----------------------------------------
# FastAPI App Initialization
# -----------------------------------------
app = FastAPI(
    title=settings.PROJECT_NAME,
    debug=settings.DEBUG,
    version="1.0.0"
)


@app.on_event("startup")
def _run_db_migrations():
    """Add any missing columns that were introduced after initial deploy."""
    try:
        from sqlalchemy import text
        from app.database import engine
        migrations = [
            "ALTER TABLE partner_requests ADD COLUMN IF NOT EXISTS temp_password VARCHAR(20)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image VARCHAR(255)",
            # Worldwide partner banks: IBANs and long local account numbers
            "ALTER TABLE partner_accounts ALTER COLUMN account_number TYPE VARCHAR(40)",
            # PayPal payouts were removed: their columns go
            "ALTER TABLE IF EXISTS partner_accounts DROP COLUMN IF EXISTS paypal_email",
            "ALTER TABLE IF EXISTS partner_payout_runs DROP COLUMN IF EXISTS paypal_batch_id",
        ]
        with engine.connect() as conn:
            for sql in migrations:
                conn.execute(text(sql))
            conn.commit()
        logger.info("✅ DB migrations applied on startup")
    except Exception as e:
        logger.warning("⚠️  DB migration on startup failed (non-fatal): %s", e)

    _ensure_columns()

    # Support chat stores English: one-off move for messages translated before
    try:
        from app.db.session import SessionLocal
        from app.services.chat_translation import move_english_into_content
        _db = SessionLocal()
        try:
            moved = move_english_into_content(_db)
        finally:
            _db.close()
        if moved:
            logger.info("✅ Chat: stored the English of %s earlier Arabic message(s)", moved)
    except Exception as e:
        logger.warning("⚠️  Chat English storage check skipped (non-fatal): %s", e)

    # Partner bank accounts saved before verification existed: their current
    # details are the first-entered (verified) ones
    try:
        from app.db.session import SessionLocal
        from app.services.partner_bank_verification import backfill
        _db = SessionLocal()
        try:
            filled = backfill(_db)
        finally:
            _db.close()
        if filled:
            logger.info("✅ Partner bank verification: fingerprinted %s existing account(s)", filled)
    except Exception as e:
        logger.warning("⚠️  Partner bank verification backfill skipped (non-fatal): %s", e)

    # Cruises deleted before every delete took them out of the Smart Trip
    # Planner (an approved partner delete request left them there, so SeShat
    # still offered their destinations)
    try:
        from app.db.session import SessionLocal
        from app.services.cruise_service import cleanup_deleted_cruises_from_stp
        _db = SessionLocal()
        try:
            cleaned = cleanup_deleted_cruises_from_stp(_db)
        finally:
            _db.close()
        if cleaned:
            logger.info("✅ Trip planner: removed %s STP row(s) left by deleted cruises", cleaned)
    except Exception as e:
        logger.warning("⚠️  Trip planner clean-up of deleted cruises skipped (non-fatal): %s", e)

    # Traveler reviews publish straight away now — publish any still waiting
    # for the admin approval that no longer exists
    try:
        from app.db.session import SessionLocal
        from app.services.rating_service import RatingService
        _db = SessionLocal()
        try:
            published = RatingService(_db).publish_pending()
        finally:
            _db.close()
        if published:
            logger.info("✅ Reviews: published %s review(s) that were waiting for approval", published)
    except Exception as e:
        logger.warning("⚠️  Publishing pending reviews skipped (non-fatal): %s", e)


def _ensure_columns():
    """Add columns the models gained on tables that already existed.

    Base.metadata.create_all() only creates brand-new tables, and the container
    just starts uvicorn (it does not run `alembic upgrade head`), so every new
    column on an existing table is also added here. Mirrors the alembic
    migrations — both are idempotent, so either one may run first. Each column
    gets its own transaction so one failure never blocks the rest.
    """
    from sqlalchemy import inspect as _inspect, text
    from app.database import engine

    # (table, column, DDL type [+ default], optional one-off backfill SQL)
    additions = [
        ("traveler_details",   "gender",               "VARCHAR(10)", None),
        ("admins",             "profile_image",        "VARCHAR(500)", None),
        ("chat_conversations", "status",               "VARCHAR(20) NOT NULL DEFAULT 'open'",
            "UPDATE chat_conversations SET status = 'in_progress' WHERE id IN "
            "(SELECT DISTINCT conversation_id FROM chat_messages WHERE sender_role = 'admin')"),
        ("partner_accounts",   "payout_method",        "VARCHAR(30) NOT NULL DEFAULT 'Bank Transfer'", None),
        ("partner_accounts",   "payout_currency",      "VARCHAR(3) NOT NULL DEFAULT 'USD'", None),
        ("partner_accounts",   "min_payout_threshold", "FLOAT NOT NULL DEFAULT 100", None),
        ("partner_accounts",   "is_primary",           "BOOLEAN NOT NULL DEFAULT FALSE",
            "UPDATE partner_accounts SET is_primary = TRUE"),
        ("cruises",            "starting_point",       "VARCHAR(150)", None),
        ("cruises",            "itinerary",            "TEXT", None),
        ("cruises",            "child_free_max_age",   "INTEGER", None),
        ("cruises",            "child_half_max_age",   "INTEGER", None),
        # the child offer: cruises saved while it was always half price keep 50 %
        ("cruises",            "child_offer_type",     "VARCHAR(10)",
            "UPDATE cruises SET child_offer_type = 'percent' WHERE child_half_max_age IS NOT NULL"),
        ("cruises",            "child_offer_value",    "FLOAT",
            "UPDATE cruises SET child_offer_value = 50 WHERE child_half_max_age IS NOT NULL"),
        # Booking closes N days before each sailing (app/services/cruise_schedule.py)
        ("cruises",            "booking_close_days",   "INTEGER", None),
        ("cabins",             "view_type",            "VARCHAR(30)", None),
        ("cabins",             "view_locations",       "TEXT", None),
        ("cabins",             "code_prefix",          "VARCHAR(10)", None),
        # Support chat live translation (app/services/chat_translation.py)
        ("chat_messages",      "language",             "VARCHAR(5)", None),
        ("chat_messages",      "translation",          "TEXT", None),
        ("chat_messages",      "translation_status",   "VARCHAR(10)", None),
        ("chat_messages",      "read_by",              "VARCHAR(100) NOT NULL DEFAULT ''", None),
        # Partner bank verification + Stripe Connect payouts
        ("partner_accounts",   "country",              "VARCHAR(2)",
            "UPDATE partner_accounts SET country = UPPER(SUBSTRING(swift_bic, 5, 2)) WHERE country IS NULL"),
        ("partner_accounts",   "bank_code",            "VARCHAR(34)", None),
        ("partner_accounts",   "verified_snapshot",    "TEXT", None),
        ("partner_accounts",   "verified_at",          "TIMESTAMPTZ", None),
        ("partner_accounts",   "details_changed_at",   "TIMESTAMPTZ", None),
        ("partner_accounts",   "stripe_bank_account_id", "VARCHAR(64)", None),
        ("partner_accounts",   "stripe_synced_signature", "VARCHAR(64)", None),
        ("partner_accounts",   "stripe_synced_at",     "TIMESTAMPTZ", None),
        ("partner_accounts",   "stripe_error",         "TEXT", None),
        ("partners",           "stripe_account_id",    "VARCHAR(64)", None),
        ("partners",           "stripe_recipient_id",  "VARCHAR(64)", None),
        ("partner_payout_runs", "week_start",          "DATE", None),
        # Payout fees taken from the partner's share (and who paid: stripe | manual)
        ("partner_payout_runs", "provider",            "VARCHAR(10)", None),
        ("partner_payout_runs", "gross_amount",        "FLOAT", None),
        ("partner_payout_runs", "fee_amount",          "FLOAT", None),
        ("partner_payout_runs", "fee_breakdown",       "TEXT", None),
        ("partner_payouts",    "fee_amount",           "FLOAT", None),
        # When a refund was paid — refunds completed before this column: their last update
        ("refunds",            "refunded_at",          "TIMESTAMPTZ",
            "UPDATE refunds SET refunded_at = COALESCE(updated_at, created_at) WHERE refund_status = 'Completed'"),
    ]
    try:
        inspector = _inspect(engine)
        tables = set(inspector.get_table_names())
    except Exception as e:
        logger.warning("⚠️  Column check skipped (non-fatal): %s", e)
        return

    for table, column, ddl, backfill in additions:
        if table not in tables:
            continue
        try:
            if column in {c["name"] for c in inspector.get_columns(table)}:
                continue
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
                if backfill:
                    conn.execute(text(backfill))
            logger.info("✅ Added column: %s.%s", table, column)
        except Exception as e:
            logger.warning("⚠️  Could not add %s.%s (non-fatal): %s", table, column, e)

    # partner_accounts used to allow one account per partner
    if "partner_accounts" in tables:
        try:
            uniques = {u.get("name") for u in inspector.get_unique_constraints("partner_accounts")}
            if "uq_partner_accounts_partner_id" in uniques:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE partner_accounts DROP CONSTRAINT uq_partner_accounts_partner_id"))
                logger.info("✅ Dropped unique constraint: partner_accounts.uq_partner_accounts_partner_id")
        except Exception as e:
            logger.warning("⚠️  Could not relax partner_accounts uniqueness (non-fatal): %s", e)


@app.on_event("startup")
async def _capture_event_loop_for_notifications():
    import asyncio
    from app.core.notification_ws import manager as _notification_manager
    _notification_manager.set_loop(asyncio.get_running_loop())


# -----------------------------------------
# Remove Authorize Button from Swagger
# -----------------------------------------
# def custom_openapi():
#     if app.openapi_schema:
#         return app.openapi_schema

#     openapi_schema = get_openapi(
#         title=app.title,
#         version=app.version,
#         routes=app.routes,
#     )

#     if "components" in openapi_schema:
#         openapi_schema["components"].pop("securitySchemes", None)

#     for path in openapi_schema["paths"].values():
#         for method in path.values():
#             method.pop("security", None)

#     app.openapi_schema = openapi_schema
#     return app.openapi_schema


# app.openapi = custom_openapi

# -----------------------------------------
# Inactivity Session Timeout Middleware (3 minutes)
# Returns {"detail": "session_expired"} with 401 after 3 min of no activity.
# Frontend should intercept this and show a "Session expired" popup.
# -----------------------------------------
_INACTIVITY_SKIP_PREFIXES = (
    "/api/uploads",
    "/api/recommendations/popular",   # public endpoint used in SeShat no-cruise flow
)
# Auth routes that skip the inactivity middleware entirely.
# - session-check: skipped here so middleware doesn't reset the timer;
#                  the endpoint itself calls check_session_active() (read-only).
# - ping:          NOT listed here — goes through middleware so check_and_update_activity()
#                  resets the timer on real user activity.
_INACTIVITY_SKIP_AUTH_EXACT = {
    "/api/auth/session-check",                          # read-only — must NOT reset timer
    "/api/auth/login", "/api/auth/logout", "/api/auth/register",
    "/api/auth/forgot-password", "/api/auth/reset-password",
    "/api/auth/verify-otp", "/api/auth/verify-signup-otp",
    "/api/auth/google", "/api/auth/admin/login", "/api/auth/admin/forgot-password",
    "/api/auth/admin/reset-password", "/api/auth/admin/verify-otp",
    "/api/auth/send-otp", "/api/auth/resend-otp",
    "/api/auth/test/simulate-expiry", "/api/auth/test/reset-expiry",
    "/api/auth/test-expiry", "/api/auth/check-email",
    "/api/auth/security-question", "/api/auth/verify-security-answer",
    "/api/auth/security-question-reset",
}
_INACTIVITY_SKIP_EXACT = {"/", "/health", "/api/health"}

# Only enforce session inactivity on these admin/partner protected routes.
# Public data routes (destinations, durations, cruise-master read, etc.) pass through
# so the STP setup page never gets a surprise 401 when the admin navigates to it.
_INACTIVITY_PROTECTED_PREFIXES = (
    "/api/admin",
    "/api/partner",
    "/api/bookings",
    "/api/ai-itinerary",
    "/api/recommendations",
    # /api/seshat is intentionally PUBLIC — SeShat is a guest-facing assistant
    # (chat, search, booking lookups, refund status, nearby-cruise). It must NOT be
    # here; a stale/expired auth cookie would otherwise 401 every SeShat request
    # for a traveller whose session lapsed mid-conversation.
    # /api/trip-planner is intentionally PUBLIC — accessible to unauthenticated visitors.
    # It must NOT be in this list; a stale auth cookie would otherwise 401 every
    # session-creation request and cause session_key=undefined on the frontend.
)

from app.core.session_tracker import INACTIVITY_TIMEOUT_SECONDS  # 3 minutes of inactivity

# An active session is never cut off by the token's fixed lifetime: when less
# than this is left, the response carries a fresh token (same user and role).
_TOKEN_RENEW_WHEN_LEFT_SECONDS = 60 * 60


def _renew_token_if_due(token: str, response) -> None:
    try:
        from jose import jwt as _jose_jwt
        claims = _jose_jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except Exception:
        return
    exp = claims.get("exp")
    if not exp or exp - time.time() > _TOKEN_RENEW_WHEN_LEFT_SECONDS:
        return
    from app.core.security import security as _security
    from app.core.session_tracker import register_session
    data = {k: v for k, v in claims.items() if k not in ("exp", "iat", "nbf")}
    new_token = _security.create_access_token(data)
    register_session(new_token)
    response.set_cookie(
        key="access_token", value=new_token, httponly=True, secure=False,
        samesite="Lax", max_age=None, path="/",
    )


class InactivityTimeoutMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if path in _INACTIVITY_SKIP_EXACT or path in _INACTIVITY_SKIP_AUTH_EXACT or any(path.startswith(p) for p in _INACTIVITY_SKIP_PREFIXES):
            return await call_next(request)

        token = request.cookies.get("access_token")
        if not token:
            return await call_next(request)

        is_protected = any(path.startswith(p) for p in _INACTIVITY_PROTECTED_PREFIXES)

        if is_protected:
            # 1) Check JWT absolute expiry
            try:
                from jose import jwt as _jose_jwt
                from jose.exceptions import ExpiredSignatureError
                _jose_jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
            except ExpiredSignatureError:
                resp = JSONResponse(status_code=401, content={"detail": "session_expired"})
                resp.delete_cookie("session_expires", path="/")
                resp.delete_cookie("access_token", path="/")
                return resp
            except Exception:
                pass

            # 2) Check 30-minute inactivity tracker
            from app.core.session_tracker import check_and_update_activity
            if not check_and_update_activity(token):
                resp = JSONResponse(status_code=401, content={"detail": "session_expired"})
                resp.delete_cookie("session_expires", path="/")
                return resp
        else:
            # Non-protected route — reset timer only if session is still alive
            from app.core.session_tracker import check_and_update_activity, check_session_active
            if path == "/api/auth/ping":
                # ping must return 401 if already expired (don't resurrect dead sessions)
                if not check_session_active(token):
                    resp = JSONResponse(status_code=401, content={"detail": "session_expired"})
                    resp.delete_cookie("session_expires", path="/")
                    return resp
            if not check_and_update_activity(token):
                # Idle too long (e.g. the tab was closed): let this public
                # request through as a guest and drop the dead session cookie
                # so the next request can't quietly revive it.
                response = await call_next(request)
                response.delete_cookie("access_token", path="/")
                response.delete_cookie("session_expires", path="/")
                return response

        response = await call_next(request)
        _renew_token_if_due(token, response)
        response.set_cookie(
            key="session_expires",
            value=str(int(time.time()) + INACTIVITY_TIMEOUT_SECONDS),
            httponly=False,
            secure=False,
            samesite="lax",
            path="/",
        )
        return response


#=========================
#Oauth login middleweare
#=========================
app.add_middleware(
    SessionMiddleware,
    secret_key=settings.SECRET_KEY, same_site="lax", https_only=False
)

app.add_middleware(InactivityTimeoutMiddleware)

# ── Booking / Payment / Wallet auth gate ─────────────────────────────────────
# Must be registered AFTER InactivityTimeoutMiddleware so booking paths are
# checked for a valid traveler JWT before any route handler runs.
from app.middleware.booking_auth_middleware import BookingAuthMiddleware  # noqa: E402
app.add_middleware(BookingAuthMiddleware)

# ── Unexpected errors → a JSON 500 the browser can read ─────────────────────
# Registered just inside CORSMiddleware: FastAPI's own 500 for an unhandled
# error is sent from outside it, without CORS headers, so the browser showed
# a CORS error / "Failed to fetch" instead of the message. The traceback is
# logged as before.
class UnhandledErrorMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def send_tracking(message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, send_tracking)
        except Exception as exc:
            logger.exception("Unhandled error on %s %s", scope.get("method"), scope.get("path"))
            if started:   # part of the response already went out
                raise
            response = JSONResponse(status_code=500, content={
                "detail": f"Something went wrong on the server ({type(exc).__name__}). Please try again; "
                          "if it keeps happening, check the backend logs.",
            })
            await response(scope, receive, send)


app.add_middleware(UnhandledErrorMiddleware)

# -----------------------------------------
# CORS Configuration
# -----------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# -----------------------------------------
# Static File Configuration
# -----------------------------------------
os.makedirs("uploads/profiles", exist_ok=True)
os.makedirs("uploads/cruises", exist_ok=True)
os.makedirs("uploads/requests", exist_ok=True)
os.makedirs("media/etickets",     exist_ok=True)
os.makedirs("media/etickets/pdf", exist_ok=True)

from app.services import storage as _storage  # noqa: E402

# Every upload folder (cruise_images, cruises, profiles, requests,
# travel_styles, video, media/etickets/pdf) — on the disk, or in the S3 bucket;
# only missing ones are made, nothing that's there is touched
_made = _storage.ensure_folders()
if _made:
    logger.info("✅ Created storage folder(s): %s", ", ".join(_made))

# E-ticket QR images are drawn when shown (only the PDF is stored): their URL is
# answered ahead of the /api/media files, and QR files saved before are removed
from app.api import eticket_api as _eticket_api  # noqa: E402
app.include_router(_eticket_api.qr_router)
try:
    from app.services.eticket_pdf_service import remove_stored_qr_images
    _qr_removed = remove_stored_qr_images()
    if _qr_removed:
        logger.info("✅ Removed %s stored e-ticket QR image(s) — only PDFs are kept", _qr_removed)
except Exception as _e:
    logger.warning("Couldn't remove stored e-ticket QR images: %s", _e)

if _storage.s3_enabled():
    # Files live in the S3 bucket (STORAGE_BACKEND=s3): the same URLs, each file
    # streamed from it by the server — range requests (video seeking) and
    # browser caching included (app/services/storage.py)
    @app.api_route("/api/uploads/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def _s3_api_uploads(path: str, request: Request):
        return _storage.response(f"uploads/{path}", request.method, request.headers.get("range"))

    @app.api_route("/uploads/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def _s3_uploads(path: str, request: Request):
        return _storage.response(f"uploads/{path}", request.method, request.headers.get("range"))

    @app.api_route("/api/media/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def _s3_media(path: str, request: Request):
        return _storage.response(f"media/{path}", request.method, request.headers.get("range"))

    logger.info("✅ Uploads and media are served from S3 bucket %s", os.getenv("S3_BUCKET"))
else:
    app.mount("/api/uploads", StaticFiles(directory="uploads"), name="api_uploads")
    app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")  # nginx strips /api prefix
    app.mount("/api/media", StaticFiles(directory="media"), name="api_media")


# ─────────────────────────────────────────────────────────────────────────────
# All API routes grouped under /api  (nginx: location /api/ → proxy_pass :8000)
# Adding a new module in future? Just include it here — nginx needs no changes.
# ─────────────────────────────────────────────────────────────────────────────
from fastapi import APIRouter as _APIRouter
_api = _APIRouter(prefix="/api")

# Auth & users
_api.include_router(auth.router,             prefix="/auth",            tags=["Authentication"])
_api.include_router(admin_dashboard.router,  prefix="/admin",           tags=["Admin"])
_api.include_router(partner.router,          prefix="/partner",         tags=["Partner"])

# Help & Support routers. Support tickets are admin-only (admin_support); the
# partner-facing ticket API (app/api/partner_support.py) is intentionally not
# mounted — partners reach iCruise through the support chat instead.
_api.include_router(traveler_support.router, prefix="/traveler",        tags=["Traveler - Help & Support"])
_api.include_router(admin_support.router,    prefix="/admin/support",   tags=["Admin - Help & Support"])

from app.api import announcements_public
_api.include_router(announcements_public.router, tags=["Announcements (Public)"])

_api.include_router(partner_dashboard.router, prefix="/partner",         tags=["Partner Dashboard"])
_api.include_router(countries_api.router,    tags=["Countries"])
_api.include_router(cruises.router,          prefix="/cruises",         tags=["Cruises"])

# Metadata management
_api.include_router(destination.router)                                  # /api/destinations
_api.include_router(duration_api.router)                                 # /api/durations
_api.include_router(budget_categories.router)                            # /api/budget_categories
_api.include_router(travel_style_api.router)                             # /api/travel-styles

# Smart Trip Planner
_api.include_router(trip_planner_api.router)                             # /api/trip-planner

# Bookings
_api.include_router(booking_api.router)                                  # /api/bookings

# Traveler direct booking (no login required)
_api.include_router(traveler_booking_api.router)                         # /api/traveler/...

# SeShat AI
_api.include_router(seshat_api.router)                                   # /api/seshat

# Cruise Master & Mapping (router routes already include /cruise-master in their paths)
_api.include_router(cruise_master.router,                               tags=["Cruise Master"])
_api.include_router(cruise_mapping_api.router, prefix="/cruise-mappings", tags=["Cruise Mapping"])
_api.include_router(Cruise_mapping_table.router,                          tags=["Cruise Mapping Table (Debug)"])

# Price Overrides
_api.include_router(price_override_api.router, prefix="/admin",         tags=["Price Overrides"])

# Recommendations
_api.include_router(recommendations_api.router)                          # /api/recommendations
_api.include_router(sprint4_recommendations.router)                      # /api/recommendations (Sprint 4)

# AI Itinerary
_api.include_router(ai_itinerary_api.router)                             # /api/ai-itinerary

# Sprint 5
_api.include_router(discount_api.router)                                 # /api/discount
_api.include_router(traveler_details_api.router)                         # /api/trip-planner/traveler-details
_api.include_router(booking_summary_api.router)                          # /api/booking-summary
_api.include_router(booking_dashboard_api.router)                        # /api/booking-dashboard
_api.include_router(cabin_api.router)                                    # /api/cabins
_api.include_router(stripe_api.router)                                   # /api/payments/stripe
_api.include_router(wallet.router)                                       # /api/wallet
_api.include_router(eticket_api.router)                                  # /api/etickets

# Admin: Partner Management, Commission Rules, Booking Refunds
_api.include_router(partner_management.router, prefix="/admin/partners", tags=["Partner Management"])
_api.include_router(commission_api.router,      prefix="/commissions",   tags=["Commission Rules"])
_api.include_router(booking_refund_api.router,  prefix="/booking-refunds", tags=["Booking Refunds"])
_api.include_router(revenue_api.router,         prefix="/revenue",       tags=["Revenue & Commission"])
_api.include_router(alert_notification_api.router, prefix="/notification", tags=["Alerts & Notifications"])
_api.include_router(payment_reconciliation_api.router, prefix="/payments/reconciliation", tags=["Payment Reconciliation"])
_api.include_router(booking_insights_api.router, prefix="/booking-insights", tags=["Booking Insights"])
_api.include_router(cruise_change_request_api.partner_router, prefix="/partner", tags=["Cruise Requests (Partner)"])
_api.include_router(cruise_change_request_api.admin_router,   prefix="/admin",   tags=["Cruise Requests (Admin)"])
_api.include_router(push_api.router)                                      # /api/push
_api.include_router(rating_api.router)                                    # /api/ratings
_api.include_router(chat_api.router, prefix="/chat", tags=["Chat"])       # /api/chat
_api.include_router(amenity_api.router)                                   # /api/amenities
_api.include_router(deck_api.router)                                      # /api/decks
_api.include_router(cabins_aminites_api.router)                           # /api/cabin_aminites
_api.include_router(partner_account_api.router)                           # /api/partner_account
_api.include_router(agency_api.router, prefix="/admin/agencies", tags=["Agency Management"])  # /api/admin/agencies
_api.include_router(distribution_api.router)                              # /api/distribution (agencies, API key)
_api.include_router(inventory_api.router)                                 # /api/inventory


# Mount the common API router
app.include_router(_api)

@app.get("/api/health")
def health():
    return {"status": "ok", "message": "iCruise API healthy 🚀"}


@app.get("/api/app-config")
def app_config():
    """Public switches the frontend needs at start-up (no secrets)."""
    from app.services.cruise_schedule import past_dates_allowed
    return {"allow_past_dates": past_dates_allowed()}


# -----------------------------------------
# Startup Sync: cruise_master + STP items status ↔ main cruise listing
# Fixes any stale statuses left over from before cascade logic was added.
# -----------------------------------------
def _sync_stp_from_listing():
    """Startup sync: align STP cruise_master + destinations with main cruise listing by NAME.
    - Orphan cruise_masters (no matching listing cruise) are hard-deleted
    - cruise_master active ↔ any active listing cruise with same name
    - destination  active ↔ any active listing cruise with same destination text
    - cruise_mappings is_active follows cruise_master status
    """
    try:
        from app.db.session import SessionLocal
        from sqlalchemy import func as sqlfunc
        from app.models.cruise import Cruise, CruiseStatusEnum
        from app.models.cruise_master import CruiseMaster, CruiseMasterStatusEnum
        from app.models.destination import Destination
        from app.models.cruise_mapping import CruiseMapping

        db = SessionLocal()
        try:
            changed = 0

            # Build set of all non-deleted cruise LINES in the listing (lowercase)
            listing_rows = (
                db.query(sqlfunc.lower(sqlfunc.trim(Cruise.cruiseLine)))
                .filter(Cruise.is_deleted == False, Cruise.cruiseLine != None, Cruise.cruiseLine != "")
                .distinct().all()
            )
            listing_names = {r[0] for r in listing_rows if r[0]}

            # ── Cruise Masters ───────────────────────────────────────────────
            for cm in db.query(CruiseMaster).all():
                cm_name_lower = cm.cruise_name.lower().strip()

                # Hard-delete orphans (no matching listing cruise line at all)
                if cm_name_lower not in listing_names:
                    db.query(CruiseMapping).filter(CruiseMapping.cruise_id == cm.id).delete()
                    db.delete(cm)
                    changed += 1
                    continue

                # Per-cruise matching: use listing_cruise_name if set.
                # Trim + lowercase both sides — Cruise.cruiseName/cruiseLine often carry
                # incidental leading/trailing whitespace from the admin form, while
                # cm.cruise_name/listing_cruise_name are stored already-stripped, so a
                # naive == comparison would falsely mark a perfectly valid mapping inactive.
                q = db.query(Cruise).filter(
                    sqlfunc.lower(sqlfunc.trim(Cruise.cruiseLine)) == cm_name_lower,
                    Cruise.Status == CruiseStatusEnum.ACTIVE,
                    Cruise.is_deleted == False,
                )
                if cm.listing_cruise_name:
                    q = q.filter(
                        sqlfunc.lower(sqlfunc.trim(Cruise.cruiseName))
                        == cm.listing_cruise_name.strip().lower()
                    )
                has_active = q.count() > 0
                expected = CruiseMasterStatusEnum.ACTIVE if has_active else CruiseMasterStatusEnum.INACTIVE
                if cm.status != expected:
                    cm.status = expected
                    changed += 1
                db.query(CruiseMapping).filter(
                    CruiseMapping.cruise_id == cm.id
                ).update({"is_active": has_active})

            # ── Destinations ─────────────────────────────────────────────────
            # NOTE: Destination active/inactive is managed ONLY by admin actions.
            # Do NOT auto-sync here — it would override admin settings on every restart.

            db.commit()
            logger.info(f"✅ STP sync: {changed} items updated/cleaned from main cruise listing")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ STP sync skipped: {e}")

_sync_timer = threading.Timer(5, _sync_stp_from_listing)
_sync_timer.daemon = True
_sync_timer.start()
logger.info("✅ STP startup sync scheduled (runs 5s after startup)")


# -----------------------------------------
# Startup Discount backfill: create a discount entry for every cruise that
# doesn't have one yet, and sync status for those that do.
# Runs 8s after boot (after STP sync completes).
# -----------------------------------------
def _backfill_discount_entries():
    """Ensure every non-deleted cruise has exactly one cruise_discount row."""
    try:
        from app.db.session import SessionLocal
        from app.models.cruise import Cruise, CruiseStatusEnum
        from app.models.discount import Discount

        db = SessionLocal()
        try:
            cruises = db.query(Cruise).filter(Cruise.is_deleted != True).all()
            created = 0
            synced  = 0
            for c in cruises:
                disc = db.query(Discount).filter(Discount.cruise_id == c.id).first()
                expected_status = "active" if c.Status == CruiseStatusEnum.ACTIVE else "inactive"
                if not disc:
                    db.add(Discount(cruise_id=c.id, discount=0.0, status=expected_status))
                    created += 1
                elif disc.status != expected_status:
                    disc.status = expected_status
                    synced += 1
            db.commit()
            logger.info(f"✅ Discount backfill: {created} created, {synced} status-synced")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Discount backfill skipped: {e}")

_discount_backfill_timer = threading.Timer(8, _backfill_discount_entries)
_discount_backfill_timer.daemon = True
_discount_backfill_timer.start()
logger.info("✅ Discount backfill scheduled (runs 8s after startup)")


# -----------------------------------------
# Startup Partner Profile backfill: ensure every User with role='partner'
# has a matching Partner profile row (company_name, status, access) so the
# admin Partner Management page has data for partners created before this
# feature existed.
# -----------------------------------------
def _backfill_partner_profiles():
    try:
        from app.db.session import SessionLocal
        from app.models.user import User
        from app.models.partner import Partner

        db = SessionLocal()
        try:
            partner_users = db.query(User).filter(User.role == "partner").all()
            created = 0
            for u in partner_users:
                if not db.query(Partner).filter(Partner.user_id == u.id).first():
                    db.add(Partner(user_id=u.id, company_name=u.full_name or ""))
                    created += 1
            if created:
                db.commit()
                logger.info(f"✅ Partner profile backfill: created {created} missing profile(s)")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Partner profile backfill skipped: {e}")

_partner_backfill_timer = threading.Timer(6, _backfill_partner_profiles)
_partner_backfill_timer.daemon = True
_partner_backfill_timer.start()
logger.info("✅ Partner profile backfill scheduled (runs 6s after startup)")


# -----------------------------------------
# Startup Arabic backfill: translate any cruise that has NULL Arabic fields
# Runs 15s after boot so it doesn't block startup or race with the STP sync.
# Safe to run on every restart — only touches rows where fields are NULL.
# -----------------------------------------
def _backfill_cruise_arabic():
    """
    Re-translate any cruise whose Arabic fields are either NULL or still contain
    plain English (which happens when deep_translator was missing at creation time
    and _translate() fell back to returning the original English string).
    """
    import re as _re

    def _needs_translation(ar_val, en_val):
        """True when the Arabic field is empty or contains no Arabic characters."""
        if not ar_val:
            return True
        # If the stored "Arabic" value has no Arabic script, it was never translated
        return not bool(_re.search(r"[؀-ۿ]", ar_val))

    def _ports_need_translation(ports_ar_json, ports_raw):
        """True when cruisePortNames_ar is missing, empty, or shorter than cruisePort."""
        if not (ports_raw or "").strip():
            return False
        if not ports_ar_json:
            return True
        try:
            import json as _json
            ar_list = _json.loads(ports_ar_json)
            if not isinstance(ar_list, list) or not ar_list:
                return True
            return not all(_re.search(r"[؀-ۿ]", p or "") for p in ar_list)
        except Exception:
            return True

    try:
        from app.db.session import SessionLocal
        from app.models.cruise import Cruise
        from app.utils.arabic_translator import translate_cruise_to_arabic, translate_ports_to_arabic

        db = SessionLocal()
        try:
            rows = db.query(Cruise).filter(Cruise.is_deleted == False).all()

            updated = 0
            for c in rows:
                needs = (
                    _needs_translation(c.cruiseName_ar,  c.cruiseName) or
                    _needs_translation(c.cruiseLine_ar,  c.cruiseLine) or
                    _needs_translation(c.Destination_ar, c.Destination) or
                    (bool((c.Description or "").strip()) and _needs_translation(c.Description_ar, c.Description)) or
                    (bool((c.shipName or "").strip()) and _needs_translation(c.shipName_ar, c.shipName)) or
                    _ports_need_translation(c.cruisePortNames_ar, c.cruisePort)
                )
                if not needs:
                    continue
                try:
                    ar = translate_cruise_to_arabic(
                        c.cruiseName  or "",
                        c.cruiseLine  or "",
                        c.Destination or "",
                        c.cruisePort  or "",
                        c.Description or "",
                        c.shipName    or "",
                    )
                    if _needs_translation(c.cruiseName_ar,  c.cruiseName)  and ar["cruise_name_ar"]:
                        c.cruiseName_ar  = ar["cruise_name_ar"]
                    if _needs_translation(c.cruiseLine_ar,  c.cruiseLine)  and ar["cruise_line_ar"]:
                        c.cruiseLine_ar  = ar["cruise_line_ar"]
                    if _needs_translation(c.Destination_ar, c.Destination) and ar["destination_ar"]:
                        c.Destination_ar = ar["destination_ar"]
                    if _needs_translation(c.cruisePort_ar,  c.cruisePort)  and ar["port_ar"]:
                        c.cruisePort_ar  = ar["port_ar"]
                    if (c.Description or "").strip() and _needs_translation(c.Description_ar, c.Description) and ar["description_ar"]:
                        c.Description_ar = ar["description_ar"]
                    if (c.shipName or "").strip() and _needs_translation(c.shipName_ar, c.shipName) and ar["ship_name_ar"]:
                        c.shipName_ar    = ar["ship_name_ar"]
                    if _ports_need_translation(c.cruisePortNames_ar, c.cruisePort):
                        c.cruisePortNames_ar = translate_ports_to_arabic(c.cruisePort or "")
                    updated += 1
                except Exception:
                    pass

            if updated:
                db.commit()
                logger.info(f"✅ Arabic backfill: fixed {updated} cruises")
            else:
                logger.info("✅ Arabic backfill: all cruises already translated")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Arabic backfill skipped: {e}")

_ar_timer = threading.Timer(15, _backfill_cruise_arabic)
_ar_timer.daemon = True
_ar_timer.start()
logger.info("✅ Arabic backfill scheduled (runs 15s after startup)")


def _backfill_user_names_arabic():
    """
    Heal two things for existing users, one-time:
    1. full_name that ended up mixed-script (e.g. saved before the profile-edit
       endpoint translated to English on save) — re-normalize to pure English.
    2. full_name_ar missing entirely — populate it so Arabic-UI users see their
       name in Arabic instead of falling back to the English value.

    IMPORTANT: Never overwrite an existing full_name_ar value — it may have
    been correctly transliterated by the fixed code or entered manually by the
    user.  Only fill in rows where the column is NULL or empty.

    Safe — never raises; skips a user on any per-row failure.
    """
    try:
        from app.utils.arabic_translator import translate_name_to_english, translate_name_to_arabic, is_arabic
        from app.models.user import User
        db = SessionLocal()
        try:
            users = db.query(User).filter(User.full_name.isnot(None)).all()
            updated = 0
            for u in users:
                try:
                    name = (u.full_name or "").strip()
                    if not name:
                        continue
                    if is_arabic(name):
                        english_name = translate_name_to_english(name) or name
                        if english_name != u.full_name:
                            u.full_name = english_name
                    else:
                        english_name = u.full_name
                    # Only populate full_name_ar when it is missing — never
                    # overwrite a value that is already present.
                    if not u.full_name_ar or not u.full_name_ar.strip():
                        u.full_name_ar = translate_name_to_arabic(english_name)
                        updated += 1
                except Exception:
                    pass
            if updated:
                db.commit()
                logger.info(f"✅ User name Arabic backfill: filled {updated} users")
            else:
                logger.info("✅ User name Arabic backfill: nothing to do")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ User name Arabic backfill skipped: {e}")

_user_ar_timer = threading.Timer(17, _backfill_user_names_arabic)
_user_ar_timer.daemon = True
_user_ar_timer.start()
logger.info("✅ User name Arabic backfill scheduled (runs 17s after startup)")


def _backfill_faq_arabic():
    """One-time: translate category/question/answer to Arabic for any FAQ
    created before these _ar columns existed, AND retry any row where the
    _ar field is just a copy of the English original — translate_to_arabic()
    returns the input text unchanged (not None/empty) when every translation
    fallback fails, so a row can look "already translated" while it never
    actually was. Re-attempting is cheap and self-corrects once the
    translation service is reachable."""
    try:
        from app.utils.arabic_translator import translate_to_arabic, is_arabic
        from app.models.Faq import FAQ
        db = SessionLocal()

        def _needs_translation(src, ar):
            src = (src or "").strip()
            if not src:
                return False
            if not ar or not ar.strip():
                return True
            # ar field is set but identical to the English source (or still
            # has no Arabic characters at all) => translation never happened.
            return ar.strip() == src or not is_arabic(ar)

        try:
            updated = 0
            for f in db.query(FAQ).all():
                try:
                    changed = False
                    if _needs_translation(f.category, f.category_ar):
                        new_ar = translate_to_arabic(f.category)
                        if new_ar and new_ar != f.category_ar:
                            f.category_ar = new_ar
                            changed = True
                    if _needs_translation(f.question, f.question_ar):
                        new_ar = translate_to_arabic(f.question)
                        if new_ar and new_ar != f.question_ar:
                            f.question_ar = new_ar
                            changed = True
                    if _needs_translation(f.answer, f.answer_ar):
                        new_ar = translate_to_arabic(f.answer)
                        if new_ar and new_ar != f.answer_ar:
                            f.answer_ar = new_ar
                            changed = True
                    if changed:
                        updated += 1
                except Exception:
                    pass
            if updated:
                db.commit()
                logger.info(f"✅ FAQ Arabic backfill: translated {updated} FAQs")
            else:
                logger.info("✅ FAQ Arabic backfill: nothing to do")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ FAQ Arabic backfill skipped: {e}")

_faq_ar_timer = threading.Timer(19, _backfill_faq_arabic)
_faq_ar_timer.daemon = True
_faq_ar_timer.start()
logger.info("✅ FAQ Arabic backfill scheduled (runs 19s after startup)")


def _backfill_booking_traveler_names_arabic():
    """One-time: translate traveler_name to Arabic for any booking created
    before the traveler_name_ar column existed (or created while a live
    translation call failed)."""
    try:
        from app.utils.arabic_translator import translate_name_to_arabic
        from app.models.booking import Booking
        db = SessionLocal()
        try:
            updated = 0
            for b in db.query(Booking).filter(
                Booking.traveler_name.isnot(None),
                (Booking.traveler_name_ar.is_(None)) | (Booking.traveler_name_ar == ""),
            ).all():
                try:
                    b.traveler_name_ar = translate_name_to_arabic(b.traveler_name)
                    updated += 1
                except Exception:
                    pass
            if updated:
                db.commit()
                logger.info(f"✅ Booking traveler-name Arabic backfill: translated {updated} bookings")
            else:
                logger.info("✅ Booking traveler-name Arabic backfill: nothing to do")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Booking traveler-name Arabic backfill skipped: {e}")

_booking_name_ar_timer = threading.Timer(21, _backfill_booking_traveler_names_arabic)
_booking_name_ar_timer.daemon = True
_booking_name_ar_timer.start()
logger.info("✅ Booking traveler-name Arabic backfill scheduled (runs 21s after startup)")


def _backfill_booking_english_fields():
    """One-time: normalize any booking whose traveler_name / departure_date /
    return_date still contains raw Arabic text (e.g. SeShat's "flexible dates"
    label, or a name that fell back to Arabic because a translation call
    failed at booking time) to English. Admin/partner views must only ever
    show English — Arabic is traveler-facing only."""
    try:
        from app.utils.arabic_translator import (
            translate_to_english, translate_name_to_english, translate_name_to_arabic,
            is_arabic, normalize_flexible_date_text, FLEXIBLE_DATE_CANONICAL,
        )
        from app.models.booking import Booking
        db = SessionLocal()

        def _normalize_date_field(val):
            """Returns the corrected value, or None if val is already fine."""
            if not val:
                return None
            marker = normalize_flexible_date_text(val)
            if marker and marker != val:
                return marker
            if "flexible" in val.lower() and val != FLEXIBLE_DATE_CANONICAL:
                # A generic-MT paraphrase of the flexible-dates marker (e.g.
                # "My appointments are flexible") — the traveler dashboard only
                # recognizes the exact canonical string, so re-normalize it.
                return FLEXIBLE_DATE_CANONICAL
            if is_arabic(val):
                english = translate_to_english(val)
                if english and english != val:
                    return english
            return None

        try:
            updated = 0
            for b in db.query(Booking).all():
                try:
                    changed = False
                    if b.traveler_name and is_arabic(b.traveler_name):
                        english_name = translate_name_to_english(b.traveler_name) or b.traveler_name
                        if english_name != b.traveler_name:
                            if not b.traveler_name_ar:
                                b.traveler_name_ar = translate_name_to_arabic(english_name)
                            b.traveler_name = english_name
                            changed = True
                    new_dep = _normalize_date_field(b.departure_date)
                    if new_dep:
                        b.departure_date = new_dep
                        changed = True
                    new_ret = _normalize_date_field(b.return_date)
                    if new_ret:
                        b.return_date = new_ret
                        changed = True
                    if changed:
                        updated += 1
                except Exception:
                    pass
            if updated:
                db.commit()
                logger.info(f"✅ Booking English-fields backfill: normalized {updated} bookings")
            else:
                logger.info("✅ Booking English-fields backfill: nothing to do")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Booking English-fields backfill skipped: {e}")

_booking_en_timer = threading.Timer(23, _backfill_booking_english_fields)
_booking_en_timer.daemon = True
_booking_en_timer.start()
logger.info("✅ Booking English-fields backfill scheduled (runs 23s after startup)")


def _backfill_booking_translation_garbage():
    """One-time: strip any booking name field that got a translation-service
    error page (Google/MyMemory rate-limit HTML) baked in as if it were real
    translated text, from before the failure-detection guard existed."""
    try:
        import re
        from app.utils.arabic_translator import contains_translation_garbage, translate_name_to_arabic
        from app.models.booking import Booking
        db = SessionLocal()
        try:
            updated = 0
            for b in db.query(Booking).all():
                try:
                    changed = False
                    if b.traveler_name and contains_translation_garbage(b.traveler_name):
                        cleaned = re.split(r"Error 500|500", b.traveler_name)[0].strip()
                        b.traveler_name = cleaned if cleaned else "Traveler"
                        changed = True
                    if b.traveler_name_ar and contains_translation_garbage(b.traveler_name_ar):
                        b.traveler_name_ar = translate_name_to_arabic(b.traveler_name) if b.traveler_name else None
                        changed = True
                    if changed:
                        updated += 1
                except Exception:
                    pass
            if updated:
                db.commit()
                logger.info(f"✅ Booking translation-garbage backfill: cleaned {updated} bookings")
            else:
                logger.info("✅ Booking translation-garbage backfill: nothing to do")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Booking translation-garbage backfill skipped: {e}")

_booking_garbage_timer = threading.Timer(25, _backfill_booking_translation_garbage)
_booking_garbage_timer.daemon = True
_booking_garbage_timer.start()
logger.info("✅ Booking translation-garbage backfill scheduled (runs 25s after startup)")


def _backfill_booking_cabin_type_english():
    """One-time: normalize any booking's cabin_type stored in Arabic back to
    English. cabin_type is a free-text column — a booking created on an
    Arabic session before this field was English-only can end up with the
    Arabic cabin name saved directly. Admin/partner views must only ever show
    English (Arabic is traveler-facing only), so fix it at the source."""
    try:
        from app.utils.arabic_translator import is_arabic, translate_to_english
        from app.models.booking import Booking
        EN_CABIN_TYPE = {"قياسي": "Standard", "ديلوكس": "Deluxe", "جناح": "Suite"}
        db = SessionLocal()
        try:
            updated = 0
            for b in db.query(Booking).all():
                try:
                    if not b.cabin_type or not is_arabic(b.cabin_type):
                        continue
                    key = b.cabin_type.replace("كبينة", "").strip()
                    english = EN_CABIN_TYPE.get(key) or translate_to_english(b.cabin_type)
                    if english and english != b.cabin_type:
                        b.cabin_type = english
                        updated += 1
                except Exception:
                    pass
            if updated:
                db.commit()
                logger.info(f"✅ Booking cabin_type English backfill: normalized {updated} bookings")
            else:
                logger.info("✅ Booking cabin_type English backfill: nothing to do")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Booking cabin_type English backfill skipped: {e}")

_booking_cabin_en_timer = threading.Timer(27, _backfill_booking_cabin_type_english)
_booking_cabin_en_timer.daemon = True
_booking_cabin_en_timer.start()
logger.info("✅ Booking cabin_type English backfill scheduled (runs 27s after startup)")


def _backfill_support_ticket_issue_english():
    """One-time: normalize any support ticket's issue/description to English.
    Travelers can raise tickets in Arabic or English, but admin/partner ticket
    views must only ever show English — this was stored raw before the
    create-time translation fix in traveler_support_service.py."""
    try:
        from app.utils.arabic_translator import is_arabic, translate_to_english
        from app.models.support_ticket import SupportTicket
        db = SessionLocal()
        try:
            updated = 0
            for t in db.query(SupportTicket).all():
                try:
                    if not t.issue or not is_arabic(t.issue):
                        continue
                    english = translate_to_english(t.issue)
                    if english and english != t.issue:
                        t.issue = english
                        updated += 1
                except Exception:
                    pass
            if updated:
                db.commit()
                logger.info(f"✅ Support ticket English backfill: normalized {updated} tickets")
            else:
                logger.info("✅ Support ticket English backfill: nothing to do")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Support ticket English backfill skipped: {e}")

_ticket_en_timer = threading.Timer(29, _backfill_support_ticket_issue_english)
_ticket_en_timer.daemon = True
_ticket_en_timer.start()
logger.info("✅ Support ticket English backfill scheduled (runs 29s after startup)")


# -----------------------------------------
# Password expiry notices for travelers (see app/services/password_expiry_service.py):
# one warning (TEST: 16 h after their last password sign-in) and one "expired"
# notice (TEST: 24 h) — email + push each, sent once per sign-in. Runs every
# minute; every notice is claimed in the database first, so several workers
# running this job never send the same notice twice.
# -----------------------------------------
def _run_password_expiry_notices():
    from app.services.password_expiry_service import CHECK_EVERY_SECONDS, run_password_expiry_notices
    try:
        from app.db.session import SessionLocal
        db = SessionLocal()
        try:
            sent = run_password_expiry_notices(db)
            if sent["warning"] or sent["expired"]:
                logger.info(f"✅ Password expiry notices sent: {sent}")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"❌ Password expiry notice job error: {e}")
    finally:
        t = threading.Timer(CHECK_EVERY_SECONDS, _run_password_expiry_notices)
        t.daemon = True
        t.start()

_password_expiry_timer = threading.Timer(60, _run_password_expiry_notices)
_password_expiry_timer.daemon = True
_password_expiry_timer.start()
logger.info("✅ Password expiry notice job scheduled (every 60s)")

# -----------------------------------------
# Notification cleanup job (TEST: every 60s, deletes read notifications
# older than 5 minutes = 15 days in production — see READ_TTL in
# app/services/notification_service.py)
# -----------------------------------------
_NOTIFICATION_PURGE_INTERVAL = 60

def _run_notification_purge():
    try:
        from app.db.session import SessionLocal
        from app.services.notification_service import NotificationService

        db = SessionLocal()
        try:
            deleted = NotificationService(db).purge_expired_read()
            if deleted:
                logger.info(f"✅ Purged {deleted} expired read notification(s)")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"❌ Notification purge job error: {e}")
    finally:
        t = threading.Timer(_NOTIFICATION_PURGE_INTERVAL, _run_notification_purge)
        t.daemon = True
        t.start()

_notification_purge_timer = threading.Timer(_NOTIFICATION_PURGE_INTERVAL, _run_notification_purge)
_notification_purge_timer.daemon = True
_notification_purge_timer.start()
logger.info("✅ Notification purge job scheduled (every 60s)")

# -----------------------------------------
# Push notification rule 1 — departure reminder, every 8h during the last
# 2 days before departure.
#
# Checked every 30 minutes so the "every 8h" spacing is only ever off by a
# few minutes at worst, without hammering the DB on a tighter loop. A confirmed
# booking with a logged-in traveler (user_id set — guest bookings have nobody
# to push to) whose departure is 0-2 days out, and whose last reminder (if any)
# was sent 8+ hours ago, gets one now.
# -----------------------------------------
_DEPARTURE_REMINDER_INTERVAL = 30 * 60          # 30 minutes
_DEPARTURE_REMINDER_WINDOW_DAYS = 2             # "last 2 days" before departure
_DEPARTURE_REMINDER_SPACING = timedelta(hours=8)

def _run_departure_reminder_check():
    try:
        from app.db.session import SessionLocal
        from app.models.booking import Booking
        from app.services.booking_refund_service import _parse_departure_date
        from app.services.push_service import notify_departure_reminder

        db = SessionLocal()
        try:
            now = datetime.now(timezone.utc)
            today = now.date()

            candidates = (
                db.query(Booking)
                .filter(
                    Booking.booking_status == "confirmed",
                    Booking.user_id.isnot(None),
                    Booking.departure_date.isnot(None),
                )
                .all()
            )
            sent_count = 0
            for booking in candidates:
                departure = _parse_departure_date(booking.departure_date)
                if not departure:
                    continue  # unparseable / "flexible dates" — nothing to count down to
                days_out = (departure - today).days
                if days_out < 0 or days_out > _DEPARTURE_REMINDER_WINDOW_DAYS:
                    continue
                last_sent = booking.last_departure_reminder_at
                if last_sent is not None:
                    if last_sent.tzinfo is None:
                        last_sent = last_sent.replace(tzinfo=timezone.utc)
                    if now - last_sent < _DEPARTURE_REMINDER_SPACING:
                        continue
                if notify_departure_reminder(db, booking):
                    sent_count += 1
            if sent_count:
                logger.info(f"✅ Departure-reminder push sent for {sent_count} booking(s)")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"❌ Departure reminder job error: {e}")
    finally:
        t = threading.Timer(_DEPARTURE_REMINDER_INTERVAL, _run_departure_reminder_check)
        t.daemon = True
        t.start()

_departure_reminder_timer = threading.Timer(_DEPARTURE_REMINDER_INTERVAL, _run_departure_reminder_check)
_departure_reminder_timer.daemon = True
_departure_reminder_timer.start()
logger.info("✅ Departure reminder push job scheduled (every 30 min)")

# Email sending on or off — the mail server login is checked once at startup
# (in the background, so startup never waits on it; a startup event, so test
# clients never reach the real mail server). A Gmail App Password that Google
# revoked made every email fail with only "EMAIL ERROR" in the log.
def _check_email_login():
    try:
        from app.services.email_service import check_email_login
        problem = check_email_login()
        if problem:
            logger.error(f"❌ Emails are OFF: {problem}")
        else:
            logger.info("✅ Emails: mail server login OK")
    except Exception:
        logger.exception("Couldn't check the email setup")


@app.on_event("startup")
def _check_email_login_on_startup():
    threading.Thread(target=_check_email_login, daemon=True).start()

# Push notifications on or off — and why off (otherwise every push just
# silently never arrives)
try:
    from app.services.push_service import problem as _push_problem
    if _push_problem():
        logger.error(f"❌ Push notifications are OFF: {_push_problem()}")
    else:
        logger.info("✅ Push notifications are ON")
except Exception:
    logger.exception("Couldn't check the push notification setup")

# -----------------------------------------
# Partner Payouts — Auto Pay scheduled for a payment date (the day before the
# sailing departs: PARTNER_PAYOUT_DAYS_BEFORE_SAILING) is paid through Stripe
# once that date comes — the first check after midnight, so the morning of that
# day. Checked every 30 minutes; each payment re-checks the partner's
# payout details first (app/services/partner_payout_schedule_service.py).
# -----------------------------------------
_PARTNER_AUTOPAY_INTERVAL = 30 * 60          # 30 minutes

def _run_partner_autopay_check():
    try:
        from app.db.session import SessionLocal
        from app.services.partner_payout_schedule_service import PartnerPayoutScheduleService

        db = SessionLocal()
        try:
            paid = PartnerPayoutScheduleService(db).run_due_autopays()
            if paid:
                logger.info(f"✅ Partner Auto Pay paid {paid} scheduled payment(s)")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"❌ Partner Auto Pay job error: {e}")
    finally:
        t = threading.Timer(_PARTNER_AUTOPAY_INTERVAL, _run_partner_autopay_check)
        t.daemon = True
        t.start()

_partner_autopay_timer = threading.Timer(_PARTNER_AUTOPAY_INTERVAL, _run_partner_autopay_check)
_partner_autopay_timer.daemon = True
_partner_autopay_timer.start()
logger.info("✅ Partner Auto Pay job scheduled (every 30 min)")

# -----------------------------------------
# E-tickets — every confirmed booking's PDF + QR stay in media/etickets until
# its sailing is over; from the day after the sailing returns they're deleted
# (app/services/eticket_pdf_service.py). Checked every hour.
# -----------------------------------------
_ETICKET_CLEANUP_INTERVAL = 60 * 60          # 1 hour

def _run_eticket_cleanup():
    try:
        from app.db.session import SessionLocal
        from app.services.eticket_pdf_service import delete_completed_sailing_etickets

        db = SessionLocal()
        try:
            removed = delete_completed_sailing_etickets(db)
            if removed:
                logger.info(f"✅ Deleted the e-tickets of {removed} completed sailing booking(s)")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"❌ E-ticket cleanup job error: {e}")
    finally:
        t = threading.Timer(_ETICKET_CLEANUP_INTERVAL, _run_eticket_cleanup)
        t.daemon = True
        t.start()

_eticket_cleanup_timer = threading.Timer(5 * 60, _run_eticket_cleanup)   # first run 5 min after start
_eticket_cleanup_timer.daemon = True
_eticket_cleanup_timer.start()
logger.info("✅ E-ticket cleanup job scheduled (every hour)")

# -----------------------------------------
# Push notification rule 6 — date-rollover safety net.
#
# upsert_override()/DiscountService.update() already push immediately when an
# admin activates something that starts today. This job exists ONLY for the
# case those two miss: a price override or discount scheduled for a FUTURE
# start_date, where nobody touches the row again once that date arrives —
# without this job, "the calendar rolled over" would never fire anything.
# Hourly is frequent enough that a date-rollover is never off by more than an
# hour, without re-scanning on every request.
# -----------------------------------------
_PRICE_ACTIVATION_CHECK_INTERVAL = 60 * 60  # 1 hour

def _run_price_activation_check():
    try:
        from app.db.session import SessionLocal
        from app.services.price_override import PriceOverrideService
        from app.services.discount_service import DiscountService

        db = SessionLocal()
        try:
            checked = PriceOverrideService(db).check_pending_activations()
            checked += DiscountService(db).check_pending_activations()
            if checked:
                logger.info(f"✅ Price-activation check examined {checked} pending row(s)")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"❌ Price activation check job error: {e}")
    finally:
        t = threading.Timer(_PRICE_ACTIVATION_CHECK_INTERVAL, _run_price_activation_check)
        t.daemon = True
        t.start()

_price_activation_timer = threading.Timer(_PRICE_ACTIVATION_CHECK_INTERVAL, _run_price_activation_check)
_price_activation_timer.daemon = True
_price_activation_timer.start()
logger.info("✅ Price activation push job scheduled (every 1 hour)")


# ── Saved cruises: booking closed / open again pushes ─────────────────────────
# Booking closes as time passes (a cruise's last sailing on sale sets sail), so
# this sweeps every active cruise hourly; reopening is also pushed right away
# when the admin saves a next sailing (app/services/booking_status_alerts.py).
_BOOKING_STATUS_CHECK_INTERVAL = 60 * 60


def _run_booking_status_check():
    try:
        from app.db.session import SessionLocal
        from app.services.booking_status_alerts import check_all_booking_statuses

        db = SessionLocal()
        try:
            sent = check_all_booking_statuses(db)
            if sent:
                logger.info(f"✅ Booking status check sent {sent} push(es)")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"❌ Booking status check job error: {e}")
    finally:
        t = threading.Timer(_BOOKING_STATUS_CHECK_INTERVAL, _run_booking_status_check)
        t.daemon = True
        t.start()


# First run shortly after startup (records each cruise's state), then hourly
_booking_status_timer = threading.Timer(90, _run_booking_status_check)
_booking_status_timer.daemon = True
_booking_status_timer.start()
logger.info("✅ Booking status push job scheduled (every 1 hour)")

# ── One-time startup: backfill missing Arabic translations ────────────────────
def _backfill_arabic_translations():
    """Translate any existing records that have null _ar columns."""
    try:
        from app.db.session import SessionLocal
        from app.utils.ar_translate import translate_to_arabic
        from app.utils.arabic_translator import translate_cruise_to_arabic, translate_ports_to_arabic
        from app.models.destination import Destination
        from app.models.duration import Duration
        from app.models.travel_style import TravelStyle
        from app.models.budget_category import BudgetCategory
        from app.models.cruise import Cruise

        db = SessionLocal()
        try:
            changed = 0

            # Destinations
            for d in db.query(Destination).filter(
                Destination.name_ar == None, Destination.is_deleted != True
            ).all():
                ar = translate_to_arabic(d.name, static_only=True)
                if ar:
                    d.name_ar = ar
                    changed += 1

            # Durations
            for d in db.query(Duration).filter(
                Duration.category_name_ar == None
            ).all():
                ar = translate_to_arabic(d.category_name, static_only=True)
                if ar:
                    d.category_name_ar = ar
                    changed += 1

            # Travel styles
            for s in db.query(TravelStyle).filter(
                TravelStyle.name_ar == None, TravelStyle.is_deleted != True
            ).all():
                ar = translate_to_arabic(s.name, static_only=True)
                if ar:
                    s.name_ar = ar
                    changed += 1

            # Budget categories
            for b in db.query(BudgetCategory).filter(
                BudgetCategory.category_name_ar == None
            ).all():
                ar = translate_to_arabic(b.category_name, static_only=True)
                if ar:
                    b.category_name_ar = ar
                    changed += 1

            # Cruises — use static_only to avoid blocking HTTP calls at startup
            for c in db.query(Cruise).filter(
                Cruise.is_deleted == False,
                Cruise.cruiseName_ar == None,
            ).all():
                try:
                    ar = translate_cruise_to_arabic(
                        c.cruiseName or "", c.cruiseLine or "",
                        c.Destination or "", c.cruisePort or "",
                        c.Description or "", c.shipName or "",
                    )
                    c.cruiseName_ar  = ar["cruise_name_ar"] or c.cruiseName_ar
                    c.cruiseLine_ar  = ar["cruise_line_ar"] or c.cruiseLine_ar
                    c.Destination_ar = ar["destination_ar"] or c.Destination_ar
                    c.cruisePort_ar  = ar["port_ar"]        or c.cruisePort_ar
                    c.Description_ar = ar["description_ar"] or c.Description_ar
                    c.shipName_ar    = ar["ship_name_ar"]    or c.shipName_ar
                    c.cruisePortNames_ar = translate_ports_to_arabic(c.cruisePort or "") or c.cruisePortNames_ar
                    changed += 1
                except Exception:
                    pass

            if changed:
                db.commit()
                logger.info(f"✅ Arabic backfill: translated {changed} records")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"⚠️ Arabic backfill skipped: {e}")

_arabic_backfill_timer = threading.Timer(90, _backfill_arabic_translations)
_arabic_backfill_timer.daemon = True
_arabic_backfill_timer.start()
logger.info("✅ Arabic translation backfill scheduled (runs once at startup)")