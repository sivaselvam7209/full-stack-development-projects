from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class PushSubscriptionKeys(BaseModel):
    """Matches the shape of the browser's own PushSubscription.toJSON().keys."""
    p256dh: str
    auth: str


class PushSubscribeRequest(BaseModel):
    endpoint: str
    keys: PushSubscriptionKeys
    user_agent: Optional[str] = Field(None, max_length=255)


class PushUnsubscribeRequest(BaseModel):
    endpoint: str


class VapidPublicKeyResponse(BaseModel):
    public_key: str
    # False when VAPID keys aren't configured yet on this server — the frontend
    # should skip the subscribe flow entirely rather than fail confusingly.
    enabled: bool


class PushNotificationOut(BaseModel):
    id: int
    type: str
    title: str
    body: Optional[str] = None
    icon_url: Optional[str] = None
    url: Optional[str] = None
    reference: Optional[str] = None
    is_read: bool
    delivery_status: str
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True
