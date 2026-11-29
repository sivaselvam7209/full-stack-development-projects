# app/services/announcement_service.py
from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.repositories import announcement_repository as repo
from app.schemas.announcement_schema import (
    CreateAnnouncementRequest,
    UpdateAnnouncementRequest,
    AnnouncementResponse,
    AnnouncementListResponse,
)


def _to_response(ann) -> AnnouncementResponse:
    return AnnouncementResponse(
        announcement_id = ann.announcement_id,
        title           = ann.title,
        message         = ann.message,
        status          = ann.status,
        created_at      = ann.created_at,
    )


def list_announcements(db: Session) -> AnnouncementListResponse:
    """Admin view: all announcements."""
    anns = repo.get_all_announcements(db)
    return AnnouncementListResponse(total=len(anns), announcements=[_to_response(a) for a in anns])


def list_active_announcements(db: Session) -> AnnouncementListResponse:
    """Traveler-facing: only published (Active) announcements."""
    anns = repo.get_active_announcements(db)
    return AnnouncementListResponse(total=len(anns), announcements=[_to_response(a) for a in anns])


def get_announcement(db: Session, announcement_id: str) -> AnnouncementResponse:
    ann = repo.get_announcement_by_id(db, announcement_id)
    if not ann:
        raise HTTPException(status_code=404, detail=f"Announcement {announcement_id} not found")
    return _to_response(ann)


def _ensure_single_active(db: Session, status: str | None, exclude_id: str | None = None) -> None:
    """Only one announcement may be Active at a time."""
    if (status or "").strip().lower() != "active":
        return
    existing = repo.get_active_announcement(db, exclude_id=exclude_id)
    if existing:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Announcement {existing.announcement_id} ('{existing.title}') is already Active. "
                "Set it Inactive before activating another announcement."
            ),
        )


def create_announcement(db: Session, request: CreateAnnouncementRequest, created_by: int | None) -> AnnouncementResponse:
    """'Publish' a new announcement (Title / Message / Status)."""
    if not (request.title or "").strip() or not (request.message or "").strip():
        raise HTTPException(status_code=400, detail="Title and message are required.")
    status = request.status or "Active"
    _ensure_single_active(db, status)
    ann = repo.create_announcement(
        db         = db,
        title      = request.title.strip(),
        message    = request.message.strip(),
        status     = status,
        created_by = created_by,
    )
    return _to_response(ann)


def update_announcement(db: Session, announcement_id: str, request: UpdateAnnouncementRequest) -> AnnouncementResponse:
    _ensure_single_active(db, request.status, exclude_id=announcement_id)
    ann = repo.update_announcement(
        db,
        announcement_id,
        title   = request.title,
        message = request.message,
        status  = request.status,
    )
    if not ann:
        raise HTTPException(status_code=404, detail=f"Announcement {announcement_id} not found")
    return _to_response(ann)


def delete_announcement(db: Session, announcement_id: str) -> dict:
    deleted = repo.delete_announcement(db, announcement_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Announcement {announcement_id} not found")
    return {"message": f"Announcement {announcement_id} deleted successfully"}
