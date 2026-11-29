from enum import Enum
from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional
from datetime import datetime
from decimal import Decimal


class BudgetStatus(str, Enum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"


class BudgetCategoryCreate(BaseModel):
    category_name: str = Field(..., min_length=2, max_length=50)
    range_price: str = Field(..., description="Price range string e.g. '$300 - $700'")
    currency: str = Field(default="USD", max_length=3)
    status: BudgetStatus = BudgetStatus.ACTIVE


class BudgetCategoryUpdate(BaseModel):
    category_name: Optional[str] = Field(None, min_length=2, max_length=50)
    range_price: Optional[str] = None
    currency: Optional[str] = Field(None, max_length=3)
    status: Optional[BudgetStatus] = None


class BudgetCategoryResponse(BaseModel):
    id: int
    category_name: str
    category_name_ar: Optional[str] = None
    range_price: Optional[str] = None
    min_price: Optional[Decimal] = None
    max_price: Optional[Decimal] = None
    currency: str
    status: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
