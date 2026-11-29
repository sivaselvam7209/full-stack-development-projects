# app/repositories/faq_repository.py
import re
from sqlalchemy.orm import Session
from sqlalchemy import or_
from datetime import datetime
from app.models.Faq import FAQ


def generate_faq_id(db: Session) -> str:
    """Sequential FAQ001, FAQ002, ... ids."""
    count = db.query(FAQ).count()
    return f"FAQ{count + 1:03d}"


def create_faq(
    db: Session,
    category: str,
    question: str,
    answer: str,
    status: str,
    created_by: int | None,
    category_ar: str | None = None,
    question_ar: str | None = None,
    answer_ar: str | None = None,
) -> FAQ:
    faq = FAQ(
        faq_id      = generate_faq_id(db),
        category    = category,
        question    = question,
        answer      = answer,
        status      = status or "Active",
        created_by  = created_by,
        category_ar = category_ar,
        question_ar = question_ar,
        answer_ar   = answer_ar,
    )
    db.add(faq)
    db.commit()
    db.refresh(faq)
    return faq


def get_faq_by_id(db: Session, faq_id: str) -> FAQ | None:
    return db.query(FAQ).filter(FAQ.faq_id == faq_id).first()


def normalize_question(text: str) -> str:
    """Key used to decide whether two FAQ questions are the same one.

    Ignores case, leading/trailing space, repeated inner spaces and trailing
    punctuation, so "How to reschedule ?", "how to reschedule?" and
    "How  to  reschedule" all collide.
    """
    t = (text or "").strip().lower()
    t = re.sub(r"\s+", " ", t)        # collapse inner whitespace
    t = re.sub(r"[\s?!.]+$", "", t)   # drop trailing ? ! . and spaces
    return t


def get_faq_by_question(db: Session, question: str) -> FAQ | None:
    """Find an existing FAQ asking the same thing — used to block duplicates."""
    key = normalize_question(question)
    if not key:
        return None
    for faq in db.query(FAQ).all():
        if normalize_question(faq.question) == key:
            return faq
    return None


def get_all_faqs(db: Session) -> list[FAQ]:
    return db.query(FAQ).order_by(FAQ.created_at.desc()).all()


def search_faqs(db: Session, keyword: str) -> list[FAQ]:
    """Search by FAQ ID or Question (per wireframe: 'Search By Question')."""
    like = f"%{keyword}%"
    return (
        db.query(FAQ)
        .filter(or_(FAQ.faq_id.ilike(like), FAQ.question.ilike(like)))
        .order_by(FAQ.created_at.desc())
        .all()
    )


def update_faq(db: Session, faq_id: str, **fields) -> FAQ | None:
    faq = get_faq_by_id(db, faq_id)
    if not faq:
        return None
    for key, value in fields.items():
        if value is not None:
            setattr(faq, key, value)
    faq.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(faq)
    return faq


def increment_faq_vote(db: Session, faq_id: str, vote: str) -> FAQ | None:
    """Record a 'Was this helpful?' Yes/No vote from the traveler widget."""
    faq = get_faq_by_id(db, faq_id)
    if not faq:
        return None
    if vote == "yes":
        faq.helpful_yes = (faq.helpful_yes or 0) + 1
    elif vote == "no":
        faq.helpful_no = (faq.helpful_no or 0) + 1
    db.commit()
    db.refresh(faq)
    return faq


def delete_faq(db: Session, faq_id: str) -> bool:
    faq = get_faq_by_id(db, faq_id)
    if not faq:
        return False
    db.delete(faq)
    db.commit()
    return True
