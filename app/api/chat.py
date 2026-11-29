from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.chat_ws import chat_manager
from app.core.dependencies import get_current_user
from app.db.session import SessionLocal, get_db
from app.models.admin import Admin
from app.models.chat import ChatConversation
from app.schemas.chat import (
    ConversationCreate,
    ConversationOut,
    EscalateRequest,
    EscalationOut,
    FurtherActionRequest,
    MessageCreate,
    MessageOut,
    MessagePage,
    ParticipantRole,
    PriorityUpdate,
    ReadResult,
    ResolveRequest,
    StatusUpdate,
    UnreadCountOut,
)
from app.services import chat_translation
from app.services.chat_service import (
    ESCALATION_TRAVELER_TEXT,
    ESCALATION_TRAVELER_TEXT_AR,
    PARTNER_WELCOME_TEXT,
    PARTNER_WELCOME_TEXT_AR,
    TRAVELER_FORWARDED_TEXT,
    TRAVELER_FORWARDED_TEXT_AR,
    ChatIdentity,
    ChatService,
    identity_from_entity,
    identity_from_token,
    is_escalation_confirmation_message,
)


router = APIRouter()


async def _announce_message(service: ChatService, conversation, message_out: dict) -> None:
    """Push a new message to the open thread AND every participant's inbox,
    so badges/lists update even for users who don't have that chat open."""
    encoded = jsonable_encoder(message_out)

    participants = service.participants_of(conversation)
    msg_text = str(message_out.get("message") or "")
    is_escalation = "[Admin Escalation]" in msg_text
    is_confirmation = is_escalation_confirmation_message(msg_text)
    is_resolution = "[Partner Resolution]" in msg_text
    is_action = "[Admin Action Requested]" in msg_text
    is_accept = "[Admin Resolution Accepted]" in msg_text

    # 3. Escalation confirmation note: visible only to Traveler, hidden from Admin
    if is_confirmation:
        traveler_participants = [p for p in participants if p[0] == "traveler"]
        await chat_manager.notify_inboxes(
            traveler_participants,
            {"type": "chat_message", "conversation_id": conversation.id, "message": encoded},
        )
        await chat_manager.broadcast(conversation.id, {"type": "message", "message": encoded})
        return

    await chat_manager.broadcast(conversation.id, {"type": "message", "message": encoded})

    if is_escalation:
        traveler_encoded = None
        for role, member_id in participants:
            if role == "traveler":
                if traveler_encoded is None:
                    partner_name = "Cruise Partner"
                    if conversation and getattr(conversation, "partner", None):
                        profile = getattr(conversation.partner, "partner_profile", None)
                        if isinstance(profile, list):
                            profile = profile[0] if profile else None
                        partner_name = getattr(profile, "company_name", None) or conversation.partner.full_name or "Cruise Partner"
                    traveler_msg = dict(encoded)
                    traveler_msg["message"] = PARTNER_WELCOME_TEXT
                    traveler_msg["sender"] = partner_name
                    traveler_msg["sender_role"] = "partner"
                    traveler_msg["translations"] = {
                        "en": PARTNER_WELCOME_TEXT,
                        "ar": PARTNER_WELCOME_TEXT_AR,
                    }
                    traveler_encoded = traveler_msg
                await chat_manager.notify_inboxes(
                    [(role, member_id)],
                    {"type": "chat_message", "conversation_id": conversation.id, "message": traveler_encoded},
                )
            else:
                await chat_manager.notify_inboxes(
                    [(role, member_id)],
                    {"type": "chat_message", "conversation_id": conversation.id, "message": encoded},
                )
    elif is_resolution or is_action or is_accept:
        traveler_encoded = None
        for role, member_id in participants:
            if role == "traveler":
                if traveler_encoded is None:
                    if is_resolution:
                        clean_text = "Your cruise partner has resolved your query. Our support team is conducting a final review."
                        clean_ar = "قام شريك الرحلة البحرية بحل استفسارك. يقوم فريق الدعم لدينا بالمراجعة النهائية."
                    elif is_action:
                        clean_text = "Our support team and cruise partner are continuing to assist you with your booking."
                        clean_ar = "يقوم فريق الدعم وشريك الرحلة البحرية بمتابعة طلبك."
                    else:
                        clean_text = "Our support team has verified and accepted the resolution for your booking."
                        clean_ar = "قام فريق الدعم لدينا بالتحقق من الحل وقبوله لحجزك."
                    traveler_msg = dict(encoded)
                    traveler_msg["message"] = clean_text
                    traveler_msg["translations"] = {"en": clean_text, "ar": clean_ar}
                    traveler_encoded = traveler_msg
                await chat_manager.notify_inboxes(
                    [(role, member_id)],
                    {"type": "chat_message", "conversation_id": conversation.id, "message": traveler_encoded},
                )
            else:
                await chat_manager.notify_inboxes(
                    [(role, member_id)],
                    {"type": "chat_message", "conversation_id": conversation.id, "message": encoded},
                )
    else:
        await chat_manager.notify_inboxes(
            participants,
            {"type": "chat_message", "conversation_id": conversation.id, "message": encoded},
        )


def get_chat_identity(current_user=Depends(get_current_user)) -> ChatIdentity:
    return identity_from_entity(current_user)


@router.post("/conversations", response_model=ConversationOut)
async def create_or_get_conversation(
    payload: ConversationCreate,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.get_or_create(payload, identity)
    parts = list(service.participants_of(conversation))
    if conversation.conversation_type in ("traveler_admin", "partner_admin"):
        admin_ids = [a.id for a in db.query(Admin.id).filter(Admin.is_active.is_(True)).all()]
        for aid in admin_ids:
            if ("admin", aid) not in parts:
                parts.append(("admin", aid))
    await chat_manager.notify_inboxes(parts, {
        "type": "conversation_created",
        "conversation_id": conversation.id,
        "booking_id": conversation.booking_id,
        "status": conversation.status,
    })
    return service.conversation_out(conversation, identity)


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    participant_role: ParticipantRole | None = Query(None),
    unread_only: bool = Query(False),
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    return ChatService(db).list_conversations(identity, participant_role, unread_only)


@router.get("/unread-count", response_model=UnreadCountOut)
def unread_count(
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    return ChatService(db).unread_summary(identity)


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.get_authorized(conversation_id, identity)
    return service.conversation_out(conversation, identity)


@router.get("/conversations/{conversation_id}/messages", response_model=MessagePage)
def get_messages(
    conversation_id: int,
    background: BackgroundTasks,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.get_authorized(conversation_id, identity)
    total, messages = service.repo.list_messages(conversation_id, (page - 1) * page_size, page_size)
    if identity.role == "admin":
        messages = [m for m in messages if not is_escalation_confirmation_message(m.content)]
    # Messages from before live translation (or whose translation failed) are
    # translated now; each arrives over the chat socket
    pending = chat_translation.due(db, messages, conversation.conversation_type)
    if pending:
        background.add_task(chat_translation.translate_and_announce, db.get_bind(), pending)
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "messages": [service.message_out(message, identity) for message in messages],
    }


@router.post("/conversations/{conversation_id}/messages", response_model=MessageOut)
async def send_message(
    conversation_id: int,
    payload: MessageCreate,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.get_authorized(conversation_id, identity)
    message = service.send_message(conversation, identity, payload.message)
    result = service.message_out(message)
    await _announce_message(service, conversation, result)
    if service.status_changed:
        participants = list(service.participants_of(conversation))
        if (identity.role, identity.id) not in participants:
            participants.append((identity.role, identity.id))
        status_payload = {
            "type": "chat_status",
            "conversation_id": conversation.id,
            "status": conversation.status,
            "updated_at": conversation.updated_at.isoformat() if conversation.updated_at else None,
        }
        await chat_manager.notify_inboxes(participants, status_payload)
        await chat_manager.broadcast(conversation.id, {
            "type": "status",
            "conversation_id": conversation.id,
            "status": conversation.status,
            "updated_at": status_payload["updated_at"],
        })
    # Delivered as typed; the translation follows over the chat socket
    if message.translation_status == chat_translation.PENDING:
        background.add_task(chat_translation.translate_and_announce, db.get_bind(), [message.id])
    return result


@router.patch("/messages/{message_id}/read", response_model=MessageOut)
async def mark_message_read(
    message_id: int,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    message = service.mark_message_read(message_id, identity)
    result = service.message_out(message, identity)
    await chat_manager.broadcast(
        message.conversation_id,
        {"type": "read", "message_id": message.id, "read_at": result["read_at"].isoformat()},
    )
    await chat_manager.notify_inboxes(
        [(identity.role, identity.id)],
        {"type": "chat_read", "conversation_id": message.conversation_id},
    )
    return result


@router.patch("/conversations/{conversation_id}/read", response_model=ReadResult)
async def mark_conversation_read(
    conversation_id: int,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    service.get_authorized(conversation_id, identity)
    count = service.repo.mark_conversation_read(conversation_id, identity.role, identity.id)
    await chat_manager.broadcast(
        conversation_id,
        {"type": "read", "conversation_id": conversation_id, "marked_read": count},
    )
    # Keep the reader's badge in sync across all their open tabs.
    await chat_manager.notify_inboxes(
        [(identity.role, identity.id)],
        {"type": "chat_read", "conversation_id": conversation_id},
    )
    return {"marked_read": count}


@router.patch("/conversations/{conversation_id}/status", response_model=ConversationOut)
async def update_status(
    conversation_id: int,
    payload: StatusUpdate,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.update_status(conversation_id, identity, payload.status)
    participants = list(service.participants_of(conversation))
    if (identity.role, identity.id) not in participants:
        participants.append((identity.role, identity.id))
    status_payload = {
        "type": "chat_status",
        "conversation_id": conversation.id,
        "status": conversation.status,
        "updated_at": conversation.updated_at.isoformat() if conversation.updated_at else None,
    }
    await chat_manager.notify_inboxes(participants, status_payload)
    await chat_manager.broadcast(conversation.id, {
        "type": "status",
        "conversation_id": conversation.id,
        "status": conversation.status,
        "updated_at": status_payload["updated_at"],
    })
    return service.conversation_out(conversation, identity)


@router.patch("/conversations/{conversation_id}/priority", response_model=ConversationOut)
async def update_priority(
    conversation_id: int,
    payload: PriorityUpdate,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.update_priority(conversation_id, identity, payload.priority)
    parts = list(service.participants_of(conversation))
    if (identity.role, identity.id) not in parts:
        parts.append((identity.role, identity.id))
    await chat_manager.notify_inboxes(parts, {
        "type": "chat_priority",
        "conversation_id": conversation.id,
        "priority": conversation.priority,
    })
    await chat_manager.broadcast(conversation.id, {
        "type": "priority",
        "conversation_id": conversation.id,
        "priority": conversation.priority,
    })
    return service.conversation_out(conversation, identity)


@router.post("/conversations/{conversation_id}/escalate-to-partner", response_model=EscalationOut)
async def escalate_to_partner(
    conversation_id: int,
    payload: EscalateRequest,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    partner_conv = service.escalate_to_partner(conversation_id, identity, payload.booking_id, payload.action_required)
    
    # Broadcast and announce the escalation message to the Partner
    if service.escalation_message:
        escalation_result = service.message_out(service.escalation_message)
        await _announce_message(service, partner_conv, escalation_result)
        
    # Broadcast and announce notification note to source conversation (Traveler)
    if service.source_escalation_message:
        source_conv = service.repo.get_conversation(conversation_id)
        if source_conv:
            source_result = service.message_out(service.source_escalation_message)
            await _announce_message(service, source_conv, source_result)

    return {
        "status": "escalated",
        "requested_source_conversation_id": conversation_id,
        "original_source_conversation_id": partner_conv.source_conversation_id,
        "partner_conversation_id": partner_conv.id,
        "booking_id": payload.booking_id,
        "partner_id": partner_conv.partner_id,
        "cruise_id": partner_conv.cruise_id,
        "created": service.escalation_created,
    }


@router.post("/conversations/{conversation_id}/resolve", response_model=ConversationOut)
async def resolve_by_partner(
    conversation_id: int,
    payload: ResolveRequest,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.resolve_by_partner(conversation_id, identity, payload.resolution_summary)

    convs_to_notify = [conversation]
    if conversation.source_conversation_id:
        src = service.repo.get_conversation(conversation.source_conversation_id)
        if src:
            convs_to_notify.append(src)

    for conv in convs_to_notify:
        status_payload = {
            "type": "chat_status",
            "conversation_id": conv.id,
            "status": conv.status,
            "updated_at": conv.updated_at.isoformat() if conv.updated_at else None,
        }
        parts = list(service.participants_of(conv))
        if conv.conversation_type != "traveler_partner":
            admin_ids = [a.id for a in db.query(Admin.id).filter(Admin.is_active.is_(True)).all()]
            for aid in admin_ids:
                if ("admin", aid) not in parts:
                    parts.append(("admin", aid))
            if (identity.role, identity.id) not in parts:
                parts.append((identity.role, identity.id))
        await chat_manager.notify_inboxes(parts, status_payload)
        await chat_manager.broadcast(conv.id, {
            "type": "status",
            "conversation_id": conv.id,
            "status": conv.status,
            "updated_at": status_payload["updated_at"],
        })

    if service.resolution_message:
        res_out = service.message_out(service.resolution_message)
        await _announce_message(service, conversation, res_out)

    return service.conversation_out(conversation, identity)


@router.post("/conversations/{conversation_id}/accept-resolution", response_model=ConversationOut)
async def accept_resolution(
    conversation_id: int,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.accept_resolution(conversation_id, identity)

    convs_to_notify = [conversation]
    if conversation.source_conversation_id:
        src = service.repo.get_conversation(conversation.source_conversation_id)
        if src:
            convs_to_notify.append(src)
    children = service.db.query(ChatConversation).filter(ChatConversation.source_conversation_id == conversation.id).all()
    convs_to_notify.extend(children)

    seen_ids = set()
    for conv in convs_to_notify:
        if conv.id in seen_ids:
            continue
        seen_ids.add(conv.id)
        status_payload = {
            "type": "chat_status",
            "conversation_id": conv.id,
            "status": conv.status,
            "updated_at": conv.updated_at.isoformat() if conv.updated_at else None,
        }
        parts = list(service.participants_of(conv))
        if conv.conversation_type != "traveler_partner":
            admin_ids = [a.id for a in db.query(Admin.id).filter(Admin.is_active.is_(True)).all()]
            for aid in admin_ids:
                if ("admin", aid) not in parts:
                    parts.append(("admin", aid))
            if (identity.role, identity.id) not in parts:
                parts.append((identity.role, identity.id))
        await chat_manager.notify_inboxes(parts, status_payload)
        await chat_manager.broadcast(conv.id, {
            "type": "status",
            "conversation_id": conv.id,
            "status": conv.status,
            "updated_at": status_payload["updated_at"],
        })

    if service.review_message:
        rev_out = service.message_out(service.review_message)
        await _announce_message(service, conversation, rev_out)

    return service.conversation_out(conversation, identity)


@router.post("/conversations/{conversation_id}/request-further-action", response_model=ConversationOut)
async def request_further_action(
    conversation_id: int,
    payload: FurtherActionRequest,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.request_further_action(conversation_id, identity, payload.reason)

    convs_to_notify = [conversation]
    if conversation.source_conversation_id:
        src = service.repo.get_conversation(conversation.source_conversation_id)
        if src:
            convs_to_notify.append(src)
    children = service.db.query(ChatConversation).filter(ChatConversation.source_conversation_id == conversation.id).all()
    convs_to_notify.extend(children)

    seen_ids = set()
    for conv in convs_to_notify:
        if conv.id in seen_ids:
            continue
        seen_ids.add(conv.id)
        status_payload = {
            "type": "chat_status",
            "conversation_id": conv.id,
            "status": conv.status,
            "updated_at": conv.updated_at.isoformat() if conv.updated_at else None,
        }
        parts = list(service.participants_of(conv))
        if conv.conversation_type != "traveler_partner":
            admin_ids = [a.id for a in db.query(Admin.id).filter(Admin.is_active.is_(True)).all()]
            for aid in admin_ids:
                if ("admin", aid) not in parts:
                    parts.append(("admin", aid))
            if (identity.role, identity.id) not in parts:
                parts.append((identity.role, identity.id))
        await chat_manager.notify_inboxes(parts, status_payload)
        await chat_manager.broadcast(conv.id, {
            "type": "status",
            "conversation_id": conv.id,
            "status": conv.status,
            "updated_at": status_payload["updated_at"],
        })

    if service.review_message:
        rev_out = service.message_out(service.review_message)
        await _announce_message(service, conversation, rev_out)

    return service.conversation_out(conversation, identity)


@router.websocket("/inbox/ws")
async def chat_inbox_websocket(websocket: WebSocket):
    """Per-user live channel: fires on any new message/read/status change in
    the signed-in user's conversations. Drives the chat-icon unread badge."""
    token = websocket.cookies.get("access_token") or websocket.query_params.get("token")
    if not token:
        await websocket.close(code=4401)
        return
    db = SessionLocal()
    try:
        identity = identity_from_token(db, token)
    except HTTPException:
        await websocket.close(code=4401)
        return
    finally:
        db.close()

    key = (identity.role, identity.id)
    await chat_manager.connect_inbox(key, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        chat_manager.disconnect_inbox(key, websocket)


@router.websocket("/ws/{conversation_id}")
async def chat_websocket(websocket: WebSocket, conversation_id: int):
    token = websocket.cookies.get("access_token") or websocket.query_params.get("token")
    if not token:
        await websocket.close(code=4401)
        return

    db = SessionLocal()
    try:
        try:
            identity = identity_from_token(db, token)
            service = ChatService(db)
            service.get_authorized(conversation_id, identity)
        except HTTPException as exc:
            code = 4401 if exc.status_code == 401 else 4404 if exc.status_code == 404 else 4403
            await websocket.close(code=code)
            return

        await chat_manager.connect(conversation_id, websocket)
        while True:
            try:
                payload = await websocket.receive_json()
                event_type = str(payload.get("type") or "").lower()
                if event_type == "message":
                    body = MessageCreate(message=payload.get("message", ""))
                    conversation = service.get_authorized(conversation_id, identity)
                    message = service.send_message(conversation, identity, body.message)
                    await _announce_message(service, conversation, service.message_out(message))
                    if service.status_changed:
                        participants = list(service.participants_of(conversation))
                        if (identity.role, identity.id) not in participants:
                            participants.append((identity.role, identity.id))
                        status_payload = {
                            "type": "chat_status",
                            "conversation_id": conversation.id,
                            "status": conversation.status,
                            "updated_at": conversation.updated_at.isoformat() if conversation.updated_at else None,
                        }
                        await chat_manager.notify_inboxes(participants, status_payload)
                        await chat_manager.broadcast(conversation.id, {
                            "type": "status",
                            "conversation_id": conversation.id,
                            "status": conversation.status,
                            "updated_at": status_payload["updated_at"],
                        })
                    if message.translation_status == chat_translation.PENDING:
                        chat_translation.spawn(db.get_bind(), [message.id])
                elif event_type == "typing":
                    await chat_manager.broadcast(
                        conversation_id,
                        {
                            "type": "typing",
                            "is_typing": bool(payload.get("is_typing")),
                            "sender_id": identity.id,
                            "sender_role": identity.role,
                        },
                        exclude=websocket,
                    )
                elif event_type == "read":
                    message_id = payload.get("message_id")
                    if not isinstance(message_id, int):
                        raise ValueError("message_id must be an integer")
                    candidate = service.repo.get_message(message_id)
                    if not candidate:
                        raise HTTPException(status_code=404, detail="Message not found")
                    if candidate.conversation_id != conversation_id:
                        raise HTTPException(
                            status_code=403,
                            detail="Message does not belong to this WebSocket conversation",
                        )
                    message = service.mark_message_read(message_id, identity)
                    await chat_manager.broadcast(
                        conversation_id,
                        {
                            "type": "read",
                            "message_id": message.id,
                            "read_at": message.read_at.isoformat(),
                            "reader_id": identity.id,
                            "reader_role": identity.role,
                        },
                    )
                    await chat_manager.notify_inboxes(
                        [(identity.role, identity.id)],
                        {"type": "chat_read", "conversation_id": conversation_id},
                    )
                else:
                    await websocket.send_json({"type": "error", "detail": "Unsupported event type"})
            except (ValidationError, ValueError) as exc:
                await websocket.send_json({"type": "error", "detail": str(exc)})
            except HTTPException as exc:
                await websocket.send_json({"type": "error", "status": exc.status_code, "detail": exc.detail})
    except WebSocketDisconnect:
        pass
    finally:
        chat_manager.disconnect(conversation_id, websocket)
        db.close()
