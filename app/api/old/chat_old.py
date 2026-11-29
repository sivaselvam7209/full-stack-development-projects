from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.chat_ws import chat_manager
from app.core.dependencies import get_current_user
from app.db.session import SessionLocal, get_db
from app.schemas.chat import (
    ConversationCreate,
    ConversationOut,
    EscalateRequest,
    EscalationOut,
    MessageCreate,
    MessageOut,
    MessagePage,
    ParticipantRole,
    PriorityUpdate,
    ReadResult,
    StatusUpdate,
    UnreadCountOut,
)
from app.services import chat_translation
from app.services.chat_service import ChatIdentity, ChatService, identity_from_entity, identity_from_token


router = APIRouter()


async def _announce_message(service: ChatService, conversation, message_out: dict) -> None:
    """Push a new message to the open thread AND every participant's inbox,
    so badges/lists update even for users who don't have that chat open."""
    encoded = jsonable_encoder(message_out)
    await chat_manager.broadcast(conversation.id, {"type": "message", "message": encoded})
    await chat_manager.notify_inboxes(
        service.participants_of(conversation),
        {"type": "chat_message", "conversation_id": conversation.id, "message": encoded},
    )


def get_chat_identity(current_user=Depends(get_current_user)) -> ChatIdentity:
    return identity_from_entity(current_user)


@router.post("/conversations", response_model=ConversationOut)
def create_or_get_conversation(
    payload: ConversationCreate,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.get_or_create(payload, identity)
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
    # Messages from before live translation (or whose translation failed) are
    # translated now; each arrives over the chat socket
    pending = chat_translation.due(db, messages, conversation.conversation_type)
    if pending:
        background.add_task(chat_translation.translate_and_announce, db.get_bind(), pending)
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "messages": [service.message_out(message) for message in messages],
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
    result = service.message_out(message)
    await chat_manager.broadcast(
        message.conversation_id,
        {"type": "read", "message_id": message.id, "read_at": result["read_at"].isoformat()},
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
    await chat_manager.notify_inboxes(
        service.participants_of(conversation),
        {"type": "chat_status", "conversation_id": conversation.id, "status": conversation.status},
    )
    return service.conversation_out(conversation, identity)


@router.patch("/conversations/{conversation_id}/priority", response_model=ConversationOut)
def update_priority(
    conversation_id: int,
    payload: PriorityUpdate,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    conversation = service.update_priority(conversation_id, identity, payload.priority)
    return service.conversation_out(conversation, identity)


@router.post("/conversations/{conversation_id}/escalate-to-partner", response_model=EscalationOut)
def escalate_to_partner(
    conversation_id: int,
    payload: EscalateRequest,
    db: Session = Depends(get_db),
    identity: ChatIdentity = Depends(get_chat_identity),
):
    service = ChatService(db)
    partner_conv = service.escalate_to_partner(conversation_id, identity, payload.booking_id)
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


@router.websocket("/inbox/ws")
async def chat_inbox_websocket(websocket: WebSocket):
    """Per-user live channel: fires on any new message/read/status change in
    the signed-in user's conversations. Drives the chat-icon unread badge."""
    token = websocket.cookies.get("access_token")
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
    token = websocket.cookies.get("access_token")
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
