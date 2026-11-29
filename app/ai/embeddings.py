"""CPU embeddings, loaded lazily only when RAG/indexing/recommendations need them."""
import threading
from functools import lru_cache

_load_lock = threading.Lock()


class Embedder:
    def __init__(self, settings):
        from sentence_transformers import SentenceTransformer
        import torch
        torch.set_num_threads(2)
        self.model = SentenceTransformer(
            settings.model, revision=settings.revision, device="cpu",
            trust_remote_code=False,
        )
        if self.model.get_embedding_dimension() != settings.dimension:
            raise ValueError("Embedding dimension does not match the RAG collection")

    def token_count(self, value):
        return len(self.model.tokenizer.encode(value, add_special_tokens=True))

    def passages(self, values):
        return self.model.encode(
            ["passage: " + value for value in values], batch_size=16,
            normalize_embeddings=True, show_progress_bar=False,
        ).tolist()

    def query(self, value):
        return self.model.encode(
            ["query: " + value], normalize_embeddings=True,
            show_progress_bar=False,
        )[0].tolist()


@lru_cache(maxsize=1)
def _cached_embedder(settings):
    return Embedder(settings)


def get_embedder(settings):
    # One model per process even when RAG and recommendations warm up together
    with _load_lock:
        return _cached_embedder(settings)


def loaded():
    """Whether the model is already in memory (so a request won't wait for it)."""
    return _cached_embedder.cache_info().currsize > 0
