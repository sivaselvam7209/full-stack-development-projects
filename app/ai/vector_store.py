"""Embedded FAISS exact search with atomic, versioned file snapshots."""
import hashlib
import json
import os
import threading
import uuid
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from app.ai.knowledge import chunks

_FORMAT_VERSION = 1
_cache_lock = threading.RLock()
_cache = {}


@dataclass(frozen=True)
class Snapshot:
    name: str
    fingerprint: str
    index: object
    payloads: list


def _paths(settings):
    root = Path(settings.index_dir).resolve()
    return root, root / "snapshots", root / "active.json"


def _read_json(path):
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def _active_name(settings):
    _, _, pointer = _paths(settings)
    if not pointer.is_file():
        return None
    data = _read_json(pointer)
    if not isinstance(data, dict) or not isinstance(data.get("snapshot"), str):
        raise ValueError("Invalid FAISS active-index pointer")
    return data["snapshot"]


def _load(settings):
    """Load once per snapshot; reading the tiny pointer enables automatic reload."""
    import faiss

    root, snapshots, _ = _paths(settings)
    name = _active_name(settings)
    if name is None:
        raise FileNotFoundError(f"No active RAG index in {root}")
    cache_key = str(root)
    with _cache_lock:
        cached = _cache.get(cache_key)
        if cached and cached.name == name and cached.fingerprint == settings.fingerprint:
            return cached
        metadata = _read_json(snapshots / f"{name}.json")
        if metadata.get("format") != _FORMAT_VERSION:
            raise ValueError("Unsupported FAISS metadata format")
        if metadata.get("fingerprint") != settings.fingerprint:
            return None
        if metadata.get("dimension") != settings.dimension:
            raise ValueError("FAISS metadata dimension mismatch")
        payloads = metadata.get("chunks")
        if not isinstance(payloads, list):
            raise ValueError("Invalid FAISS chunk metadata")
        index = faiss.read_index(str(snapshots / f"{name}.faiss"))
        if index.d != settings.dimension or index.ntotal != len(payloads):
            raise ValueError("FAISS index and metadata do not match")
        loaded = Snapshot(name, settings.fingerprint, index, payloads)
        _cache[cache_key] = loaded
        return loaded


def search(settings, vector):
    """Return hit objects compatible with the independent evidence validator."""
    snapshot = _load(settings)
    if snapshot is None or snapshot.index.ntotal == 0:
        return []
    query = np.asarray(vector, dtype="float32").reshape(1, -1)
    if query.shape[1] != settings.dimension or not np.isfinite(query).all():
        raise ValueError("Invalid query embedding")
    norm = np.linalg.norm(query)
    if norm == 0:
        return []
    query /= norm
    count = min(40, snapshot.index.ntotal)
    scores, ids = snapshot.index.search(query, count)
    hits = []
    for score, item_id in zip(scores[0], ids[0]):
        if item_id < 0 or float(score) < settings.min_score:
            continue
        hits.append(SimpleNamespace(score=float(score), payload=snapshot.payloads[int(item_id)]))
    return hits


def publish(settings, documents, embedder):
    """Build a complete immutable snapshot and atomically activate it.

    A failed build cannot replace the active index. Old snapshots are retained
    for explicit rollback and occasional operator cleanup.
    """
    import faiss

    manifest = hashlib.sha256((settings.fingerprint + "|" + "|".join(
        sorted(document.digest for document in documents))).encode()).hexdigest()
    root, snapshots, pointer = _paths(settings)
    snapshots.mkdir(parents=True, exist_ok=True)
    previous = _active_name(settings)
    index_path = snapshots / f"{manifest}.faiss"
    metadata_path = snapshots / f"{manifest}.json"
    if previous == manifest and index_path.is_file() and metadata_path.is_file():
        return {"status": "unchanged", "sources": len(documents), "snapshot": manifest}

    payloads = []
    passages = []
    for document in documents:
        for start, end, passage in chunks(document, embedder.token_count):
            passages.append(passage)
            payloads.append({
                "kind": "passage", "model": settings.fingerprint,
                "source": document.key, "hash": document.digest,
                "start": start, "end": end, "text": passage,
                "language": document.language, "title": document.title,
            })

    index = faiss.IndexFlatIP(settings.dimension)
    for offset in range(0, len(passages), 32):
        vectors = np.asarray(embedder.passages(passages[offset:offset + 32]), dtype="float32")
        expected = (min(32, len(passages) - offset), settings.dimension)
        if vectors.shape != expected:
            raise ValueError("Embedding shape mismatch")
        if not np.isfinite(vectors).all():
            raise ValueError("Embedding contains non-finite values")
        faiss.normalize_L2(vectors)
        index.add(vectors)
    if index.ntotal != len(payloads):
        raise ValueError("FAISS index count verification failed")

    metadata = {
        "format": _FORMAT_VERSION,
        "snapshot": manifest,
        "fingerprint": settings.fingerprint,
        "dimension": settings.dimension,
        "sources": len(documents),
        "chunks": payloads,
    }
    token = uuid.uuid4().hex
    temp_index = snapshots / f".{manifest}.{token}.faiss.tmp"
    temp_metadata = snapshots / f".{manifest}.{token}.json.tmp"
    temp_pointer = root / f".active.{token}.tmp"
    try:
        faiss.write_index(index, str(temp_index))
        with temp_metadata.open("w", encoding="utf-8") as handle:
            json.dump(metadata, handle, ensure_ascii=False, separators=(",", ":"))
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp_index, index_path)
        os.replace(temp_metadata, metadata_path)
        with temp_pointer.open("w", encoding="utf-8") as handle:
            json.dump({"snapshot": manifest}, handle, separators=(",", ":"))
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp_pointer, pointer)
    finally:
        for path in (temp_index, temp_metadata, temp_pointer):
            path.unlink(missing_ok=True)
    with _cache_lock:
        _cache.pop(str(root), None)
    return {"status": "published", "sources": len(documents), "chunks": len(payloads),
            "snapshot": manifest, "previous": previous}
