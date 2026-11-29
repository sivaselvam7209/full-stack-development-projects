# app/schemas/Faq_schema.py
from pydantic import BaseModel
from typing import Optional
from datetime import datetime


# -- CREATE ---------------------------------------------------
class CreateFAQRequest(BaseModel):
    category: str      # e.g. "Booking", "Payment"
    question: str
    answer: str
    status: Optional[str] = "Active"   # "Active" / "Inactive"


# -- UPDATE (edit an existing FAQ) ----------------------------
class UpdateFAQRequest(BaseModel):
    category: Optional[str] = None
    question: Optional[str] = None
    answer: Optional[str] = None
    status: Optional[str] = None


# -- RESPONSES ------------------------------------------------
class FAQSummaryResponse(BaseModel):
    faq_id: str
    category: str
    question: str
    status: str
    category_ar: Optional[str] = None
    question_ar: Optional[str] = None

    class Config:
        from_attributes = True


class FAQDetailResponse(BaseModel):
    faq_id: str
    category: str
    question: str
    answer: str
    status: str
    created_at: datetime
    updated_at: datetime
    category_ar: Optional[str] = None
    question_ar: Optional[str] = None
    answer_ar: Optional[str] = None

    class Config:
        from_attributes = True


class FAQListResponse(BaseModel):
    total: int
    faqs: list[FAQSummaryResponse]
