from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import and_, or_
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
VALID_STATUSES = {"open", "in_progress", "resolved_by_partner", "completed"}

TRAVELER_FORWARDED_TEXT = "Your query has been forwarded to our cruise partner. They will review it and assist you shortly."
TRAVELER_FORWARDED_TEXT_AR = "تم تحويل استفسارك إلى شريكنا في الرحلة البحرية. سيقوم بمراجعته ومساعدتك قريباً."

PARTNER_WELCOME_TEXT = "Hi! I'm your cruise partner. I'm here to help with your query and answer any questions you may have."
PARTNER_WELCOME_TEXT_AR = "مرحباً! أنا شريكك في الرحلة البحرية. أنا هنا لمساعدتك في استفسارك والإجابة على أي أسئلة قد تكون لديك."

ESCALATION_TRAVELER_TEXT = PARTNER_WELCOME_TEXT
ESCALATION_TRAVELER_TEXT_AR = PARTNER_WELCOME_TEXT_AR


def is_admin_escalation_message(content: str | None) -> bool:
    return bool(content and "[Admin Escalation]" in content)


def is_escalation_confirmation_message(content: str | None) -> bool:
    if not content:
        return False
    return (
        "has been forwarded to our cruise partner" in content
        or "has been escalated to our cruise partner" in content
        or "تم تحويل استفسارك إلى شريكنا" in content
        or "تم تصعيد استفسارك بخصوص هذا الحجز إلى شريكنا" in content
    )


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
        self.status_changed = False
        self.escalation_message = None
        self.source_escalation_message = None
        self.resolution_message = None
        self.review_message = None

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
        if identity.role == "admin":
            # Partner–Traveler conversations must be visible only to the respective partner and traveler.
            # Admin should not see, access, or read these private conversations or their messages.
            # Admin should only see conversations explicitly created for Admin support (traveler_admin, partner_admin).
            if conversation.conversation_type == "traveler_partner":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Admin cannot access private Partner-Traveler conversations",
                )
            if conversation.conversation_type not in ("traveler_admin", "partner_admin"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Admin can only access conversations explicitly created for Admin support",
                )
            return
        elif identity.role == "traveler":
            if conversation.traveler_id != identity.id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a conversation participant")
        elif identity.role == "partner":
            if conversation.partner_id != identity.id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a conversation participant")
        else:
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
            query = self.db.query(Booking)
            b_str = str(payload.booking_id).strip()
            if b_str.isdigit():
                booking = query.filter(or_(Booking.booking_reference == b_str, Booking.id == int(b_str))).first()
            else:
                booking = query.filter(Booking.booking_reference == b_str).first()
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

    def _ensure_traveler_default_message(self, conversation: ChatConversation, admin_id: int | None = None) -> ChatMessage | None:
        """Create the automatic introductory message when a traveler initiates a chat."""
        if conversation.conversation_type != "traveler_admin":
            return None
        if self.repo.last_message(conversation.id) is not None:
            return None
        effective_admin_id = admin_id or conversation.admin_id
        if not effective_admin_id:
            first_admin = self.db.query(Admin).filter(Admin.is_active.is_(True)).order_by(Admin.id.asc()).first()
            if first_admin:
                effective_admin_id = first_admin.id
        default_content = (
            "Hello! Welcome to iCruise Support. How can we help you today? "
            "Please share your query or booking reference, and our team will assist you shortly."
        )
        default_translation = (
            "مرحباً بك في دعم iCruise! كيف يمكننا مساعدتك اليوم؟ "
            "يرجى مشاركة استفسارك أو رقم الحجز، وسيقوم فريقنا بمساعدتك قريباً."
        )
        return self.repo.create_message(
            conversation,
            sender_role="admin",
            sender_admin_id=effective_admin_id,
            content=default_content,
            language="en",
            translation=default_translation,
            translation_status=chat_translation.DONE,
            is_read=True,
            read_at=datetime.now(timezone.utc),
            read_by="admin,traveler,partner",
        )

    def get_or_create(self, payload: ConversationCreate, identity: ChatIdentity) -> ChatConversation:
        traveler, partner, admin, booking, cruise = self._resolve_participants(payload, identity)

        # 1. Prevent duplicate conversations when Traveler starts a chat (either with a booking or general support):
        if identity.role == "traveler":
            booking_filter = (
                (ChatConversation.booking_id == booking.id)
                if booking
                else (ChatConversation.booking_id.is_(None))
            )
            existing_convs = (
                self.db.query(ChatConversation)
                .filter(
                    ChatConversation.conversation_type == payload.conversation_type,
                    ChatConversation.traveler_id == traveler.id,
                    booking_filter,
                )
                .order_by(ChatConversation.updated_at.desc(), ChatConversation.id.desc())
                .all()
            )
            # Reuse existing Open, In Progress, or Resolved by Partner conversation instead of creating a duplicate
            active_conv = next(
                (c for c in existing_convs if c.status in ("open", "in_progress", "resolved_by_partner")),
                None,
            )
            if active_conv:
                # Preserve existing messages, conversation ID, and status
                self._ensure_traveler_default_message(active_conv, active_conv.admin_id)
                return active_conv

            # If an existing completed conversation exists and not forcing a new chat, return it for read-only history
            if existing_convs and not getattr(payload, "force_new", False):
                return existing_convs[0]

        values = {
            "conversation_type": payload.conversation_type,
            "traveler_id": traveler.id if traveler else None,
            "partner_id": partner.id if partner else None,
            "admin_id": admin.id if admin else None,
            "booking_id": booking.id if booking else None,
            "cruise_id": cruise.id if cruise else None,
            "subject": payload.subject,
        }
        base_key = self._key(payload.conversation_type, values["traveler_id"], values["partner_id"], values["admin_id"], values["booking_id"], values["cruise_id"])
        existing = self.repo.get_by_key(base_key)
        if existing:
            if existing.status in ("open", "in_progress", "resolved_by_partner"):
                if identity.role == "traveler":
                    self._ensure_traveler_default_message(existing, existing.admin_id)
                return existing
            if not getattr(payload, "force_new", False):
                return existing
            # If completed and forcing new chat, generate a unique key sequence
            seq = 2
            candidate_key = f"{base_key}:{seq}"
            while self.repo.get_by_key(candidate_key):
                seq += 1
                candidate_key = f"{base_key}:{seq}"
            key = candidate_key
        else:
            key = base_key

        try:
            conv = self.repo.create_conversation(conversation_key=key, **values)
            if identity.role == "traveler":
                self._ensure_traveler_default_message(conv, admin.id if admin else conv.admin_id)
            return conv
        except IntegrityError:
            self.db.rollback()
            # Enforce duplicate prevention on concurrent requests
            if identity.role == "traveler":
                booking_filter = (
                    (ChatConversation.booking_id == booking.id)
                    if booking
                    else (ChatConversation.booking_id.is_(None))
                )
                concurrent_active = (
                    self.db.query(ChatConversation)
                    .filter(
                        ChatConversation.conversation_type == payload.conversation_type,
                        ChatConversation.traveler_id == traveler.id,
                        booking_filter,
                        ChatConversation.status.in_(("open", "in_progress", "resolved_by_partner")),
                    )
                    .order_by(ChatConversation.updated_at.desc(), ChatConversation.id.desc())
                    .first()
                )
                if concurrent_active:
                    return concurrent_active
            existing = self.repo.get_by_key(key)
            if existing:
                if identity.role == "traveler":
                    self._ensure_traveler_default_message(existing, existing.admin_id)
                return existing
            raise


    def message_out(self, message: ChatMessage, identity: ChatIdentity | None = None) -> dict:
        is_read = message.is_read
        if identity:
            read_roles = set(r.strip() for r in (getattr(message, "read_by", None) or "").split(",") if r.strip())
            if message.sender_role == identity.role:
                is_read = True
            elif read_roles:
                is_read = identity.role in read_roles

        if identity and identity.role == "traveler":
            msg_content = message.content or ""
            if is_admin_escalation_message(msg_content):
                partner_name = "Cruise Partner"
                if message.conversation and message.conversation.partner:
                    profile = getattr(message.conversation.partner, "partner_profile", None)
                    if isinstance(profile, list):
                        profile = profile[0] if profile else None
                    partner_name = getattr(profile, "company_name", None) or message.conversation.partner.full_name or "Cruise Partner"

                return {
                    "message_id": message.id,
                    "conversation_id": message.conversation_id,
                    "sender_id": message.conversation.partner_id if message.conversation else None,
                    "sender": partner_name,
                    "sender_role": "partner",
                    "message": PARTNER_WELCOME_TEXT,
                    "original_language": "en",
                    "translations": {
                        "en": PARTNER_WELCOME_TEXT,
                        "ar": PARTNER_WELCOME_TEXT_AR,
                    },
                    "translation_status": "done",
                    "is_read": is_read,
                    "read_at": message.read_at,
                    "created_at": message.created_at,
                }
            if "[Partner Resolution]" in msg_content:
                res_txt = "Your cruise partner has resolved your query. Our support team is conducting a final review."
                res_txt_ar = "قام شريك الرحلة البحرية بحل استفسارك. يقوم فريق الدعم لدينا بالمراجعة النهائية."
                return {
                    "message_id": message.id,
                    "conversation_id": message.conversation_id,
                    "sender_id": message.sender_user_id,
                    "sender": "Cruise Partner",
                    "sender_role": "partner",
                    "message": res_txt,
                    "original_language": "en",
                    "translations": {"en": res_txt, "ar": res_txt_ar},
                    "translation_status": "done",
                    "is_read": is_read,
                    "read_at": message.read_at,
                    "created_at": message.created_at,
                }
            if "[Admin Action Requested]" in msg_content:
                act_txt = "Our support team and cruise partner are continuing to assist you with your booking."
                act_txt_ar = "يقوم فريق الدعم وشريك الرحلة البحرية بمتابعة طلبك."
                return {
                    "message_id": message.id,
                    "conversation_id": message.conversation_id,
                    "sender_id": message.sender_admin_id,
                    "sender": "iCruise Support",
                    "sender_role": "admin",
                    "message": act_txt,
                    "original_language": "en",
                    "translations": {"en": act_txt, "ar": act_txt_ar},
                    "translation_status": "done",
                    "is_read": is_read,
                    "read_at": message.read_at,
                    "created_at": message.created_at,
                }
            if "[Admin Resolution Accepted]" in msg_content:
                acc_txt = "Your query has been resolved and marked as Completed. Thank you for contacting iCruise Support!"
                acc_txt_ar = "تم حل استفسارك واكتمال المحادثة. شكراً لتواصلك مع دعم iCruise!"
                return {
                    "message_id": message.id,
                    "conversation_id": message.conversation_id,
                    "sender_id": message.sender_admin_id,
                    "sender": "iCruise Support",
                    "sender_role": "admin",
                    "message": acc_txt,
                    "original_language": "en",
                    "translations": {"en": acc_txt, "ar": acc_txt_ar},
                    "translation_status": "done",
                    "is_read": is_read,
                    "read_at": message.read_at,
                    "created_at": message.created_at,
                }

        if message.sender_role == "admin":
            entity = message.sender_admin
            sender_id = message.sender_admin_id
            name = entity.email if entity else "iCruise Support"
        else:
            entity = message.sender_user
            sender_id = message.sender_user_id
            name = (entity.full_name or entity.email) if entity else "User"
        return {
            "message_id": message.id,
            "conversation_id": message.conversation_id,
            "sender_id": sender_id,
            "sender": name,
            "sender_role": message.sender_role,
            "message": chat_translation.original_text(message),   # as typed (content is the English)
            # …and in each reader's language (see chat_translation)
            **chat_translation.fields(message, message.conversation.conversation_type),
            "is_read": is_read,
            "read_at": message.read_at,
            "created_at": message.created_at,
        }

    def conversation_out(self, conversation: ChatConversation, identity: ChatIdentity) -> dict:
        roles = self._participant_roles(conversation.conversation_type)
        other_role = roles[1] if roles[0] == identity.role else roles[0]
        participants = [self._participant(conversation, role) for role in roles]
        last_message = self.repo.last_message(conversation.id)

        # Admin Escalation visibility: Hide automatic confirmation from Admin
        if identity.role == "admin" and last_message and is_escalation_confirmation_message(last_message.content):
            all_prev = (
                self.db.query(ChatMessage)
                .filter(
                    ChatMessage.conversation_id == conversation.id,
                    ChatMessage.id != last_message.id,
                )
                .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
                .all()
            )
            last_message = next((m for m in all_prev if not is_escalation_confirmation_message(m.content)), None)

        last_fields = chat_translation.fields(last_message, conversation.conversation_type) if last_message else {}
        last_text = chat_translation.original_text(last_message) if last_message else None
        last_translations = last_fields.get("translations") or {}
        last_lang = last_fields.get("original_language")

        if identity.role == "traveler" and last_message:
            c = last_message.content or ""
            if is_admin_escalation_message(c):
                last_text = PARTNER_WELCOME_TEXT
                last_lang = "en"
                last_translations = {
                    "en": PARTNER_WELCOME_TEXT,
                    "ar": PARTNER_WELCOME_TEXT_AR,
                }
            elif "[Partner Resolution]" in c:
                last_text = "Your cruise partner has resolved your query. Our support team is conducting a final review."
                last_lang = "en"
                last_translations = {
                    "en": "Your cruise partner has resolved your query. Our support team is conducting a final review.",
                    "ar": "قام شريك الرحلة البحرية بحل استفسارك. يقوم فريق الدعم لدينا بالمراجعة النهائية.",
                }
            elif "[Admin Action Requested]" in c:
                last_text = "Our support team and cruise partner are continuing to assist you with your booking."
                last_lang = "en"
                last_translations = {
                    "en": "Our support team and cruise partner are continuing to assist you with your booking.",
                    "ar": "يقوم فريق الدعم وشريك الرحلة البحرية بمتابعة طلبك.",
                }
            elif "[Admin Resolution Accepted]" in c:
                last_text = "Your query has been resolved and marked as Completed. Thank you for contacting iCruise Support!"
                last_lang = "en"
                last_translations = {
                    "en": "Your query has been resolved and marked as Completed. Thank you for contacting iCruise Support!",
                    "ar": "تم حل استفسارك واكتمال المحادثة. شكراً لتواصلك مع دعم iCruise!",
                }

        # Resolve authoritative booking_reference
        booking_ref = None
        if conversation.booking:
            booking_ref = conversation.booking.booking_reference or f"BK-{conversation.booking.id}"
        elif conversation.booking_id:
            b_item = self.db.query(Booking).filter(Booking.id == conversation.booking_id).first()
            booking_ref = (b_item.booking_reference if b_item else None) or f"BK-{conversation.booking_id}"

        # Resolve resolution_summary for partner resolution review
        resolution_summary = None
        res_msg = (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == conversation.id,
                ChatMessage.content.like("%[Partner Resolution]%"),
            )
            .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
            .first()
        )
        if not res_msg and conversation.source_conversation_id:
            res_msg = (
                self.db.query(ChatMessage)
                .filter(
                    ChatMessage.conversation_id == conversation.source_conversation_id,
                    ChatMessage.content.like("%[Partner Resolution]%"),
                )
                .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
                .first()
            )
        if res_msg:
            lines = res_msg.content.split("\n")
            summary_lines = []
            capture = False
            for line in lines:
                if "Resolution Summary:" in line:
                    capture = True
                    after = line.split("Resolution Summary:", 1)[1].strip()
                    if after:
                        summary_lines.append(after)
                elif capture:
                    summary_lines.append(line)
            resolution_summary = "\n".join(summary_lines).strip() or res_msg.content

        return {
            "conversation_id": conversation.id,
            "conversation_type": conversation.conversation_type,
            "participant": self._participant(conversation, other_role),
            "participants": participants,
            "last_message": last_text,
            "last_message_timestamp": last_message.created_at if last_message else None,
            # The preview in each reader's language
            "last_message_sender_role": last_message.sender_role if last_message else None,
            "last_message_language": last_lang,
            "last_message_translations": last_translations,
            "unread_count": self.repo.unread_count(conversation.id, identity.role, identity.id),
            "booking_id": booking_ref,
            "resolution_summary": resolution_summary,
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
            if identity.role == "admin" and conversation.conversation_type not in ("traveler_admin", "partner_admin"):
                continue
            roles = self._participant_roles(conversation.conversation_type)
            other_role = roles[1] if roles[0] == identity.role else roles[0]
            if participant_role and other_role != participant_role:
                continue
            item = self.conversation_out(conversation, identity)
            # An admin only sees a chat once the traveler/partner has actually
            # written something — opening the chat window alone creates nothing
            # the admin should have to look at.
            if identity.role == "admin" and not self.repo.has_client_message(conversation.id):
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
        conversation.updated_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def resolve_by_partner(self, conversation_id: int, identity: ChatIdentity, resolution_summary: str) -> ChatConversation:
        if identity.role != "partner":
            raise HTTPException(status_code=403, detail="Only assigned partners can mark queries as resolved")

        conversation = self.get_authorized(conversation_id, identity)
        if conversation.status == "completed":
            raise HTTPException(status_code=400, detail="Completed conversations cannot be resolved or modified")

        conversation.status = "resolved_by_partner"
        conversation.updated_at = datetime.now(timezone.utc)

        source = None
        if conversation.source_conversation_id:
            source = self.repo.get_conversation(conversation.source_conversation_id)
            if source and source.status != "completed":
                source.status = "resolved_by_partner"
                source.updated_at = datetime.now(timezone.utc)

        booking_ref = (
            (conversation.booking.booking_reference if conversation.booking else None)
            or (source.booking.booking_reference if source and source.booking else None)
            or (f"BK-{conversation.booking_id}" if conversation.booking_id else f"#{conversation.id}")
        )
        summary_clean = resolution_summary.strip()
        res_content = (
            f"📋 [Partner Resolution]\n"
            f"Booking ID: {booking_ref}\n"
            f"Resolution Summary: {summary_clean}"
        )

        self.resolution_message = self.repo.create_message(
            conversation,
            sender_role="partner",
            sender_user_id=identity.id,
            content=res_content,
            language="en",
            translation_status=chat_translation.NONE,
            is_read=False,
            read_by="partner",
        )

        if source:
            self.repo.create_message(
                source,
                sender_role="partner",
                sender_user_id=identity.id,
                content=res_content,
                language="en",
                translation_status=chat_translation.NONE,
                is_read=False,
                read_by="partner",
            )

        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def accept_resolution(self, conversation_id: int, identity: ChatIdentity) -> ChatConversation:
        if identity.role != "admin":
            raise HTTPException(status_code=403, detail="Only admins can accept resolutions")

        conversation = self.get_authorized(conversation_id, identity)
        conversation.status = "completed"
        conversation.updated_at = datetime.now(timezone.utc)

        linked_convs = []
        if conversation.source_conversation_id:
            source = self.repo.get_conversation(conversation.source_conversation_id)
            if source:
                source.status = "completed"
                source.updated_at = datetime.now(timezone.utc)
                linked_convs.append(source)

        children = self.db.query(ChatConversation).filter(ChatConversation.source_conversation_id == conversation.id).all()
        for child in children:
            child.status = "completed"
            child.updated_at = datetime.now(timezone.utc)
            linked_convs.append(child)

        admin_email = getattr(identity.entity, "email", "Admin")
        accept_content = (
            f"✅ [Admin Resolution Accepted]\n"
            f"Admin ({admin_email}) has reviewed and accepted the partner's resolution. "
            f"The conversation is now completed."
        )

        self.review_message = self.repo.create_message(
            conversation,
            sender_role="admin",
            sender_admin_id=identity.id,
            content=accept_content,
            language="en",
            translation_status=chat_translation.NONE,
            is_read=False,
            read_by="admin",
        )
        for linked in linked_convs:
            self.repo.create_message(
                linked,
                sender_role="admin",
                sender_admin_id=identity.id,
                content=accept_content,
                language="en",
                translation_status=chat_translation.NONE,
                is_read=False,
                read_by="admin",
            )

        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def request_further_action(self, conversation_id: int, identity: ChatIdentity, reason: str) -> ChatConversation:
        if identity.role != "admin":
            raise HTTPException(status_code=403, detail="Only admins can request further action")

        conversation = self.get_authorized(conversation_id, identity)
        conversation.status = "in_progress"
        conversation.updated_at = datetime.now(timezone.utc)

        linked_convs = []
        if conversation.source_conversation_id:
            source = self.repo.get_conversation(conversation.source_conversation_id)
            if source:
                source.status = "in_progress"
                source.updated_at = datetime.now(timezone.utc)
                linked_convs.append(source)

        children = self.db.query(ChatConversation).filter(ChatConversation.source_conversation_id == conversation.id).all()
        for child in children:
            child.status = "in_progress"
            child.updated_at = datetime.now(timezone.utc)
            linked_convs.append(child)

        reason_clean = reason.strip()
        admin_email = getattr(identity.entity, "email", "Admin")
        action_content = (
            f"⚠️ [Admin Action Requested]\n"
            f"Admin ({admin_email}) requested further action:\n"
            f"{reason_clean}"
        )

        self.review_message = self.repo.create_message(
            conversation,
            sender_role="admin",
            sender_admin_id=identity.id,
            content=action_content,
            language="en",
            translation_status=chat_translation.NONE,
            is_read=False,
            read_by="admin",
        )
        for linked in linked_convs:
            self.repo.create_message(
                linked,
                sender_role="admin",
                sender_admin_id=identity.id,
                content=action_content,
                language="en",
                translation_status=chat_translation.NONE,
                is_read=False,
                read_by="admin",
            )

        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def send_message(self, conversation: ChatConversation, identity: ChatIdentity, content: str) -> ChatMessage:
        # Completed conversations are read-only: prevent further messaging
        if conversation.status == "completed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This conversation has been completed and is now read-only."
            )

        # Deduplicate rapid identical submissions (e.g. repeated "hi" from double clicks or retries)
        last_msg = self.repo.last_message(conversation.id)
        if last_msg and last_msg.content == content and last_msg.sender_role == identity.role:
            sender_id = last_msg.sender_admin_id if identity.role == "admin" else last_msg.sender_user_id
            if sender_id == identity.id:
                now_utc = datetime.now(timezone.utc)
                msg_created = last_msg.created_at
                if msg_created and msg_created.tzinfo is None:
                    msg_created = msg_created.replace(tzinfo=timezone.utc)
                if msg_created and (now_utc - msg_created).total_seconds() < 2.5:
                    self.status_changed = False
                    return last_msg

        # Support-desk lifecycle:
        # Admin reply moves open traveler_admin or partner_admin chat to in_progress
        # Partner reply moves open traveler_partner chat to in_progress
        self.status_changed = False
        if conversation.status == "open":
            if conversation.conversation_type in ("traveler_admin", "partner_admin") and identity.role == "admin":
                conversation.status = "in_progress"
                conversation.updated_at = datetime.now(timezone.utc)
                self.status_changed = True
            elif conversation.conversation_type == "traveler_partner" and identity.role == "partner":
                conversation.status = "in_progress"
                conversation.updated_at = datetime.now(timezone.utc)
                self.status_changed = True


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
            if identity.role == "admin" and conversation.conversation_type not in ("traveler_admin", "partner_admin"):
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
        if conversation.status == "completed":
            raise HTTPException(status_code=400, detail="Cannot change priority on a completed conversation")
        if conversation.conversation_type != "traveler_admin":
            raise HTTPException(status_code=400, detail="Priority can only be set on traveler-admin conversations")
        conversation.priority = priority
        self.db.commit()
        self.db.refresh(conversation)
        return conversation

    def escalate_to_partner(
        self,
        conversation_id: int,
        identity: ChatIdentity,
        booking_reference: str,
        action_required: str | None = None,
    ) -> ChatConversation:
        """Create/retrieve a traveler_partner conversation from a high-priority traveler_admin conversation,
        and automatically send the assigned Partner a message containing the actual Traveler query, booking ID,
        and required action."""
        # 1. Caller must be admin
        if identity.role != "admin":
            raise HTTPException(status_code=403, detail="Only admins can escalate conversations")
        # 2. Admin must be the assigned admin on this conversation
        source = self.get_authorized(conversation_id, identity)
        if source.status == "completed":
            raise HTTPException(status_code=400, detail="Cannot escalate a completed conversation")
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

        if not source.booking_id:
            source.booking_id = booking.id
        if not source.cruise_id:
            source.cruise_id = cruise.id

        # 10. Extract actual traveler query from source conversation
        traveler_msg = (
            self.db.query(ChatMessage)
            .filter(ChatMessage.conversation_id == source.id, ChatMessage.sender_role == "traveler")
            .order_by(ChatMessage.created_at.desc())
            .first()
        )
        traveler_query = traveler_msg.content if traveler_msg else (source.subject or f"Booking inquiry regarding {booking.booking_reference}")

        # 11. Format required action text
        action_text = (
            action_required.strip()
            if action_required and action_required.strip()
            else f"Please review the traveler's inquiry regarding booking {booking.booking_reference} and coordinate directly with them to provide assistance and resolution."
        )

        escalation_message_content = (
            f"🚨 [Admin Escalation]\n"
            f"Booking ID: {booking.booking_reference}\n"
            f"Traveler: {source.traveler.full_name or source.traveler.email}\n"
            f"Traveler Query: \"{traveler_query}\"\n\n"
            f"Required Action: {action_text}"
        )

        # 12. Idempotent: check for existing escalated conversation for this source conversation
        partner_conv = (
            self.db.query(ChatConversation)
            .filter(
                ChatConversation.conversation_type == "traveler_partner",
                ChatConversation.source_conversation_id == source.id,
            )
            .first()
        )

        if partner_conv:
            self.escalation_created = False
        else:
            base_key = self._key("traveler_partner", source.traveler_id, cruise.partner_id, None, booking.id, cruise.id)
            key = base_key
            if self.repo.get_by_key(key):
                seq = 2
                candidate_key = f"{base_key}:{seq}"
                while self.repo.get_by_key(candidate_key):
                    seq += 1
                    candidate_key = f"{base_key}:{seq}"
                key = candidate_key
            # Create the traveler_partner conversation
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
                    status="open",
                    source_conversation_id=source.id,
                )
                self.escalation_created = True
            except IntegrityError:
                self.db.rollback()
                existing = self.repo.get_by_key(key)
                if existing:
                    if existing.source_conversation_id is None:
                        raise HTTPException(status_code=409, detail="Existing partner chat has no escalation source")
                    self.escalation_created = False
                    partner_conv = existing
                else:
                    raise

        # 13. Automatically send the assigned Partner the escalation message (prevent duplicate automatic messages)
        has_esc_msg = (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == partner_conv.id,
                ChatMessage.sender_role == "admin",
                ChatMessage.content.like("%[Admin Escalation]%"),
            )
            .first()
        )
        if not has_esc_msg:
            self.escalation_message = self.repo.create_message(
                partner_conv,
                sender_role="admin",
                sender_admin_id=identity.id,
                content=escalation_message_content,
                language="en",
                translation_status=chat_translation.NONE,
                is_read=False,
                read_by="admin",
            )
        else:
            self.escalation_message = None

        # 14. Inform traveler in source conversation (prevent duplicate automatic messages)
        has_source_notice = (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.conversation_id == source.id,
                ChatMessage.sender_role == "admin",
            )
            .all()
        )
        already_notified = any(is_escalation_confirmation_message(m.content) for m in has_source_notice)
        if not already_notified:
            self.source_escalation_message = self.repo.create_message(
                source,
                sender_role="admin",
                sender_admin_id=identity.id,
                content=TRAVELER_FORWARDED_TEXT,
                language="en",
                translation=TRAVELER_FORWARDED_TEXT_AR,
                translation_status=chat_translation.DONE,
                is_read=False,
                read_by="admin",
            )
        else:
            self.source_escalation_message = None

        return partner_conv
