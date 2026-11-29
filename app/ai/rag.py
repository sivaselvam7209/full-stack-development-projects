"""Grounded SeShat answers from iCruise's own knowledge (RAG), hybrid with the
existing chat.

answer_question() returns a reply built only from retrieved, re-validated
evidence — or None when there is no verified evidence, or retrieval /
generation isn't available (busy, timed out, libraries or index missing,
provider error). On None, /api/seshat/chat answers exactly the way it always
has, so RAG can only add grounded answers, never take the chat away.
"""
import asyncio
import json
import logging
import os
import re
import threading
import time
from datetime import date
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Optional

import httpx
from app.ai.config import RagSettings
from app.ai.knowledge import load_documents, load_file_documents
from app.ai.prompt import system_prompt

logger = logging.getLogger(__name__)
_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="seshat-rag")
_retrieval_gate = threading.BoundedSemaphore(1)
_generation_gate = threading.BoundedSemaphore(4)
_refresh_lock = threading.Lock()
_next_refresh = {}


@dataclass(frozen=True)
class Evidence:
    source: str
    title: str
    text: str


def validated_evidence(hits, documents, limit=5):
    """Reject deleted/changed sources and tampered spans; use current DB text."""
    current = {document.key: document for document in documents}
    result = []
    seen = set()
    for hit in hits:
        payload = hit.payload or {}
        source = payload.get("source")
        document = current.get(source)
        if not document or payload.get("hash") != document.digest:
            continue
        start, end = payload.get("start"), payload.get("end")
        if type(start) is not int or type(end) is not int or not 0 <= start < end <= len(document.text):
            continue
        passage = document.text[start:end]
        if passage != payload.get("text") or end - start > 1400:
            continue
        identity = (source, start, end)
        if identity in seen:
            continue
        # Limit each source to two passages so one long FAQ cannot fill the prompt.
        if sum(item.source == source for item in result) >= 2:
            continue
        seen.add(identity)
        result.append(Evidence(source, document.title[:200], passage))
        if len(result) == limit:
            break
    return result


def _source_url():
    from app.core.config import settings as application_settings
    return os.getenv("RAG_DATABASE_URL") or application_settings.DATABASE_URL


def _current_documents(settings, keys=None):
    from sqlalchemy.orm import Session
    from app.ai.knowledge import source_engine

    # A fresh session belongs exclusively to this worker; never share a request
    # SQLAlchemy session across threads. No commits or startup imports.
    with Session(source_engine(_source_url())) as db:
        documents = load_documents(db, keys)
    return documents + load_file_documents(settings.document_dir, keys)


def _refresh(settings, embedder, force=False):
    """Republish the index when the approved corpus changed (at most every
    auto_refresh_seconds). Returns the documents it read, or None."""
    from app.ai.vector_store import publish

    index_key = str(Path(settings.index_dir).resolve())
    now = time.monotonic()
    if not force and (not settings.auto_refresh_seconds or now < _next_refresh.get(index_key, 0)):
        return None
    with _refresh_lock:
        now = time.monotonic()
        if not force and now < _next_refresh.get(index_key, 0):
            return None
        documents = _current_documents(settings)
        try:
            result = publish(settings, documents, embedder)
            _next_refresh[index_key] = now + (settings.auto_refresh_seconds or 0)
            logger.info("rag_index status=%s sources=%s", result.get("status"), result.get("sources"))
        except Exception as error:
            # Keep serving the previous valid snapshot; changed sources are
            # still rejected by the hash validation in retrieve().
            _next_refresh[index_key] = now + 60
            logger.warning("rag_refresh_failed error_type=%s", type(error).__name__)
        return documents


def _english_query(query):
    """An Arabic question in English too: most of iCruise's knowledge is written
    in English, and Arabic-to-English similarity alone can't tell a real match
    from small talk. Uses the project's translator; None if it can't help."""
    if not re.search(r"[؀-ۿ]", query):
        return None
    try:
        from app.utils.arabic_translator import translate_to_english
        english = (translate_to_english(query) or "").strip()
    except Exception:
        return None
    if english and english != query.strip() and re.search(r"[A-Za-z]", english):
        return english
    return None


def _merged(hit_lists):
    """Hits of several searches, best score per passage first."""
    best = {}
    for hits in hit_lists:
        for hit in hits:
            payload = hit.payload or {}
            identity = (payload.get("source"), payload.get("start"), payload.get("end"))
            if identity not in best or hit.score > best[identity].score:
                best[identity] = hit
    return sorted(best.values(), key=lambda hit: hit.score, reverse=True)


def retrieve(query, settings):
    # Lazy imports keep normal startup and the disabled feature lightweight.
    from app.ai.embeddings import get_embedder
    from app.ai.vector_store import search

    embedder = get_embedder(settings)
    vectors = [embedder.query(query)]
    english = _english_query(query)
    if english:
        vectors.append(embedder.query(english))
    current_documents = _refresh(settings, embedder)
    hits = _merged(search(settings, vector) for vector in vectors)
    if not hits:
        return []
    keys = {hit.payload.get("source", "") for hit in hits if hit.payload}
    if current_documents is None:
        documents = _current_documents(settings, keys)
    else:
        documents = [document for document in current_documents if document.key in keys]
    return validated_evidence(hits, documents, settings.top_k)


def warm_up():
    """Load the embedding model and publish the index in the background at
    startup, so the first traveler doesn't wait. Until it's ready, SeShat
    answers the usual way."""
    def run():
        if not _retrieval_gate.acquire(blocking=False):
            return
        try:
            from app.ai.embeddings import get_embedder
            settings = RagSettings.from_env()
            _refresh(settings, get_embedder(settings), force=True)
        except Exception as error:
            logger.warning("rag_warm_up_failed error_type=%s", type(error).__name__)
        finally:
            _retrieval_gate.release()

    threading.Thread(target=run, name="seshat-rag-warm-up", daemon=True).start()


def retrieval_query(message, history):
    query = message[:1600]
    # Only short follow-ups use previous user text. Assistant output is never
    # reintroduced as retrieved knowledge, and long unrelated history is omitted.
    followup = re.search(r"\b(it|its|that|those|they|this|them|there|and)\b|ذلك|هذه|هذا|وما", message, re.I)
    if followup and len(message) < 200:
        previous = [h for h in history if h.get("role") == "user" and h.get("text")]
        if previous:
            query += "\nPrevious question: " + previous[-1]["text"][:400]
    return query


async def generate(message, history, language, evidence, settings):
    key = os.getenv("GROQ_API_KEY", "").strip()
    if not key:
        return None
    system = system_prompt(language)
    payload = {
        "model": os.getenv("AI_CHAT_MODEL", "openai/gpt-oss-20b"),
        "temperature": 0,
        "max_completion_tokens": 1000,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps({
                "question": message,
                "today": date.today().isoformat(),
                "recent_user_questions": [h["text"][:400] for h in history[-4:]
                                          if h.get("role") == "user" and h.get("text")],
                "evidence": [{"id": f"S{i + 1}", "title": item.title, "text": item.text}
                             for i, item in enumerate(evidence)],
            }, ensure_ascii=False)},
        ],
    }
    async with httpx.AsyncClient(timeout=settings.generation_timeout) as client:
        response = await client.post("https://api.groq.com/openai/v1/chat/completions",
                                     headers={"Authorization": f"Bearer {key}"}, json=payload)
        response.raise_for_status()
        return response.json()["choices"][0]["message"]["content"]


def render_answer(raw, evidence, language) -> Optional[str]:
    """The answer with server-verified source labels; None when the model found
    no answer in the evidence. Malformed output or unknown citations raise."""
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("Generation must be a JSON object")
    answer, citations = data.get("answer"), data.get("source_ids")
    if not isinstance(answer, str) or not isinstance(citations, list):
        raise ValueError("Invalid generation schema")
    if not answer.strip() or not citations:
        return None
    if len(answer) > 5000 or not all(isinstance(c, str) for c in citations):
        raise ValueError("Invalid generation size or citations")
    allowed = {f"S{i + 1}": item for i, item in enumerate(evidence)}
    if any(c not in allowed for c in citations):
        raise ValueError("Generation cited a source not retrieved")
    labels = list(dict.fromkeys(allowed[c].title.replace("\n", " ") for c in citations))
    heading = "المصادر" if language.startswith("ar") else "Sources"
    return answer.strip() + f"\n\n{heading}:\n" + "\n".join(f"- {label}" for label in labels)


async def answer_question(message, history, language, retriever=retrieve, generator=generate) -> Optional[str]:
    """A grounded reply, or None (see the module docstring). Bounded worker
    use; timed-out inference retains its slot until it finishes."""
    if not message.strip() or len(message) > 4000:
        return None
    try:
        settings = RagSettings.from_env()
        if not _retrieval_gate.acquire(blocking=False):
            logger.info("rag_skip reason=busy")
            return None
        try:
            future = _pool.submit(retriever, retrieval_query(message, history), settings)
        except BaseException:
            _retrieval_gate.release()
            raise
        future.add_done_callback(lambda _: _retrieval_gate.release())
        wrapped = asyncio.wrap_future(future)
        # If the request times out, a later worker exception still needs to be
        # observed; otherwise asyncio emits an unhandled-future warning.
        wrapped.add_done_callback(lambda task: task.exception() if not task.cancelled() else None)
        evidence = await asyncio.wait_for(
            asyncio.shield(wrapped), timeout=settings.retrieval_timeout)
        if not evidence:
            logger.info("rag_skip reason=no_current_evidence")
            return None
        if not _generation_gate.acquire(blocking=False):
            logger.info("rag_skip reason=generation_busy")
            return None
        try:
            raw = await asyncio.wait_for(
                generator(message, history, language, evidence, settings),
                timeout=settings.generation_timeout,
            )
            if not raw:
                return None
            reply = render_answer(raw, evidence, language)
            if reply is None:
                logger.info("rag_skip reason=not_in_evidence")
                return None
            logger.info("rag_answer sources=%s", ",".join(item.source for item in evidence))
            return reply
        finally:
            _generation_gate.release()
    except Exception as error:
        # Never log question text, model payloads, credentials, or personal data.
        logger.warning("rag_skip error_type=%s", type(error).__name__)
        return None
