from sqlalchemy import Column, Integer, String, DECIMAL, Boolean, DateTime
from sqlalchemy.sql import func
from app.models.base import BaseModel


class BudgetCategory(BaseModel):
    __tablename__ = "budget_categories"

    category_name = Column(String(50), nullable=False, unique=True, index=True)
    category_name_ar = Column(String(100), nullable=True)
    # Legacy columns (kept for backward compat)
    min_price = Column(DECIMAL(10, 2), nullable=True)
    max_price = Column(DECIMAL(10, 2), nullable=True)
    currency = Column(String(3), default="USD")
    is_active = Column(Boolean, default=True)
    is_deleted = Column(Boolean, default=False, nullable=True)
    # New columns
    range_price = Column(String(100), nullable=True)
    status = Column(String(20), default="ACTIVE")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
