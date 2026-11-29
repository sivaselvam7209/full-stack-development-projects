"""Live translation for the support chat.

Travelers may write in Arabic while admins and partners read English. What's
stored is English: ``content`` holds the message in English and ``translation``
its Arabic — for a message written in Arabic, the Arabic as typed; for one
written in English to a traveler, an Arabic copy. The translation is made in
the background right after the message is sent — sending never waits on the
translation service, so until it lands (or if the service is down, until a
retry succeeds) an Arabic message's ``content`` is still the Arabic as typed:

- Arabic → English, always (admins and partners read English);
- English → Arabic when it goes to a traveler (from support or a partner), for
  travelers using the app in Arabic.

The translation reaches everyone in the conversation over the chat socket
(``{"type": "translation"}``). Clients show each reader's language and can
reveal the original. Messages sent before this existed are translated the
first time someone opens the conversation.
"""
import asyncio
import logging
import re
import threading
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

from fastapi.concurrency import run_in_threadpool
from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session

from app.models.chat import ChatMessage

logger = logging.getLogger(__name__)

PENDING, DONE, FAILED, NONE = "pending", "done", "failed", "none"
STALE_PENDING = timedelta(minutes=2)   # a translation job that never reported back
RETRY_FAILED = timedelta(minutes=10)   # the service was down — try again when the chat is opened
MAX_PER_VIEW = 50                      # older messages translated per conversation open

_ARABIC = re.compile(r"[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]")
_LATIN = re.compile(r"[A-Za-z]")
# Links, e-mail addresses and anything with a digit in it (booking references,
# phone numbers, dates) aren't words to translate
_NOT_WORDS = re.compile(r"https?://\S+|www\.\S+|\S+@\S+|\S*\d\S*")

_in_flight: set = set()
_in_flight_lock = threading.Lock()
_tasks: set = set()


def detect_language(text: str) -> Optional[str]:
    """"ar" or "en", by the script most of the words are in; None when there
    are no words (an emoji, a booking reference, a link…)."""
    words = _NOT_WORDS.sub(" ", text or "")
    arabic = len(_ARABIC.findall(words))
    latin = len(_LATIN.findall(words))
    if not arabic and not latin:
        return None
    return "ar" if arabic >= latin else "en"


def translation_target(conversation_type: str, sender_role: str, language: Optional[str]) -> Optional[str]:
    """The language a message needs a copy in, if any."""
    if language == "ar":
        return "en"
    if language == "en" and sender_role != "traveler" and "traveler" in (conversation_type or ""):
        return "ar"
    return None


def start(message: ChatMessage, conversation_type: str) -> None:
    """Fill in a new message's language; a translation is pending if one is needed."""
    message.language = detect_language(message.content)
    needed = translation_target(conversation_type, message.sender_role, message.language)
    message.translation_status = PENDING if needed else NONE


def _english_stored(message: ChatMessage) -> bool:
    """An Arabic message whose English is now its content (the Arabic beside it)."""
    return message.language == "ar" and message.translation_status == DONE and bool(message.translation)


def original_text(message: ChatMessage) -> str:
    """The message as its sender typed it."""
    return message.translation if _english_stored(message) else message.content


def fields(message: ChatMessage, conversation_type: str) -> dict:
    """What a client needs to show a message in its reader's language:
    original_language, translations ({language: text}, the original included)
    and translation_status."""
    language, status = message.language, message.translation_status
    if status is None:   # sent before live translation
        language = detect_language(message.content)
        status = PENDING if translation_target(conversation_type, message.sender_role, language) else NONE
    if _english_stored(message):
        translations = {"ar": message.translation, "en": message.content}
    else:
        translations = {language: message.content} if language else {}
        if language == "en" and status == DONE and message.translation:
            translations["ar"] = message.translation
    return {"original_language": language, "translations": translations, "translation_status": status}


def _as_utc(value: Optional[datetime]) -> Optional[datetime]:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def due(db: Session, messages: Iterable[ChatMessage], conversation_type: str) -> list:
    """Ids of messages that still need translating when a conversation is
    opened: sent before live translation, a job that never reported back, or a
    failed one worth retrying. Older messages get their language saved."""
    now = datetime.now(timezone.utc)
    ids, changed = [], False
    for message in messages:
        status = message.translation_status
        if status is None:
            start(message, conversation_type)
            changed = True
            if message.translation_status == PENDING:
                ids.append(message.id)
            continue
        touched = _as_utc(message.updated_at or message.created_at)
        age = now - touched if touched else timedelta.max
        if status == PENDING and message.id not in _in_flight and age > STALE_PENDING:
            ids.append(message.id)
        elif status == FAILED and age > RETRY_FAILED:
            ids.append(message.id)
    if changed:
        db.commit()
    return ids[-MAX_PER_VIEW:]


def translate_text(text: str, target: str) -> Optional[str]:
    """The text in the target language ("en" / "ar"), or None when the
    translation services couldn't translate it."""
    from app.utils.arabic_translator import _translate

    try:
        result = _translate(text, target=target, transliterate_on_failure=False, use_term_fallback=False)
    except Exception:
        logger.exception("Chat translation to %s failed", target)
        return None
    result = (result or "").strip()
    # The translator hands the text back unchanged when every service failed
    if not result or result.casefold() == text.strip().casefold():
        return None
    if target == "ar" and not _ARABIC.search(result):
        return None
    if target == "en" and not _LATIN.search(result):
        return None
    return result


def translate_message(bind, message_id: int) -> Optional[dict]:
    """Translate one message and save it (runs in a worker thread with its own
    session). Returns the update for the conversation, or None."""
    db = Session(bind=bind)
    try:
        message = db.get(ChatMessage, message_id)
        if message is None:
            return None
        conversation = message.conversation
        if message.translation_status == DONE:   # already translated (and stored in English)
            return None
        language = message.language or detect_language(message.content)
        target = translation_target(conversation.conversation_type, message.sender_role, language)
        message.language = language
        if target == "en":
            # Written in Arabic: the English becomes what's stored, the Arabic
            # (as typed) is kept beside it
            english = translate_text(message.content, "en")
            if english:
                message.translation, message.content = message.content, english
            message.translation_status = DONE if english else FAILED
        elif target == "ar":
            arabic = translate_text(message.content, "ar")
            message.translation = arabic
            message.translation_status = DONE if arabic else FAILED
        else:
            message.translation_status = NONE
        db.commit()
        members = [("traveler", conversation.traveler_id), ("partner", conversation.partner_id), ("admin", conversation.admin_id)]
        return {
            "message_id": message.id,
            "conversation_id": message.conversation_id,
            **fields(message, conversation.conversation_type),
            "_participants": [(role, member) for role, member in members if member],
        }
    except Exception:
        db.rollback()
        logger.exception("Couldn't translate chat message %s", message_id)
        return None
    finally:
        db.close()


async def translate_and_announce(bind, message_ids: Iterable[int]) -> None:
    """Translate messages one after another, pushing each translation to the
    open conversation and the participants' inboxes as it lands."""
    from app.core.chat_ws import chat_manager

    for message_id in message_ids:
        with _in_flight_lock:
            if message_id in _in_flight:
                continue
            _in_flight.add(message_id)
        try:
            update = await run_in_threadpool(translate_message, bind, message_id)
        finally:
            with _in_flight_lock:
                _in_flight.discard(message_id)
        if not update:
            continue
        participants = update.pop("_participants")
        await chat_manager.broadcast(update["conversation_id"], {"type": "translation", "message": jsonable_encoder(update)})
        await chat_manager.notify_inboxes(participants, {"type": "chat_translation", "conversation_id": update["conversation_id"]})


def move_english_into_content(db: Session) -> int:
    """Arabic messages translated before English became the stored text have
    the Arabic in content and the English in translation: swap them (once —
    after the swap their content is English). Returns how many moved."""
    query = db.query(ChatMessage).filter(ChatMessage.language == "ar", ChatMessage.translation_status == DONE)
    if db.get_bind().dialect.name == "postgresql":
        query = query.filter(ChatMessage.content.op("~")("[\u0600-\u06FF]"))
    moved = 0
    for message in query.all():
        if message.translation and detect_language(message.content) == "ar" and detect_language(message.translation) == "en":
            message.content, message.translation = message.translation, message.content
            moved += 1
    if moved:
        db.commit()
    return moved


def spawn(bind, message_ids: list) -> None:
    """Start translating in the background from async code that has no
    BackgroundTasks (the chat socket)."""
    if not message_ids:
        return
    task = asyncio.get_running_loop().create_task(translate_and_announce(bind, message_ids))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
