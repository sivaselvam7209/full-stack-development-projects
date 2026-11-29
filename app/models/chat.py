from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class ChatConversation(BaseModel):
    __tablename__ = "chat_conversations"
    __table_args__ = (
        UniqueConstraint("conversation_key", name="uq_chat_conversations_key"),
        Index("ix_chat_conversations_traveler", "traveler_id", "updated_at"),
        Index("ix_chat_conversations_partner", "partner_id", "updated_at"),
        Index("ix_chat_conversations_admin", "admin_id", "updated_at"),
        Index("ix_chat_conversations_source", "source_conversation_id"),
    )

    conversation_type = Column(String(32), nullable=False, index=True)
    conversation_key = Column(String(160), nullable=False)
    traveler_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    partner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=True)
    cruise_id = Column(Integer, ForeignKey("cruises.id"), nullable=True)
    subject = Column(String(255), nullable=True)
    priority = Column(String(10), nullable=False, default="normal", server_default="normal")
    # Support-desk lifecycle: open (awaiting admin) → in_progress (admin replied)
    # → completed (admin resolved). A new message from the traveler/partner
    # reopens a completed conversation.
    status = Column(String(20), nullable=False, default="open", server_default="open")
    source_conversation_id = Column(Integer, ForeignKey("chat_conversations.id"), nullable=True)

    traveler = relationship("User", foreign_keys=[traveler_id])
    partner = relationship("User", foreign_keys=[partner_id])
    admin = relationship("Admin", foreign_keys=[admin_id])
    booking = relationship("Booking", foreign_keys=[booking_id])
    cruise = relationship("Cruise", foreign_keys=[cruise_id])
    source_conversation = relationship("ChatConversation", remote_side="ChatConversation.id", foreign_keys=[source_conversation_id])
    messages = relationship(
        "ChatMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="ChatMessage.created_at",
    )


class ChatMessage(BaseModel):
    __tablename__ = "chat_messages"
    __table_args__ = (
        Index("ix_chat_messages_history", "conversation_id", "created_at", "id"),
        Index("ix_chat_messages_unread", "conversation_id", "is_read"),
    )

    conversation_id = Column(
        Integer,
        ForeignKey("chat_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sender_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    sender_admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True)
    sender_role = Column(String(20), nullable=False)
    # Stored in English: content is the message in English and translation its
    # Arabic (for a message written in Arabic, the Arabic as typed). See
    # app/services/chat_translation.py — language: what it was written in
    # ("ar" / "en"; None when it has no words); translation_status: pending /
    # done / failed / none (until done, an Arabic message's content is the
    # Arabic as typed)
    content = Column(Text, nullable=False)
    language = Column(String(5), nullable=True)
    translation = Column(Text, nullable=True)
    translation_status = Column(String(10), nullable=True)
    is_read = Column(Boolean, nullable=False, default=False, server_default="false")
    read_at = Column(DateTime(timezone=True), nullable=True)
    read_by = Column(String(100), nullable=False, default="", server_default="")

    conversation = relationship("ChatConversation", back_populates="messages")
    sender_user = relationship("User", foreign_keys=[sender_user_id])
    sender_admin = relationship("Admin", foreign_keys=[sender_admin_id])
