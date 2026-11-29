from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


ConversationType = Literal["traveler_admin", "traveler_partner", "partner_admin"]
ParticipantRole = Literal["traveler", "partner", "admin"]
PriorityLevel = Literal["normal", "high"]
ConversationStatus = Literal["open", "in_progress", "resolved_by_partner", "completed"]


class ConversationCreate(BaseModel):
    conversation_type: ConversationType
    participant_id: Optional[int] = Field(None, gt=0)
    traveler_id: Optional[int] = Field(None, gt=0)
    partner_id: Optional[int] = Field(None, gt=0)
    admin_id: Optional[int] = Field(None, gt=0)
    booking_id: Optional[str] = Field(None, min_length=1, max_length=50)
    cruise_id: Optional[int] = Field(None, gt=0)
    subject: Optional[str] = Field(None, max_length=255)
    force_new: Optional[bool] = False

    @field_validator("subject")
    @classmethod
    def clean_subject(cls, value):
        return value.strip() or None if value else None

    @field_validator("booking_id")
    @classmethod
    def clean_booking_reference(cls, value):
        return value.strip() if value else None


class ParticipantOut(BaseModel):
    id: int
    name: str
    role: ParticipantRole


class MessageCreate(BaseModel):
    message: str = Field(..., min_length=1, max_length=10000)

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be empty")
        return value


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    message_id: int
    conversation_id: int
    sender_id: int
    sender: str
    sender_role: ParticipantRole
    message: str   # as typed
    # Live translation: the language it was written in, the text per language
    # (the original included) and pending / done / failed / none
    original_language: Optional[str] = None
    translations: dict[str, str] = Field(default_factory=dict)
    translation_status: Optional[str] = None
    is_read: bool
    read_at: Optional[datetime] = None
    created_at: datetime


class ConversationOut(BaseModel):
    conversation_id: int
    conversation_type: ConversationType
    participant: ParticipantOut
    participants: list[ParticipantOut]
    last_message: Optional[str] = None
    last_message_timestamp: Optional[datetime] = None
    last_message_sender_role: Optional[ParticipantRole] = None
    last_message_language: Optional[str] = None
    last_message_translations: dict[str, str] = Field(default_factory=dict)
    unread_count: int = 0
    booking_id: Optional[str] = None
    cruise_id: Optional[int] = None
    subject: Optional[str] = None
    priority: str = "normal"
    status: str = "open"
    resolution_summary: Optional[str] = None
    source_conversation_id: Optional[int] = None
    created_at: datetime
    updated_at: Optional[datetime] = None


class MessagePage(BaseModel):
    total: int
    page: int
    page_size: int
    messages: list[MessageOut]


class ReadResult(BaseModel):
    marked_read: int


class UnreadCountOut(BaseModel):
    total_unread: int
    travelers: int = 0
    partners: int = 0
    admins: int = 0


class PriorityUpdate(BaseModel):
    priority: PriorityLevel


class StatusUpdate(BaseModel):
    status: ConversationStatus


class ResolveRequest(BaseModel):
    resolution_summary: str = Field(..., min_length=1, max_length=2000)

    @field_validator("resolution_summary")
    @classmethod
    def clean_summary(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Resolution summary cannot be empty")
        return value


class FurtherActionRequest(BaseModel):
    reason: str = Field(..., min_length=1, max_length=2000)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Reason cannot be empty")
        return value


class EscalateRequest(BaseModel):
    booking_id: str = Field(..., min_length=1, max_length=50)
    action_required: Optional[str] = Field(None, max_length=500)


class EscalationOut(BaseModel):
    status: Literal["escalated"] = "escalated"
    requested_source_conversation_id: int
    original_source_conversation_id: int
    partner_conversation_id: int
    booking_id: str
    partner_id: int
    cruise_id: int
    created: bool
