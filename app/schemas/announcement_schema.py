# app/schemas/announcement_schema.py
from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class CreateAnnouncementRequest(BaseModel):
    title: str
    message: str
    status: Optional[str] = "Active"   # "Active" / "Inactive"


class UpdateAnnouncementRequest(BaseModel):
    title: Optional[str] = None
    message: Optional[str] = None
    status: Optional[str] = None


class AnnouncementResponse(BaseModel):
    announcement_id: str
    title: str
    message: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class AnnouncementListResponse(BaseModel):
    total: int
    announcements: list[AnnouncementResponse]
