"""Load the administrator-editable RAG system prompt."""
import os
from functools import lru_cache
from pathlib import Path


_BUNDLED_PROMPT = Path(__file__).with_name("prompts") / "system_prompt.txt"
_LANGUAGE_PLACEHOLDER = "{response_language}"
_MAX_PROMPT_CHARACTERS = 20_000


@lru_cache(maxsize=8)
def _read_template(path_string: str) -> str:
    path = Path(path_string)
    template = path.read_text(encoding="utf-8").strip()
    if not template:
        raise ValueError("RAG system prompt is empty")
    if len(template) > _MAX_PROMPT_CHARACTERS:
        raise ValueError("RAG system prompt is too large")
    if _LANGUAGE_PLACEHOLDER not in template:
        raise ValueError("RAG system prompt must contain {response_language}")
    return template


def system_prompt(language: str) -> str:
    """Return the configured template with the response language inserted."""
    configured = os.getenv("AI_RAG_SYSTEM_PROMPT_FILE", "").strip()
    path = Path(configured).expanduser() if configured else _BUNDLED_PROMPT
    template = _read_template(str(path.resolve()))
    instruction = (
        "Write the answer in Arabic."
        if language.startswith("ar")
        else "Write the answer in English."
    )
    return template.replace(_LANGUAGE_PLACEHOLDER, instruction)
