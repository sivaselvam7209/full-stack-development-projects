"""Independent, opt-in settings; no secrets or connections at import time."""
import os
from dataclasses import dataclass


def rag_enabled() -> bool:
    return os.getenv("AI_RAG_ENABLED", "false").lower() in {"true", "1", "yes"}


@dataclass(frozen=True)
class RagSettings:
    index_dir: str = "rag_data"
    # Direct local runs read administrator files from the repository-level
    # folder. Docker Compose overrides this with the container mount path.
    document_dir: str = "rag_documents"
    model: str = "intfloat/multilingual-e5-small"
    revision: str = "614241f622f53c4eeff9890bdc4f31cfecc418b3"
    dimension: int = 384
    top_k: int = 5
    min_score: float = 0.82
    retrieval_timeout: float = 12.0
    generation_timeout: float = 15.0
    auto_refresh_seconds: int = 300

    @property
    def fingerprint(self) -> str:
        return f"{self.model}@{self.revision}:e5-normalized-v1:{self.dimension}"

    @classmethod
    def from_env(cls):
        score = float(os.getenv("AI_RAG_MIN_SCORE", "0.82"))
        if not 0 <= score <= 1:
            raise ValueError("AI_RAG_MIN_SCORE must be between zero and one")
        refresh = int(os.getenv("AI_RAG_REFRESH_SECONDS", "300"))
        if refresh != 0 and refresh < 60:
            raise ValueError("AI_RAG_REFRESH_SECONDS must be zero or at least 60")
        return cls(
            index_dir=os.getenv("AI_RAG_INDEX_DIR", cls.index_dir),
            document_dir=os.getenv("AI_RAG_DOCUMENT_DIR", cls.document_dir),
            model=os.getenv("AI_EMBEDDING_MODEL", cls.model),
            revision=os.getenv("AI_EMBEDDING_REVISION", cls.revision),
            min_score=score,
            auto_refresh_seconds=refresh,
        )
