# app/services/faq_service.py
import re
from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.repositories import faq_repository as repo
from app.schemas.Faq_schema import (
    CreateFAQRequest,
    UpdateFAQRequest,
    FAQSummaryResponse,
    FAQDetailResponse,
    FAQListResponse,
)


def _to_summary(faq) -> FAQSummaryResponse:
    return FAQSummaryResponse(
        faq_id      = faq.faq_id,
        category    = faq.category,
        question    = faq.question,
        status      = faq.status,
        category_ar = faq.category_ar,
        question_ar = faq.question_ar,
    )


def _to_detail(faq) -> FAQDetailResponse:
    return FAQDetailResponse(
        faq_id      = faq.faq_id,
        category    = faq.category,
        question    = faq.question,
        answer      = faq.answer,
        status      = faq.status,
        created_at  = faq.created_at,
        updated_at  = faq.updated_at,
        category_ar = faq.category_ar,
        question_ar = faq.question_ar,
        answer_ar   = faq.answer_ar,
    )


def list_faqs(db: Session) -> FAQListResponse:
    """FAQ Management list view: FAQ ID / Category / Question / Status."""
    faqs = repo.get_all_faqs(db)
    return FAQListResponse(total=len(faqs), faqs=[_to_summary(f) for f in faqs])


def list_active_faqs(db: Session) -> FAQListResponse:
    """Published FAQs only -- used by the traveler-facing AI Help & Support
    widget's 'FAQ Issues' quick-tap list. Drafts/Inactive FAQs are hidden."""
    faqs = [f for f in repo.get_all_faqs(db) if f.status == "Active"]
    return FAQListResponse(total=len(faqs), faqs=[_to_summary(f) for f in faqs])


def search_faqs(db: Session, keyword: str) -> FAQListResponse:
    """'Search By Question' box on the FAQ Management page."""
    faqs = repo.search_faqs(db, keyword)
    return FAQListResponse(total=len(faqs), faqs=[_to_summary(f) for f in faqs])


# Common filler words ignored when matching a typed question to an FAQ.
_STOPWORDS = {
    "the", "a", "an", "is", "are", "am", "do", "does", "did", "i", "my", "me", "we",
    "how", "what", "when", "where", "why", "which", "who", "can", "could", "should",
    "would", "to", "for", "of", "on", "in", "and", "or", "it", "its", "you", "your",
    "with", "this", "that", "get", "have", "has", "from", "at", "be", "will", "if",
    "about", "there", "here", "so", "as", "any", "some", "please",
}


def _keywords(text: str) -> set:
    return set(re.findall(r"[a-z]+", (text or "").lower())) - _STOPWORDS


def match_faq(db: Session, query: str):
    """Return the best-matching Active FAQ for a free-typed question, or None.
    Uses keyword overlap: the FAQ must cover at least half of the query's
    meaningful words."""
    q_words = _keywords(query)
    if not q_words:
        return None
    best, best_score = None, 0.0
    for f in repo.get_all_faqs(db):
        if f.status != "Active":
            continue
        f_words = _keywords(f.question)
        if not f_words:
            continue
        overlap = len(q_words & f_words)
        if overlap == 0:
            continue
        score = overlap / len(q_words)   # how much of the query the FAQ covers
        if score > best_score:
            best_score, best = score, f
    return best if best_score >= 0.5 else None


def ask_faq(db: Session, question: str) -> dict:
    """Try to answer a typed question from the FAQs. Returns matched=True with the
    answer, or matched=False (the caller then raises an admin alert)."""
    match = match_faq(db, question)
    if match:
        return {
            "matched": True,
            "faq_id": match.faq_id,
            "question": match.question,
            "answer": match.answer,
            "question_ar": match.question_ar,
            "answer_ar": match.answer_ar,
        }
    return {"matched": False}


def get_active_faq(db: Session, faq_id: str) -> FAQDetailResponse:
    """Get a single published FAQ's answer when the traveler taps a question.
    404s (rather than leaking status) if the FAQ doesn't exist or isn't Active."""
    faq = repo.get_faq_by_id(db, faq_id)
    if not faq or faq.status != "Active":
        raise HTTPException(status_code=404, detail=f"FAQ {faq_id} not found")
    return _to_detail(faq)


def get_faq(db: Session, faq_id: str) -> FAQDetailResponse:
    faq = repo.get_faq_by_id(db, faq_id)
    if not faq:
        raise HTTPException(status_code=404, detail=f"FAQ {faq_id} not found")
    return _to_detail(faq)


def create_faq(db: Session, request: CreateFAQRequest, created_by: int | None) -> FAQDetailResponse:
    """'Add New FAQ' -> Question / Answer / Publish."""
    existing = repo.get_faq_by_question(db, request.question)
    if existing:
        raise HTTPException(status_code=400, detail="Duplicate FAQ not allowed")

    from app.utils.arabic_translator import translate_to_arabic
    faq = repo.create_faq(
        db          = db,
        category    = request.category,
        question    = request.question,
        answer      = request.answer,
        status      = request.status,
        created_by  = created_by,
        category_ar = translate_to_arabic(request.category),
        question_ar = translate_to_arabic(request.question),
        answer_ar   = translate_to_arabic(request.answer),
    )
    return _to_detail(faq)


def update_faq(db: Session, faq_id: str, request: UpdateFAQRequest) -> FAQDetailResponse:
    """Edit an existing FAQ (question/answer/category/status)."""
    if request.question is not None:
        existing = repo.get_faq_by_question(db, request.question)
        if existing and existing.faq_id != faq_id:
            raise HTTPException(status_code=400, detail="Duplicate FAQ not allowed")

    from app.utils.arabic_translator import translate_to_arabic
    faq = repo.update_faq(
        db,
        faq_id,
        category    = request.category,
        question    = request.question,
        answer      = request.answer,
        status      = request.status,
        category_ar = translate_to_arabic(request.category) if request.category is not None else None,
        question_ar = translate_to_arabic(request.question) if request.question is not None else None,
        answer_ar   = translate_to_arabic(request.answer) if request.answer is not None else None,
    )
    if not faq:
        raise HTTPException(status_code=404, detail=f"FAQ {faq_id} not found")
    return _to_detail(faq)


def delete_faq(db: Session, faq_id: str) -> dict:
    deleted = repo.delete_faq(db, faq_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"FAQ {faq_id} not found")
    return {"message": f"FAQ {faq_id} deleted successfully"}
