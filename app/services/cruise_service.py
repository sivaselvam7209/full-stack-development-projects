from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from typing import Optional
from datetime import date, datetime
from app.models.cruise import Cruise, CruiseStatusEnum
from app.schemas.cruise import CruiseAvailabilityUpdate

from app.repositories.cruise_repository import CruiseRepository

# --- Sprint 9A: cabin/amenity/deck builder (admin + partner) --------------
from app.models.deck import Deck
from app.models.amenity import Amenity
from app.models.cabin_amenities import CabinAmenity
from app.models.cabin import Cabin
from app.models.user import User
from app.schemas.cabin import Cabin_aminites, Cabin_aminites_Update
from app.repositories.cabin_repository import CabinRepository
from app.repositories.base_repository import BaseRepository


def _ilike(col, val: str):
    """Case-insensitive, whitespace-trimmed column comparison (works on PostgreSQL & SQLite)."""
    from sqlalchemy import func
    return func.lower(func.trim(col)) == val.lower().strip()


def _find_cruise_master(db, cruise_line: str, cruise_name: str):
    """Case-insensitive lookup of cruise_master by (cruise_line + listing_cruise_name).
    Falls back to matching only by cruise_line for legacy entries where listing_cruise_name is NULL."""
    from app.models.cruise_master import CruiseMaster
    # 1. Preferred: both cruise LINE and listing cruise NAME match (case-insensitive)
    cm = db.query(CruiseMaster).filter(
        _ilike(CruiseMaster.cruise_name, cruise_line),
        _ilike(CruiseMaster.listing_cruise_name, cruise_name),
    ).first()
    if cm:
        return cm
    # 2. Legacy fallback: listing_cruise_name was never set (NULL) — match by line only
    cm = db.query(CruiseMaster).filter(
        _ilike(CruiseMaster.cruise_name, cruise_line),
        CruiseMaster.listing_cruise_name == None,
    ).first()
    return cm


def _find_destination(db, dest_name: str, cruise_name: str):
    """Case-insensitive lookup of STP destination(s) by (name + cruise_name).
    Falls back to name-only for legacy entries where cruise_name is NULL."""
    from app.models.destination import Destination as DestinationModel
    # 1. Preferred: both destination name and cruise_name match (case-insensitive)
    exact = db.query(DestinationModel).filter(
        _ilike(DestinationModel.name, dest_name),
        _ilike(DestinationModel.cruise_name, cruise_name),
        DestinationModel.is_deleted != True,
    ).all()
    if exact:
        return exact
    # 2. Legacy fallback: cruise_name was never set (NULL)
    return db.query(DestinationModel).filter(
        _ilike(DestinationModel.name, dest_name),
        DestinationModel.cruise_name == None,
        DestinationModel.is_deleted != True,
    ).all()


def _other_active_cruises_for_dest(db, dest_name: str, exclude_cruise_id: int) -> bool:
    """Return True if at least one OTHER active, non-deleted cruise uses this destination name."""
    return db.query(Cruise).filter(
        Cruise.id != exclude_cruise_id,
        Cruise.is_deleted == False,
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        _ilike(Cruise.Destination, dest_name),
    ).first() is not None


def _other_active_cruises_for_line(db, cruise_line: str, exclude_cruise_id: int) -> bool:
    """Return True if at least one OTHER active, non-deleted cruise uses this cruise line."""
    return db.query(Cruise).filter(
        Cruise.id != exclude_cruise_id,
        Cruise.is_deleted == False,
        Cruise.Status == CruiseStatusEnum.ACTIVE,
        _ilike(Cruise.cruiseLine, cruise_line),
    ).first() is not None


def _sync_stp_by_name(db: Session, cruise: Cruise, going_inactive: bool):
    """Cascade cruise active/inactive to STP cruise_master, destinations, cruise_mappings.

    - Uses case-insensitive matching so casing differences between tables never break the sync.
    - When going INACTIVE: only deactivates shared (NULL cruise_name) STP entries if no other
      active cruise still uses them, preventing false deactivations.
    - When going ACTIVE: always activates the per-cruise STP entries.
    """
    from app.models.cruise_master import CruiseMasterStatusEnum
    from app.models.cruise_mapping import CruiseMapping

    cruise_line = (cruise.cruiseLine  or "").strip()
    dest_name   = (cruise.Destination or "").strip()
    cruise_name = (cruise.cruiseName  or "").strip()

    if going_inactive:
        # ── Cruise Master → INACTIVE ─────────────────────────────────────────
        if cruise_line:
            cm = _find_cruise_master(db, cruise_line, cruise_name)
            if cm:
                # For shared (legacy) cruise_master with no listing_cruise_name,
                # only deactivate if no other active cruise still uses this line.
                if cm.listing_cruise_name is None:
                    if _other_active_cruises_for_line(db, cruise_line, cruise.id):
                        cm = None  # keep it active — other cruises still use this line
                if cm:
                    cm.status = CruiseMasterStatusEnum.INACTIVE
                    db.query(CruiseMapping).filter(
                        CruiseMapping.cruise_id == cm.id
                    ).update({"is_active": False})

        # ── Destination(s) → inactive ────────────────────────────────────────
        if dest_name:
            for dest in _find_destination(db, dest_name, cruise_name):
                # For shared (legacy) destinations with no cruise_name,
                # only deactivate if no other active cruise still uses this destination.
                if dest.cruise_name is None:
                    if _other_active_cruises_for_dest(db, dest_name, cruise.id):
                        continue  # keep active — other cruises still use this destination
                dest.is_active = False

    else:
        # ── Cruise Master → ACTIVE ───────────────────────────────────────────
        if cruise_line:
            cm = _find_cruise_master(db, cruise_line, cruise_name)
            if cm:
                cm.status = CruiseMasterStatusEnum.ACTIVE
                db.query(CruiseMapping).filter(
                    CruiseMapping.cruise_id == cm.id
                ).update({"is_active": True})

        # ── Destination(s) → active ──────────────────────────────────────────
        if dest_name:
            for dest in _find_destination(db, dest_name, cruise_name):
                dest.is_active = True


def _sync_stp_name_changes(
    db: Session,
    cruise: Cruise,
    old_destination: str,
    old_cruise_line: str,
    old_cruise_name: str = None,    # pass when cruiseName itself also changed
):
    """Real-time sync: when destination name or cruise line name changes in the listing,
    update the matching STP destination and cruise_master records.

    Uses exact (name + cruise_name) match with NULL fallback for legacy entries.
    Also updates the cruise_name link key if the listing cruise name itself changed.
    """
    from app.models.destination import Destination as DestinationModel
    from app.models.cruise_master import CruiseMaster

    new_cruise_name = cruise.cruiseName                          # current (possibly updated)
    link_key        = old_cruise_name or new_cruise_name         # use OLD name as the link key
    new_dest        = (cruise.Destination or "").strip()
    new_line        = (cruise.cruiseLine  or "").strip()

    # ── Helper: find STP destination with case-insensitive + NULL fallback ─────
    def _find_dest(name_to_find):
        d = db.query(DestinationModel).filter(
            _ilike(DestinationModel.name, name_to_find),
            _ilike(DestinationModel.cruise_name, link_key),
            DestinationModel.is_deleted != True,
        ).first()
        if d:
            return d
        return db.query(DestinationModel).filter(
            _ilike(DestinationModel.name, name_to_find),
            DestinationModel.cruise_name == None,
            DestinationModel.is_deleted != True,
        ).first()

    # ── Helper: find cruise_master with case-insensitive + NULL fallback ───────
    def _find_cm(line_to_find):
        cm = db.query(CruiseMaster).filter(
            _ilike(CruiseMaster.cruise_name, line_to_find),
            _ilike(CruiseMaster.listing_cruise_name, link_key),
        ).first()
        if cm:
            return cm
        return db.query(CruiseMaster).filter(
            _ilike(CruiseMaster.cruise_name, line_to_find),
            CruiseMaster.listing_cruise_name == None,
        ).first()

    # ── 1. Destination name changed ──────────────────────────────────────────
    old_dest = (old_destination or "").strip()
    if old_dest and new_dest and old_dest.lower() != new_dest.lower():
        dest = _find_dest(old_dest)
        if dest:
            dest.name = new_dest
            # Also update the cruise_name link key if the cruise name changed
            if old_cruise_name and old_cruise_name != new_cruise_name:
                dest.cruise_name = new_cruise_name

    # ── 2. Cruise line name changed → update cruise_master.cruise_name ───────
    old_line = (old_cruise_line or "").strip()
    if old_line and new_line and old_line.lower() != new_line.lower():
        cm = _find_cm(old_line)
        if cm:
            cm.cruise_name = new_line
            # Also update listing_cruise_name if the cruise name changed
            if old_cruise_name and old_cruise_name != new_cruise_name:
                cm.listing_cruise_name = new_cruise_name

    # ── 3. Cruise name (listing) changed → update link keys in STP ──────────
    if old_cruise_name and old_cruise_name != new_cruise_name:
        # Update destination.cruise_name so future syncs still find it
        dest_by_old = db.query(DestinationModel).filter(
            DestinationModel.cruise_name == old_cruise_name,
            DestinationModel.is_deleted != True,
        ).all()
        for d in dest_by_old:
            d.cruise_name = new_cruise_name

        # Update cruise_master.listing_cruise_name
        cm_by_old = db.query(CruiseMaster).filter(
            CruiseMaster.listing_cruise_name == old_cruise_name,
        ).all()
        for cm in cm_by_old:
            cm.listing_cruise_name = new_cruise_name


def _auto_create_stp_entries(db: Session, cruise: Cruise, admin_id: int):
    """Ensure matching STP destination and cruise_master entries exist for this cruise.
    Each entry is created in its own savepoint so a failure on one never blocks the other."""
    from app.models.destination import Destination as DestinationModel
    from app.models.cruise_master import CruiseMaster, CruiseMasterStatusEnum
    from sqlalchemy.exc import IntegrityError

    dest_name   = (cruise.Destination or "").strip()
    cruise_line = (cruise.cruiseLine  or "").strip()
    cruise_name = (cruise.cruiseName  or "").strip()

    cruise_is_active = (cruise.Status == CruiseStatusEnum.ACTIVE) if cruise.Status else True

    # ── Auto-create STP destination (isolated savepoint) ─────────────────────
    if dest_name and cruise_name:
        exists = db.query(DestinationModel).filter(
            DestinationModel.name == dest_name,
            DestinationModel.cruise_name == cruise_name,
            DestinationModel.is_deleted != True,
        ).first()
        if not exists:
            try:
                sp = db.begin_nested()          # savepoint — only this block rolls back on error
                from app.utils.ar_translate import translate_to_arabic
                code = "".join(w[0] for w in dest_name.split() if w)[:4].upper() or dest_name[:4].upper()
                base = code; suffix = 1
                while db.query(DestinationModel).filter(DestinationModel.code == code).first():
                    code = f"{base}{suffix}"; suffix += 1
                dest = DestinationModel(
                    name=dest_name,
                    cruise_name=cruise_name,
                    code=code,
                    is_active=cruise_is_active,
                    is_deleted=False,
                )
                ar = translate_to_arabic(dest_name)
                if ar:
                    dest.name_ar = ar
                db.add(dest)
                db.flush()
                sp.commit()
            except Exception:
                sp.rollback()   # only rolls back this destination insert

    # ── Auto-create STP cruise_master (isolated savepoint) ───────────────────
    if cruise_line and cruise_name:
        exists = db.query(CruiseMaster).filter(
            CruiseMaster.listing_cruise_name == cruise_name,
            CruiseMaster.cruise_name == cruise_line,
        ).first()
        if not exists:
            try:
                sp = db.begin_nested()          # savepoint — only this block rolls back on error
                code = "".join(w[0] for w in cruise_name.split() if w)[:6].upper() or cruise_name[:4].upper()
                base = code; suffix = 1
                while db.query(CruiseMaster).filter(CruiseMaster.cruise_code == code).first():
                    code = f"{base}{suffix}"; suffix += 1
                cm_status = CruiseMasterStatusEnum.ACTIVE if cruise_is_active else CruiseMasterStatusEnum.INACTIVE
                cm = CruiseMaster(
                    cruise_name=cruise_line,
                    listing_cruise_name=cruise_name,
                    cruise_code=code,
                    status=cm_status,
                    admin_id=admin_id,
                )
                db.add(cm)
                db.flush()
                sp.commit()
            except Exception:
                sp.rollback()   # only rolls back this cruise_master insert


def remove_deleted_cruise_from_stp(db: Session, cruise: Cruise) -> int:
    """A deleted cruise leaves the Smart Trip Planner too — SeShat's "select your
    destination", the STP Cruise Lines list and the admin's Cruise Mapping
    table — however it was deleted (admin delete, an approved partner delete
    request, the cruise API):
      - its STP cruise line (cruise_master) → Inactive, its cruise_mappings removed;
      - its own STP destination rows → deleted, with their cruise_mappings;
      - a shared row (older entries not tied to one cruise, or one another
        cruise is linked to) is kept while any other cruise that isn't deleted
        still uses it;
      - its discount → inactive.
    Idempotent (the startup clean-up runs it for cruises deleted before).
    Returns how many STP rows it changed; the caller commits."""
    from app.models.cruise_mapping import CruiseMapping
    from app.models.cruise_master import CruiseMaster, CruiseMasterStatusEnum
    from app.models.destination import Destination as DestinationModel

    cruise_line = (cruise.cruiseLine  or "").strip()
    dest_name   = (cruise.Destination or "").strip()
    cruise_name = (cruise.cruiseName  or "").strip()
    others = db.query(Cruise).filter(Cruise.id != cruise.id, Cruise.is_deleted == False)  # noqa: E712
    changed = 0

    # ── STP cruise line(s) ───────────────────────────────────────────────────
    masters = {}
    if cruise.cruise_master_id:
        m = db.get(CruiseMaster, cruise.cruise_master_id)
        if m:
            masters[m.id] = m
    if cruise_name:
        for m in db.query(CruiseMaster).filter(_ilike(CruiseMaster.listing_cruise_name, cruise_name)):
            masters[m.id] = m
    if cruise_line:
        for m in db.query(CruiseMaster).filter(_ilike(CruiseMaster.cruise_name, cruise_line),
                                               CruiseMaster.listing_cruise_name == None):  # noqa: E711
            masters[m.id] = m
    for m in masters.values():
        if m.listing_cruise_name:
            still_used = others.filter(_ilike(Cruise.cruiseName, m.listing_cruise_name)).first()
        else:
            still_used = others.filter(_ilike(Cruise.cruiseLine, m.cruise_name or "")).first()
        if still_used or others.filter(Cruise.cruise_master_id == m.id).first():
            continue
        mappings = db.query(CruiseMapping).filter(CruiseMapping.cruise_id == m.id)
        if m.status != CruiseMasterStatusEnum.INACTIVE or mappings.first():
            m.status = CruiseMasterStatusEnum.INACTIVE
            mappings.delete(synchronize_session=False)
            changed += 1

    # ── STP destination(s) ───────────────────────────────────────────────────
    live_dest = DestinationModel.is_deleted != True  # noqa: E712
    dests = {}
    if cruise.destination_id:
        d = db.query(DestinationModel).filter(DestinationModel.id == cruise.destination_id, live_dest).first()
        if d:
            dests[d.id] = d
    if cruise_name:   # its own rows — also one left under an earlier destination name
        for d in db.query(DestinationModel).filter(_ilike(DestinationModel.cruise_name, cruise_name), live_dest):
            dests[d.id] = d
    if dest_name:     # an older shared row for its destination
        for d in db.query(DestinationModel).filter(_ilike(DestinationModel.name, dest_name),
                                                   DestinationModel.cruise_name == None, live_dest):  # noqa: E711
            dests[d.id] = d
    for d in dests.values():
        same_place = others.filter(_ilike(Cruise.Destination, d.name or ""))
        if d.cruise_name:   # a row for one cruise: another live cruise of that name at that place
            still_used = same_place.filter(_ilike(Cruise.cruiseName, d.cruise_name)).first()
        else:
            still_used = same_place.first()
        if still_used or others.filter(Cruise.destination_id == d.id).first():
            continue
        d.is_deleted = True
        d.is_active = False
        db.query(CruiseMapping).filter(CruiseMapping.destination_id == d.id).delete(synchronize_session=False)
        changed += 1

    # ── Its discount → inactive ──────────────────────────────────────────────
    try:
        from app.models.discount import Discount
        disc = db.query(Discount).filter(Discount.cruise_id == cruise.id).first()
        if disc and disc.status != "inactive":
            disc.status = "inactive"
    except Exception:
        pass
    return changed


def cleanup_deleted_cruises_from_stp(db: Session) -> int:
    """Startup: cruises deleted before remove_deleted_cruise_from_stp ran on every
    delete (an approved partner delete request left them in the trip planner,
    so SeShat still offered their destinations). Returns the rows changed."""
    changed = 0
    for cruise in db.query(Cruise).filter(Cruise.is_deleted == True).all():  # noqa: E712
        changed += remove_deleted_cruise_from_stp(db, cruise)
    if changed:
        db.commit()
    return changed


from app.services.cruise_schedule import schedule_fields  # noqa: E402


class CruiseService:
    def __init__(self, db: Session):
        self.db = db
        self.cruise_repo = CruiseRepository(db)
        # --- Sprint 9A: cabin/amenity/deck builder (admin + partner) ------
        self.base_repo = BaseRepository(User, db)
        self.cabin_repo = CabinRepository(db)

    def get_public_cruises(self, destination: Optional[str] = None,
                           start_date: Optional[date] = None,
                           max_price: Optional[float] = None) -> list:
        from app.api.traveler_booking import _parse_days  # same day count as the cruise cards

        # Newest first, like the admin listing
        cruises = sorted(self.cruise_repo.search_cruises(destination, start_date, max_price),
                         key=lambda c: c.id, reverse=True)

        from app.services.cruise_pricing import traveler_price  # the cruise card's price

        rows = []
        for c in cruises:
            num_days = _parse_days(c.Duration)
            pricing = traveler_price(c)
            rows.append({
                "id":             c.id,
                "name":           c.cruiseName,
                "name_ar":        c.cruiseName_ar or "",
                "cruise_line":    c.cruiseLine,
                "cruise_line_ar": c.cruiseLine_ar or "",
                "ship_name":      c.shipName,
                "destination":    c.Destination,
                "destination_ar": c.Destination_ar or "",
                "duration":       c.Duration,
                "num_days":       num_days,
                "num_nights":     max(1, num_days - 1),
                "port":           c.cruisePort,
                "port_ar":        c.cruisePort_ar or "",
                "starting_point": c.starting_point or "",
                "description":    c.Description,
                "base_price":     pricing["base_price"] or None,   # with today's override
                "price_from":     pricing["price"] or None,        # per person, as on the card
                "price_before":   pricing["before_discount"] or None,  # struck through when discounted
                "savings":        pricing["savings"],
                "image":          c.images[0].image_url if c.images else None,
                **schedule_fields(c),
            })
        return rows

    def get_public_cruise(self, cruise_id: int) -> dict:
        from app.models.cruise import CruiseStatusEnum
        cruise = self.cruise_repo.get_with_images(cruise_id)

        if not cruise or cruise.Status != CruiseStatusEnum.ACTIVE or cruise.is_deleted:
            raise HTTPException(status_code=404, detail="Cruise not found")

        return {
            "id":             cruise.id,
            "name":           cruise.cruiseName,
            "name_ar":        cruise.cruiseName_ar or "",
            "cruise_line":    cruise.cruiseLine,
            "cruise_line_ar": cruise.cruiseLine_ar or "",
            "ship_name":      cruise.shipName,
            "destination":    cruise.Destination,
            "destination_ar": cruise.Destination_ar or "",
            "duration":       cruise.Duration,
            "port":           cruise.cruisePort,
            "port_ar":        cruise.cruisePort_ar or "",
            # Set by the admin/partner in the listing form — where the cruise departs from
            "starting_point": cruise.starting_point or "",
            "description":    cruise.Description,
            "base_price":     _traveler_base(cruise),   # with today's price override
            "images":         [{"id": img.id, "url": img.image_url} for img in cruise.images],
            **schedule_fields(cruise),
        }

    def get_featured_cruises(self, limit: int = 10) -> list:
        cruises = self.cruise_repo.get_active_cruises()[:limit]

        return [
            {
                "id":             c.id,
                "name":           c.cruiseName,
                "name_ar":        c.cruiseName_ar or "",
                "destination":    c.Destination,
                "destination_ar": c.Destination_ar or "",
                "image":          c.images[0].image_url if c.images else None,
            }
            for c in cruises
        ]

    def get_home_stats(self) -> dict:
        """
        Live counters for the landing page's stats strip.

        cruise_count   — active, non-deleted cruises in the listings table.
        customer_count — distinct people with at least one COMPLETED (confirmed)
                         booking. Signed-in travellers are counted by user_id;
                         guest bookings carry no user_id, so those are counted by
                         the email they booked with (so one guest booking three
                         cruises still counts as one customer).
        """
        from sqlalchemy import func, distinct
        from app.models.booking import Booking

        cruise_count = self.db.query(func.count(Cruise.id)).filter(
            Cruise.Status == CruiseStatusEnum.ACTIVE,
            Cruise.is_deleted == False,
        ).scalar() or 0

        registered = self.db.query(func.count(distinct(Booking.user_id))).filter(
            Booking.booking_status == "confirmed",
            Booking.user_id.isnot(None),
        ).scalar() or 0

        guests = self.db.query(func.count(distinct(Booking.traveler_email))).filter(
            Booking.booking_status == "confirmed",
            Booking.user_id.is_(None),
            Booking.traveler_email.isnot(None),
            Booking.traveler_email != "",
        ).scalar() or 0

        # Average of every rating travellers have left (the ones an admin
        # rejected don't count), shown on the landing page's stats strip.
        from app.models.rating import Rating, RatingStatusEnum
        avg_rating, rating_count = self.db.query(
            func.avg(Rating.overall_rating), func.count(Rating.id)
        ).filter(Rating.status != RatingStatusEnum.REJECTED).one()

        return {
            "cruise_count":   int(cruise_count),
            "customer_count": int(registered) + int(guests),
            "average_rating": round(float(avg_rating), 1) if avg_rating is not None else None,
            "rating_count":   int(rating_count or 0),
        }

    def get_most_booked_cruises(self, limit: int = 4) -> list:
        """
        Cruises ranked by how many COMPLETED (confirmed) bookings they have —
        pending / initiated / cancelled bookings are never counted.

        When fewer than `limit` cruises have been booked yet, the remainder is
        topped up with other active cruises (booking_count 0) so the landing
        page's showcase grid still fills out. Every row is real listing data —
        callers can use booking_count to tell the genuinely-booked ones apart.
        """
        from sqlalchemy import func
        from app.models.booking import Booking

        counts = dict(
            self.db.query(Booking.cruise_id, func.count(Booking.id))
            .filter(
                Booking.booking_status == "confirmed",
                Booking.cruise_id.isnot(None),
            )
            .group_by(Booking.cruise_id)
            .all()
        )

        # Only active listings are eligible — a cruise that was deactivated or
        # deleted must not resurface on the public page just because it sold well.
        cruises = self.cruise_repo.get_active_cruises()
        cruises.sort(key=lambda c: (-counts.get(c.id, 0), -(c.id or 0)))

        return [
            {
                "id":               c.id,
                "name":             c.cruiseName,
                "name_ar":          c.cruiseName_ar or "",
                "destination":      c.Destination,
                "destination_ar":   c.Destination_ar or "",
                "price_per_person": _traveler_price_per_person(c),
                "booking_count":    counts.get(c.id, 0),
                "image":            c.images[0].image_url if c.images else None,
                "images":           [img.image_url for img in c.images],
            }
            for c in cruises[:limit]
        ]

    def get_all_cruises(self, admin_id: int):
        """Return all cruises created by this admin (no status filtering)."""
        cruises = self.db.query(Cruise).filter(Cruise.admin_id == admin_id).all()
        return cruises

    def set_status(self, cruise_id: int, status, current_user):
        user_role = current_user.role
        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise Not Found")
        if user_role != "admin":
            raise HTTPException(status_code=403, detail="Not Allowed")
        cruise.Status = status
        # (The sailing dates are the cruise's schedule — a status change keeps them)
        if status == CruiseStatusEnum.ACTIVE:
            _sync_stp_by_name(self.db, cruise, going_inactive=False)
        elif status == CruiseStatusEnum.INACTIVE:
            _sync_stp_by_name(self.db, cruise, going_inactive=True)
        self.db.commit()
        self.db.refresh(cruise)
        return {"message": "Status updated successfully"}

    def update_date(self, cruise_id: int, date_data, current_user):
        user_role = current_user.role
        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise Not Found")
        if user_role != "admin":
            raise HTTPException(status_code=403, detail="Not Allowed")
        if cruise.Status == CruiseStatusEnum.ACTIVE:
            if date_data.start_date and date_data.end_date and date_data.end_date < date_data.start_date:
                raise HTTPException(status_code=400, detail="Return sailing date must be on or after the start sailing date.")
            cruise.sailing_start_date = date_data.start_date
            cruise.sailing_end_date = date_data.end_date
            self.db.commit()
            self.db.refresh(cruise)
            return {"message": "Date updated successfully"}
        raise HTTPException(status_code=400, detail="Only Active cruise dates can be updated")

    def update_cruise_availability(self, cruise_id: int, data: CruiseAvailabilityUpdate):
        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise Not Found")
        old_status = cruise.Status
        if data.status is not None:
            cruise.Status = data.status
        if data.sailing_start_date is not None:
            cruise.sailing_start_date = data.sailing_start_date
        if data.sailing_end_date is not None:
            cruise.sailing_end_date = data.sailing_end_date
        if data.capacity is not None:
            cruise.capacity = data.capacity
        if data.available_seats is not None:
            cruise.available_seats = data.available_seats
        # Cascade status change to STP if status changed
        if data.status is not None and data.status != old_status:
            if data.status == CruiseStatusEnum.INACTIVE:
                _sync_stp_by_name(self.db, cruise, going_inactive=True)
            elif data.status == CruiseStatusEnum.ACTIVE:
                _sync_stp_by_name(self.db, cruise, going_inactive=False)
        self.db.commit()
        self.db.refresh(cruise)
        return {"message": "Availability updated successfully"}

    def soft_delete_cruise(self, cruise_id: int):
        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise Not Found")
        cruise.is_deleted = True
        cruise.deleted_at = datetime.utcnow()
        remove_deleted_cruise_from_stp(self.db, cruise)   # out of the Smart Trip Planner too
        self.db.commit()
        return {"message": "Cruise deleted successfully"}

    # ======================================================================
    # Sprint 9A: cabin/amenity/deck builder (admin + partner)
    # ======================================================================

    def get_cruises_amini(self, check_id: int, role: str):
        """Cruise dropdown options for the cabin builder, scoped to the caller."""
        if role == "admin":
            cruises = self.db.query(Cruise).filter(Cruise.admin_id == check_id).all()
        elif role == "partner":
            cruises = self.db.query(Cruise).filter(Cruise.partner_id == check_id).all()
        else:
            return []
        return [{"id": cruise.id, "cruiseName": cruise.cruiseName} for cruise in cruises]

    def get_deck(self):
        decks = self.db.query(Deck).all()
        return [{"id": deck.id, "Name": deck.name} for deck in decks]

    def get_cabin(self, check_id: int, role: str):
        """Cabin list (with deck + amenities) owned by this admin/partner."""
        if role == "admin":
            owner_id = check_id
        elif role == "partner":
            user = self.base_repo.get(check_id)
            if not user:
                raise HTTPException(status_code=404, detail="User Not Found")
            owner_id = user.id
        else:
            return []
        cabins = self.cabin_repo.get_partner_cabin_details(owner_id, role)
        return cabins

    def get_cabin_select(self, check_id: int, role: str):
        """Cabin-type dropdown options, scoped to the caller's own cabins."""
        if role == "admin":
            cabins = self.db.query(Cabin).filter(Cabin.admin_id == check_id).all()
        elif role == "partner":
            cabins = self.db.query(Cabin).filter(Cabin.partner_id == check_id).all()
        else:
            return []
        return [{"id": cabin.id, "cabinName": cabin.cabin_type} for cabin in cabins]

    def create_aminites(self, user_inputs: Cabin_aminites, check_id: int, role: str):
        data = user_inputs.model_dump()

        cruise = self.db.query(Cruise).filter(Cruise.id == user_inputs.cruise).first()
        if not cruise:
            raise HTTPException(status_code=404, detail=f"Cruise with ID {user_inputs.cruise} not found")

        if role == "admin":
            if cruise.admin_id != check_id:
                raise HTTPException(status_code=403, detail="You don't have permission to add cabins to this cruise")
            data["admin_id"] = check_id
        elif role == "partner":
            if cruise.partner_id != check_id:
                raise HTTPException(status_code=403, detail="You don't have permission to add cabins to this cruise")
            data["partner_id"] = check_id
        else:
            raise HTTPException(status_code=403, detail="Invalid role")

        data["cruise_id"] = cruise.id

        check_deck = self.cabin_repo.deck_check(data["deck"])
        if not check_deck:
            raise HTTPException(status_code=404, detail=f"Deck Not Found: {data['deck']}")
        data["deck_id"] = check_deck.id

        data.pop("deck", None)
        data.pop("aminites", None)
        data.pop("cruise", None)

        cabin = self.cabin_repo.create(**data)
        if not cabin:
            raise HTTPException(status_code=404, detail="Cabin not created")

        for aminites_name in user_inputs.aminites:
            amenity = self.db.query(Amenity).filter(Amenity.name == aminites_name).first()
            if not amenity:
                amenity = Amenity(name=aminites_name)
                self.db.add(amenity)
                self.db.flush()
            cabin_amenity = CabinAmenity(cabin_id=cabin.id, amenity_id=amenity.id)
            self.db.add(cabin_amenity)

        self.db.commit()
        self.db.refresh(cabin)

        return {"message": "cabin created successfully", "id": cabin.id}

    def update_aminites(self, cabin_id: int, update_Data: Cabin_aminites_Update, check_id: int, role: str):
        data = update_Data.model_dump(exclude_unset=True)
        cabin = self.db.query(Cabin).filter(Cabin.id == cabin_id).first()
        if not cabin:
            raise HTTPException(status_code=404, detail="Cabin Not Found")

        if role == "partner":
            if cabin.partner_id != check_id:
                raise HTTPException(status_code=403, detail="You don't have permission to update this cabin")
        elif role == "admin":
            if cabin.admin_id != check_id:
                raise HTTPException(status_code=403, detail="You don't have permission to update this cabin")
        else:
            raise HTTPException(status_code=403, detail="Invalid role")

        if update_Data.cruise is not None:
            cruise = self.db.query(Cruise).filter(Cruise.id == update_Data.cruise).first()
            if not cruise:
                raise HTTPException(status_code=404, detail=f"Cruise {update_Data.cruise} not found")
            data["cruise_id"] = cruise.id

        if update_Data.deck is not None:
            check_deck = self.cabin_repo.deck_check(update_Data.deck)
            if not check_deck:
                raise HTTPException(status_code=404, detail="Deck Not Found")
            data["deck_id"] = check_deck.id

        data.pop("cruise", None)
        data.pop("deck", None)
        data.pop("aminites", None)

        updated = self.cabin_repo.update(cabin_id, **data)
        if not updated:
            raise HTTPException(status_code=404, detail="Cabin not Update")

        if update_Data.aminites is not None:
            # Amenities already linked — clear and relink to the new set.
            existing_links = self.db.query(CabinAmenity).filter(CabinAmenity.cabin_id == cabin.id).all()
            for mapping in existing_links:
                self.db.delete(mapping)
            self.db.flush()
            for aminites_name in update_Data.aminites:
                amenity = self.db.query(Amenity).filter(Amenity.name == aminites_name).first()
                if not amenity:
                    amenity = Amenity(name=aminites_name)
                    self.db.add(amenity)
                    self.db.flush()
                cabin_amenity = CabinAmenity(cabin_id=cabin.id, amenity_id=amenity.id)
                self.db.add(cabin_amenity)

        self.db.commit()
        self.db.refresh(cabin)

        return {"message": "cabin Updated successfully"}

    def delete_aminites(self, cabin_aminit_id: int, check_id: int, role: str):
        cabin = self.db.query(Cabin).filter(Cabin.id == cabin_aminit_id).first()
        if not cabin:
            raise HTTPException(status_code=404, detail="cabin Not Found")

        if role == "admin":
            if cabin.admin_id != check_id:
                raise HTTPException(status_code=403, detail="You don't have permission to delete this cabin")
        elif role == "partner":
            if cabin.partner_id != check_id:
                raise HTTPException(status_code=403, detail="You don't have permission to delete this cabin")
        else:
            raise HTTPException(status_code=403, detail="Invalid role")

        cabin_links = self.db.query(CabinAmenity).filter(CabinAmenity.cabin_id == cabin.id).all()
        for item in cabin_links:
            self.db.delete(item)

        self.db.delete(cabin)
        self.db.commit()
        return {"message": "deleted successfully", "cabin_id": cabin_aminit_id}


def _traveler_base(cruise):
    from app.services.cruise_pricing import effective_base_price
    return effective_base_price(cruise) or None


def _traveler_price_per_person(cruise):
    """The cruise card's price per person (cruise_pricing)."""
    from app.services.cruise_pricing import traveler_price
    return traveler_price(cruise)["price"] or None
