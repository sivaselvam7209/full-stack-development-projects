# app/repositories/announcement_repository.py
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from datetime import datetime
from app.models.announcement import Announcement


def generate_announcement_id(db: Session) -> str:
    """Sequential ANN001, ANN002, ... ids.

    Derived from the highest existing id (not the row count) — counting breaks
    after a delete and regenerates an id that already exists, which blows up on
    the unique constraint.
    """
    highest = 0
    for (ann_id,) in db.query(Announcement.announcement_id).all():
        suffix = (ann_id or "")[3:]
        if suffix.isdigit():
            highest = max(highest, int(suffix))
    return f"ANN{highest + 1:03d}"


def create_announcement(
    db: Session,
    title: str,
    message: str,
    status: str,
    created_by: int | None,
) -> Announcement:
    # Retry once on the (rare) race where two admins generate the same id.
    for attempt in range(2):
        ann = Announcement(
            announcement_id = generate_announcement_id(db),
            title           = title,
            message         = message,
            status          = status or "Active",
            created_by      = created_by,
        )
        db.add(ann)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            if attempt == 1:
                raise
            continue
        db.refresh(ann)
        return ann


def get_announcement_by_id(db: Session, announcement_id: str) -> Announcement | None:
    return db.query(Announcement).filter(Announcement.announcement_id == announcement_id).first()


def get_all_announcements(db: Session) -> list[Announcement]:
    return db.query(Announcement).order_by(Announcement.created_at.desc()).all()


def get_active_announcements(db: Session) -> list[Announcement]:
    return (
        db.query(Announcement)
        .filter(Announcement.status == "Active")
        .order_by(Announcement.created_at.desc())
        .all()
    )


def get_active_announcement(db: Session, exclude_id: str | None = None) -> Announcement | None:
    """The currently Active announcement, if any (only one may be Active at a time)."""
    query = db.query(Announcement).filter(Announcement.status == "Active")
    if exclude_id:
        query = query.filter(Announcement.announcement_id != exclude_id)
    return query.first()


def update_announcement(db: Session, announcement_id: str, **fields) -> Announcement | None:
    ann = get_announcement_by_id(db, announcement_id)
    if not ann:
        return None
    for key, value in fields.items():
        if value is not None:
            setattr(ann, key, value)
    ann.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(ann)
    return ann


def delete_announcement(db: Session, announcement_id: str) -> bool:
    ann = get_announcement_by_id(db, announcement_id)
    if not ann:
        return False
    db.delete(ann)
    db.commit()
    return True
