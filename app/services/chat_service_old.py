from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import SecurityService
from app.models.admin import Admin
from app.models.booking import Booking
from app.models.chat import ChatConversation, ChatMessage
from app.models.cruise import Cruise
from app.models.partner import Partner, PartnerStatus
from app.models.user import User
from app.repositories.chat_repository import ChatRepository
from app.schemas.chat import ConversationCreate
from app.services import chat_translation


VALID_CONVERSATION_TYPES = {"traveler_admin", "traveler_partner", "partner_admin"}
VALID_STATUSES = {"open", "in_progress", "completed"}


@dataclass(frozen=True)
class ChatIdentity:
    role: str
    id: int
    entity: User | Admin


def _role_value(entity) -> str:
    value = getattr(entity, "role", None)
    return str(getattr(value, "value", value)).lower()


def identity_from_entity(entity: User | Admin) -> ChatIdentity:
    role = _role_value(entity)
    if role == "user":
        role = "traveler"
    if role not in ("traveler", "partner", "admin"):
        raise HTTPException(status_code=403, detail="Chat is not available for this role")
    return ChatIdentity(role=role, id=entity.id, entity=entity)


def identity_from_token(db: Session, token: str) -> ChatIdentity:
    payload = SecurityService.decode_token(token)
    email = payload.get("sub")
    role = str(payload.get("role") or "").lower()
    if role == "user":
        role = "traveler"
    if not email or role not in ("traveler", "partner", "admin"):
        raise HTTPException(status_code=401, detail="Invalid token payload")

    if role == "admin":
        entity = db.query(Admin).filter(Admin.email == email, Admin.is_active.is_(True)).first()
    else:
        entity = db.query(User).filter(User.email == email, User.is_active.is_(True)).first()
    if not entity or _role_value(entity) not in ({role, "user"} if role == "traveler" else {role}):
        raise HTTPException(status_code=401, detail="Authenticated account was not found")

    if role == "partner":
        profile = db.query(Partner).filter(Partner.user_id == entity.id).first()
        profile_status = str(getattr(getattr(profile, "status", None), "value", getattr(profile, "status", ""))).lower()
        if profile and profile_status == str(PartnerStatus.SUSPENDED.value).lower():
            suspended_until = profile.suspended_until
            if suspended_until is not None and suspended_until.tzinfo is None:
                suspended_until = suspended_until.replace(tzinfo=timezone.utc)
            if suspended_until and datetime.now(timezone.utc).date() > suspended_until.date():
                profile.status = PartnerStatus.ACTIVE
                profile.suspended_until = None
                db.commit()
            else:
                raise HTTPException(status_code=401, detail="account_suspended")
    return ChatIdentity(role=role, id=entity.id, entity=entity)


class ChatService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = ChatRepository(db)
        self.escalation_created = False

    @staticmethod
    def _key(conversation_type, traveler_id, partner_id, admin_id, booking_id, cruise_id):
        return ":".join(
            str(value or 0)
            for value in (conversation_type, traveler_id, partner_id, admin_id, booking_id, cruise_id)
        )

    @staticmethod
    def _participant(conversation: ChatConversation, role: str) -> dict:
        if role == "traveler":
            entity = conversation.traveler
            return {"id": entity.id, "name": entity.full_name or entity.email, "role": role}
        if role == "partner":
            entity = conversation.partner
            profile = getattr(entity, "partner_profile", None)
            if isinstance(profile, list):
                profile = profile[0] if profile else None
            name = getattr(profile, "company_name", None) or entity.full_name or entity.email
            return {"id": entity.id, "name": name, "role": role}
        entity = conversation.admin
        return {"id": entity.id, "name": entity.email, "role": role}

    @staticmethod
    def _participant_roles(conversation_type: str) -> tuple[str, str]:
        left, right = conversation_type.split("_", 1)
        return left, right

    def assert_access(self, conversation: ChatConversation, identity: ChatIdentity) -> None:
        if conversation.conversation_type not in VALID_CONVERSATION_TYPES:
            raise HTTPException(status_code=404, detail="Conversation not found")
        if conversation.conversation_type == "traveler_partner" and conversation.source_conversation_id is None:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Partner chat requires an admin escalation")
        member_id = {
            "traveler": conversation.traveler_id,
            "partner": conversation.partner_id,
            "admin": conversation.admin_id,
        }[identity.role]
        if member_id != identity.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a conversation participant")

    def get_authorized(self, conversation_id: int, identity: ChatIdentity) -> ChatConversation:
        conversation = self.repo.get_conversation(conversation_id)
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found")
        self.assert_access(conversation, identity)
        return conversation

    def _user_with_role(self, user_id: int | None, role: str) -> User:
        user = self.db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first() if user_id else None
        if not user or _role_value(user) != role:
            raise HTTPException(status_code=404, detail=f"{role.title()} not found")
        return user

    def _admin(self, admin_id: int | None) -> Admin:
        query = self.db.query(Admin).filter(Admin.is_active.is_(True))
        admin = query.filter(Admin.id == admin_id).first() if admin_id else query.order_by(Admin.id.asc()).first()
        if not admin:
            raise HTTPException(status_code=404, detail="Admin not found")
        return admin

    def _context(self, payload: ConversationCreate):
        booking = None
        cruise = None
        if payload.booking_id:
            booking = (
                self.db.query(Booking)
                .filter(Booking.booking_reference == payload.booking_id)
                .first()
            )
            if not booking:
                raise HTTPException(status_code=404, detail="Booking not found")
        cruise_id = payload.cruise_id or (booking.cruise_id if booking else None)
        if payload.cruise_id and booking and booking.cruise_id != payload.cruise_id:
            raise HTTPException(status_code=400, detail="Booking does not belong to the supplied cruise")
        if cruise_id:
            cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
            if not cruise:
                raise HTTPException(status_code=404, detail="Cruise not found")
        return booking, cruise

    def _resolve_participants(self, payload: ConversationCreate, identity: ChatIdentity):
        conversation_type = payload.conversation_type
        if conversation_type not in VALID_CONVERSATION_TYPES:
            raise HTTPException(status_code=400, detail="Unsupported conversation type")
        if conversation_type == "traveler_partner":
            raise HTTPException(status_code=403, detail="Traveler-partner chat can only be created through admin escalation")
        allowed = set(self._participant_roles(conversation_type))
        if identity.role not in allowed:
            raise HTTPException(status_code=403, detail="Authenticated role cannot join this conversation type")
        # Support chat is always started by the traveler or partner — an admin
        # only ever replies inside a conversation someone else opened.
        if identity.role == "admin":
            raise HTTPException(status_code=403, detail="Admins can only reply to conversations started by travelers or partners")

        if conversation_type == "partner_admin":
            partner = self._user_with_role(identity.id, "partner")
            return None, partner, self._admin(None), None, None

        booking, cruise = self._context(payload)
        traveler_id = payload.traveler_id
        partner_id = payload.partner_id
        admin_id = payload.admin_id

        if identity.role == "traveler":
            if payload.admin_id is not None or payload.participant_id is not None:
                raise HTTPException(status_code=400, detail="Travelers cannot choose an admin")
            if payload.partner_id is not None or payload.cruise_id is not None:
                raise HTTPException(status_code=400, detail="Partner and cruise cannot be selected for traveler-admin chat")
            if traveler_id and traveler_id != identity.id:
                raise HTTPException(status_code=403, detail="Cannot create a conversation for another traveler")
            traveler_id = identity.id
        elif identity.role == "partner":
            if partner_id and partner_id != identity.id:
                raise HTTPException(status_code=403, detail="Cannot create a conversation for another partner")
            partner_id = identity.id
            if conversation_type == "traveler_partner":
                traveler_id = traveler_id or payload.participant_id
        else:
            if admin_id and admin_id != identity.id:
                raise HTTPException(status_code=403, detail="Cannot create a conversation for another admin")
            admin_id = identity.id
            if conversation_type == "traveler_admin":
                traveler_id = traveler_id or payload.participant_id

        if booking:
            if booking.user_id is None:
                raise HTTPException(status_code=400, detail="Guest bookings cannot be used for authenticated chat")
            if traveler_id and traveler_id != booking.user_id:
                raise HTTPException(status_code=403, detail="Booking does not belong to this traveler")
            traveler_id = booking.user_id
            if cruise and cruise.partner_id:
                if partner_id and partner_id != cruise.partner_id:
                    raise HTTPException(status_code=403, detail="Booking does not belong to this partner")
                partner_id = cruise.partner_id

        if conversation_type == "traveler_partner" and cruise:
            if cruise.partner_id is None:
                raise HTTPException(status_code=400, detail="Cruise has no assigned partner")
            if partner_id and partner_id != cruise.partner_id:
                raise HTTPException(status_code=403, detail="Cruise does not belong to this partner")
            partner_id = cruise.partner_id

        if conversation_type == "traveler_admin":
            traveler = self._user_with_role(traveler_id, "traveler")
            admin = self._admin(admin_id)
            partner = None
        else:
            traveler = self._user_with_role(traveler_id, "traveler")
            partner = self._user_with_role(partner_id, "partner")
            admin = None
            relationship = (
                self.db.query(Booking)
                .join(Cruise, Booking.cruise_id == Cruise.id)
                .filter(Booking.user_id == traveler.id, Cruise.partner_id == partner.id)
            )
            if cruise:
                relationship = relationship.filter(Booking.cruise_id == cruise.id)
            if booking:
                relationship = relationship.filter(Booking.id == booking.id)
            if not relationship.first():
                raise HTTPException(
                    status_code=403,
                    detail="Traveler and partner do not share an eligible booking",
                )

        return traveler, partner, admin, booking, cruise

    def get_or_create(self, payload: ConversationCreate, identity: ChatIdentity) -> ChatConversation:
        traveler, partner, admin, booking, cruise = self._resolve_participants(payload, identity)
        values = {
            "conversation_type": payload.conversation_type,
            "traveler_id": traveler.id if traveler else None,
            "partner_id": partner.id if partner else None,
            "admin_id": admin.id if admin else None,
            "booking_id": booking.id if booking else None,
            "cruise_id": cruise.id if cruise else None,
            "subject": payload.subject,
        }
        key = self._key(payload.conversation_type, values["traveler_id"], values["partner_id"], values["admin_id"], values["booking_id"], values["cruise_id"])
        existing = self.repo.get_by_key(key)
        if existing:
            return existing
        try:
            return self.repo.create_conversation(conversation_key=key, **values)
        except IntegrityError:
            self.db.rollback()
            existing = self.repo.get_by_key(key)
            if existing:
                return existing
            raise

    def message_out(self, message: ChatMessage) -> dict:
        if message.sender_role == "admin":
            entity = message.sender_admin
            sender_id = message.sender_admin_id
            name = entity.email
        else:
            entity = message.sender_user
            sender_id = message.sender_user_id
            name = entity.full_name or entity.email
        return {
            "message_id": message.id,
            "conversation_id": message.conversation_id,
            "sender_id": sender_id,
            "sender": name,
            "sender_role": message.sender_role,
            "message": chat_translation.original_text(message),   # as typed (content is the English)
            # …and in each reader's language (see chat_translation)
            **chat_translation.fields(message, message.conversation.conversation_type),
            "is_read": message.is_read,
            "read_at": message.read_at,
            "created_at": message.created_at,
        }

    def conversation_out(self, conversation: ChatConversation, identity: ChatIdentity) -> dict:
        roles = self._participant_roles(conversation.conversation_type)
        other_role = roles[1] if roles[0] == identity.role else roles[0]
        participants = [self._participant(conversation, role) for role in roles]
        last_message = self.repo.last_message(conversation.id)
        last_fields = chat_translation.fields(last_message, conversation.conversation_type) if last_message else {}
        return {
            "conversation_id": conversation.id,
            "conversation_type": conversation.conversation_type,
            "participant": self._participant(conversation, other_role),
            "participants": participants,
            "last_message": chat_translation.original_text(last_message) if last_message else None,
            "last_message_timestamp": last_message.created_at if last_message else None,
            # The preview in each reader's language
            "last_message_sender_role": last_message.sender_role if last_message else None,
            "last_message_language": last_fields.get("original_language"),
            "last_message_translations": last_fields.get("translations") or {},
            "unread_count": self.repo.unread_count(conversation.id, identity.role, identity.id),
            "booking_id": conversation.booking.booking_reference if conversation.booking else None,
            "cruise_id": conversation.cruise_id,
            "subject": conversation.subject,
            "priority": conversation.priority,
            "status": conversation.status or "open",
            "source_conversation_id": conversation.source_conversation_id,
            "created_at": conversation.created_at,
            "updated_at": conversation.updated_at,
        }

    def list_conversations(self, identity: ChatIdentity, participant_role=None, unread_only=False):
        results = []
        for conversation in self.repo.list_for_identity(identity.role, identity.id):
            if conversation.conversation_type not in VALID_CONVERSATION_TYPES:
                continue
            if (
                conversation.conversation_type == "traveler_partner"
                and conversation.source_conversation_id is None
            ):
                continue
            roles = self._participant_roles(conversation.conversation_type)
            other_role = roles[1] if roles[0] == identity.role else roles[0]
            if participant_role and other_role != participant_role:
                continue
            item = self.conversation_out(conversation, identity)
            # An admin only sees a chat once the traveler/partner has actually
            # written something — opening the chat window alone creates nothing
            # the admin should have to look at.
            if identity.role == "admin" and item["last_message"] is None:
                continue
            if unread_only and not item["unread_count"]:
                continue
            results.append(item)
        return results

    @staticmethod
    def participants_of(conversation: ChatConversation) -> list[tuple[str, int]]:
        """Every (role, id) in the conversation — the inbox channels to notify."""
        members = [
            ("traveler", conversation.traveler_id),
            ("partner", conversation.partner_id),
            ("admin", conversation.admin_id),
        ]
        return [(role, member_id) for role, member_id in members if member_id]

    def update_status(self, conversation_id: int, identity: ChatIdentity, new_status: str) -> ChatConversation:
        if identity.role != "admin":
            raise HTTPException(status_code=403, detail="Only admins can change conversation status")
        if new_status not in VALID_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid status")
        conversation = self.get_authorized(conversation_id, identity)
        conversation.status = new_status
        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def send_message(self, conversation: ChatConversation, identity: ChatIdentity, content: str) -> ChatMessage:
        # Support-desk lifecycle: the admin's first reply moves a chat to
        # in_progress; a traveler/partner writing into a completed chat reopens it.
        if identity.role == "admin" and conversation.status == "open":
            conversation.status = "in_progress"
        elif identity.role != "admin" and conversation.status == "completed":
            conversation.status = "open"
        # The language it's written in; a translation follows in the background
        # when the other side reads another language (chat_translation)
        language = chat_translation.detect_language(content)
        needs_translation = chat_translation.translation_target(conversation.conversation_type, identity.role, language)
        values = {
            "sender_role": identity.role,
            "content": content,
            "language": language,
            "translation_status": chat_translation.PENDING if needs_translation else chat_translation.NONE,
        }
        if identity.role == "admin":
            values["sender_admin_id"] = identity.id
        else:
            values["sender_user_id"] = identity.id
        return self.repo.create_message(conversation, **values)

    @staticmethod
    def _sent_by(message: ChatMessage, identity: ChatIdentity) -> bool:
        if identity.role == "admin":
            return message.sender_role == "admin" and message.sender_admin_id == identity.id
        return message.sender_role == identity.role and message.sender_user_id == identity.id

    def mark_message_read(self, message_id: int, identity: ChatIdentity):
        message = self.repo.get_message(message_id)
        if not message:
            raise HTTPException(status_code=404, detail="Message not found")
        self.get_authorized(message.conversation_id, identity)
        if self._sent_by(message, identity):
            raise HTTPException(status_code=403, detail="A sender cannot mark their own message as received")
        self.repo.mark_message_read(message)
        return message

    def unread_summary(self, identity: ChatIdentity) -> dict:
        counts = {"total_unread": 0, "travelers": 0, "partners": 0, "admins": 0}
        for conversation in self.repo.list_for_identity(identity.role, identity.id):
            if conversation.conversation_type not in VALID_CONVERSATION_TYPES:
                continue
            if (
                conversation.conversation_type == "traveler_partner"
                and conversation.source_conversation_id is None
            ):
                continue
            unread = self.repo.unread_count(conversation.id, identity.role, identity.id)
            roles = self._participant_roles(conversation.conversation_type)
            other_role = roles[1] if roles[0] == identity.role else roles[0]
            counts["total_unread"] += unread
            counts[f"{other_role}s"] += unread
        return counts

    def update_priority(self, conversation_id: int, identity: ChatIdentity, priority: str) -> ChatConversation:
        """Only the assigned admin may change a conversation's priority."""
        if identity.role != "admin":
            raise HTTPException(status_code=403, detail="Only admins can change conversation priority")
        conversation = self.get_authorized(conversation_id, identity)
        if conversation.conversation_type != "traveler_admin":
            raise HTTPException(status_code=400, detail="Priority can only be set on traveler-admin conversations")
        conversation.priority = priority
        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def escalate_to_partner(self, conversation_id: int, identity: ChatIdentity, booking_reference: str) -> ChatConversation:
        """Create/retrieve a traveler_partner conversation from a high-priority traveler_admin conversation."""
        # 1. Caller must be admin
        if identity.role != "admin":
            raise HTTPException(status_code=403, detail="Only admins can escalate conversations")
        # 2. Admin must be the assigned admin on this conversation
        source = self.get_authorized(conversation_id, identity)
        # 3. Source must be traveler_admin
        if source.conversation_type != "traveler_admin":
            raise HTTPException(status_code=400, detail="Only traveler-admin conversations can be escalated")
        # 4. Source must be high priority
        if source.priority != "high":
            raise HTTPException(status_code=400, detail="Conversation must be high priority before escalation")
        # 5. Booking must exist
        booking = self.db.query(Booking).filter(Booking.booking_reference == booking_reference).first()
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")
        # 6. Not a guest booking
        if booking.user_id is None:
            raise HTTPException(status_code=400, detail="Guest bookings cannot be used for escalation")
        # 7. Booking must belong to the traveler in the source conversation
        if booking.user_id != source.traveler_id:
            raise HTTPException(status_code=403, detail="Booking does not belong to this conversation's traveler")
        # 8. Booking must have a valid cruise
        cruise = booking.cruise
        if not cruise:
            raise HTTPException(status_code=400, detail="Booking has no associated cruise")
        # 9. Cruise must have an assigned partner
        if not cruise.partner_id:
            raise HTTPException(status_code=400, detail="Cruise has no assigned partner")
        partner_user = self.db.query(User).filter(User.id == cruise.partner_id, User.is_active.is_(True)).first()
        if not partner_user or _role_value(partner_user) != "partner":
            raise HTTPException(status_code=400, detail="Assigned partner is not an active partner user")
        # Also check Partner profile is not suspended
        partner_profile = self.db.query(Partner).filter(Partner.user_id == partner_user.id).first()
        if partner_profile:
            status_val = str(getattr(partner_profile.status, "value", partner_profile.status)).lower()
            suspended_until = partner_profile.suspended_until
            if suspended_until is not None and suspended_until.tzinfo is None:
                suspended_until = suspended_until.replace(tzinfo=timezone.utc)
            if status_val == "suspended" and not (
                suspended_until and datetime.now(timezone.utc).date() > suspended_until.date()
            ):
                raise HTTPException(status_code=400, detail="Assigned partner is currently suspended")

        # 10. Idempotent: check for existing escalated conversation via conversation_key
        key = self._key("traveler_partner", source.traveler_id, cruise.partner_id, None, booking.id, cruise.id)
        existing = self.repo.get_by_key(key)
        if existing:
            if existing.source_conversation_id is None:
                raise HTTPException(status_code=409, detail="Existing partner chat has no escalation source")
            self.escalation_created = False
            return existing

        # 11. Create the traveler_partner conversation
        try:
            partner_conv = self.repo.create_conversation(
                conversation_type="traveler_partner",
                conversation_key=key,
                traveler_id=source.traveler_id,
                partner_id=cruise.partner_id,
                admin_id=None,
                booking_id=booking.id,
                cruise_id=cruise.id,
                subject=source.subject,
                priority="high",
                source_conversation_id=source.id,
            )
        except IntegrityError:
            self.db.rollback()
            existing = self.repo.get_by_key(key)
            if existing:
                if existing.source_conversation_id is None:
                    raise HTTPException(status_code=409, detail="Existing partner chat has no escalation source")
                self.escalation_created = False
                return existing
            raise

        self.escalation_created = True
        return partner_conv
