from datetime import datetime
from typing import Optional
from pydantic import BaseModel


class NotificationOut(BaseModel):
    id: int
    type: str
    title: str
    message: Optional[str] = None
    reference: Optional[str] = None
    section: Optional[str] = None
    is_read: bool
    partner_id: Optional[int] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True
