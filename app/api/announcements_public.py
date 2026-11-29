# app/api/announcements_public.py
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.services import announcement_service

# Public (no auth) — the landing page, login screens and dashboards read active
# announcements from here to show the maintenance popup / gate login.
router = APIRouter(prefix="/announcements", tags=["Announcements (Public)"])


@router.get("/active")
def public_active_announcements(db: Session = Depends(get_db)):
    """Active (published) announcements for the maintenance popup / login gate."""
    return announcement_service.list_active_announcements(db)
