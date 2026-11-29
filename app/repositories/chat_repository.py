from datetime import datetime, timezone

from sqlalchemy import and_, or_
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
        elif role == "admin":
            # Admin should only see conversations explicitly created for Admin support (traveler_admin, partner_admin).
            # Partner-Traveler conversations must be visible only to the respective partner and traveler.
            query = query.filter(ChatConversation.conversation_type.in_(["traveler_admin", "partner_admin"]))
        else:
            return []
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
        if "read_by" not in values:
            sender_role = values.get("sender_role", "")
            values["read_by"] = sender_role or ""
        message = ChatMessage(conversation_id=conversation.id, **values)
        self.db.add(message)
        conversation.updated_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(message)
        return message

    @staticmethod
    def _unread_filter(role: str, identity_id: int):
        role_str = str(role).lower()
        if role_str == "admin":
            not_sender = and_(
                or_(ChatMessage.sender_admin_id.is_(None), ChatMessage.sender_admin_id != identity_id),
                ChatMessage.sender_role != "admin",
            )
        else:
            not_sender = and_(
                or_(ChatMessage.sender_user_id.is_(None), ChatMessage.sender_user_id != identity_id),
                ChatMessage.sender_role != role_str,
            )

        role_pattern = f"%{role_str}%"
        not_read = or_(
            and_(
                ChatMessage.read_by.isnot(None),
                ChatMessage.read_by != "",
                ~ChatMessage.read_by.like(role_pattern),
            ),
            and_(
                or_(ChatMessage.read_by.is_(None), ChatMessage.read_by == ""),
                ChatMessage.is_read.is_(False),
            ),
        )
        return and_(not_sender, not_read)

    def unread_count(self, conversation_id: int, role: str, identity_id: int) -> int:
        return (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == conversation_id,
                self._unread_filter(role, identity_id),
            )
            .count()
        )

    def get_message(self, message_id: int) -> ChatMessage | None:
        return self.db.query(ChatMessage).filter(ChatMessage.id == message_id).first()

    def mark_message_read(self, message: ChatMessage, role: str = "traveler") -> int:
        role_str = str(role).lower()
        roles = set(r.strip() for r in (message.read_by or "").split(",") if r.strip())
        if role_str in roles:
            return 0
        roles.add(role_str)
        message.read_by = ",".join(sorted(roles))
        message.read_at = datetime.now(timezone.utc)
        message.is_read = True
        self.db.commit()
        self.db.refresh(message)
        return 1

    def mark_conversation_read(self, conversation_id: int, role: str, identity_id: int) -> int:
        now = datetime.now(timezone.utc)
        role_str = str(role).lower()
        messages = (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == conversation_id,
                self._unread_filter(role, identity_id),
            )
            .all()
        )
        count = 0
        for m in messages:
            roles = set(r.strip() for r in (m.read_by or "").split(",") if r.strip())
            roles.add(role_str)
            m.read_by = ",".join(sorted(roles))
            m.read_at = now
            m.is_read = True
            count += 1
        if count > 0:
            self.db.commit()
        return count

    def has_client_message(self, conversation_id: int) -> bool:
        return (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == conversation_id,
                ChatMessage.sender_role.in_(["traveler", "partner"]),
            )
            .first()
            is not None
        )

