from datetime import datetime, timezone

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.chat import ChatConversation, ChatMessage


class ChatRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_conversation(self, conversation_id: int) -> ChatConversation | None:
        return self.db.query(ChatConversation).filter(ChatConversation.id == conversation_id).first()

    def get_by_key(self, conversation_key: str) -> ChatConversation | None:
        return (
            self.db.query(ChatConversation)
            .filter(ChatConversation.conversation_key == conversation_key)
            .first()
        )

    def create_conversation(self, **values) -> ChatConversation:
        conversation = ChatConversation(**values)
        self.db.add(conversation)
        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def list_for_identity(self, role: str, identity_id: int) -> list[ChatConversation]:
        query = self.db.query(ChatConversation)
        if role == "traveler":
            query = query.filter(ChatConversation.traveler_id == identity_id)
        elif role == "partner":
            query = query.filter(ChatConversation.partner_id == identity_id)
        else:
            query = query.filter(ChatConversation.admin_id == identity_id)
        return query.order_by(ChatConversation.updated_at.desc(), ChatConversation.id.desc()).all()

    def list_messages(self, conversation_id: int, offset: int, limit: int):
        query = self.db.query(ChatMessage).filter(ChatMessage.conversation_id == conversation_id)
        total = query.count()
        messages = query.order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc()).offset(offset).limit(limit).all()
        return total, messages

    def last_message(self, conversation_id: int) -> ChatMessage | None:
        return (
            self.db.query(ChatMessage)
            .filter(ChatMessage.conversation_id == conversation_id)
            .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
            .first()
        )

    def create_message(self, conversation: ChatConversation, **values) -> ChatMessage:
        message = ChatMessage(conversation_id=conversation.id, **values)
        self.db.add(message)
        conversation.updated_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(message)
        return message

    @staticmethod
    def _received_filter(role: str, identity_id: int):
        if role == "admin":
            return or_(ChatMessage.sender_admin_id.is_(None), ChatMessage.sender_admin_id != identity_id)
        return or_(ChatMessage.sender_user_id.is_(None), ChatMessage.sender_user_id != identity_id)

    def unread_count(self, conversation_id: int, role: str, identity_id: int) -> int:
        return (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == conversation_id,
                ChatMessage.is_read.is_(False),
                self._received_filter(role, identity_id),
            )
            .count()
        )

    def get_message(self, message_id: int) -> ChatMessage | None:
        return self.db.query(ChatMessage).filter(ChatMessage.id == message_id).first()

    def mark_message_read(self, message: ChatMessage) -> int:
        if message.is_read:
            return 0
        message.is_read = True
        message.read_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(message)
        return 1

    def mark_conversation_read(self, conversation_id: int, role: str, identity_id: int) -> int:
        now = datetime.now(timezone.utc)
        count = (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == conversation_id,
                ChatMessage.is_read.is_(False),
                self._received_filter(role, identity_id),
            )
            .update({ChatMessage.is_read: True, ChatMessage.read_at: now}, synchronize_session=False)
        )
        self.db.commit()
        return count
