from pydantic import BaseModel, field_validator
from typing import Optional
from datetime import date


class CreateDiscount(BaseModel):
    cruise_id: int
    discount: Optional[float] = 0.0
    discount_amount: Optional[float] = 0.0
    status: Optional[str] = "inactive"
    start_date: Optional[date] = None
    end_date: Optional[date] = None

    @field_validator("discount")
    @classmethod
    def validate_percent(cls, v):
        if v is not None and not (0 <= v <= 100):
            raise ValueError("Discount percentage must be between 0 and 100.")
        return v

    @field_validator("discount_amount")
    @classmethod
    def validate_amount_positive(cls, v):
        if v is not None and v < 0:
            raise ValueError("Discount amount cannot be negative.")
        return v


class UpdateDiscount(BaseModel):
    discount: Optional[float] = None
    discount_amount: Optional[float] = None
    status: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None

    @field_validator("discount")
    @classmethod
    def validate_percent(cls, v):
        if v is not None and not (0 <= v <= 100):
            raise ValueError("Discount percentage must be between 0 and 100.")
        return v

    @field_validator("discount_amount")
    @classmethod
    def validate_amount_positive(cls, v):
        if v is not None and v < 0:
            raise ValueError("Discount amount cannot be negative.")
        return v


class DiscountResponse(BaseModel):
    id: int
    cruise_id: int
    discount: float
    status: str
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    cruise_name: Optional[str] = None

    class Config:
        from_attributes = True
