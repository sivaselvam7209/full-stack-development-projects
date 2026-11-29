from pydantic import BaseModel, Field, field_validator
from datetime import date
from typing import Optional


class CruisePricingRow(BaseModel):
    cruise_id: int
    cruise_name: str
    base_price: float = Field(..., ge=0, description="READ-ONLY base price")
    override_display: str = Field(..., description="'$50+' / '$50-' / 'None'")
    days_remaining_display: str = Field(..., description="'20 Days' / 'None'")
    days_remaining: Optional[int] = Field(None, description="Numeric days for sorting")
    active_override_id: Optional[int] = None
    has_override: bool = False
    override_expired: bool = False
    # Raw values behind override_display, so the edit form can be pre-filled
    # instead of always reopening blank — only set when has_override is True.
    override_type: Optional[str] = None
    override_amount: Optional[float] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None

    class Config:
        from_attributes = True


class PriceOverrideUpdate(BaseModel):
    override_type: str = Field(
        ...,
        pattern="^(increase|decrease)$",
        description="'increase' or 'decrease'"
    )
    override_amount: float = Field(..., gt=0, le=1000000)
    start_date: date = Field(..., description="Override start date")
    end_date: date = Field(..., description="Override end date")

    @field_validator('end_date')
    def validate_end_date(cls, v, info):
        if 'start_date' in info.data and v < info.data['start_date']:
            raise ValueError('end_date must be after or equal to start_date')
        return v

    @field_validator('start_date')
    def validate_start_date(cls, v):
        from datetime import datetime, timezone
        today = datetime.now(timezone.utc).date()
        if v < today:
            raise ValueError('start_date cannot be in the past')
        return v


class PriceOverrideResponse(BaseModel):
    id: int
    cruise_id: int
    cruise_name: Optional[str] = None
    base_price: float
    effective_price: float
    override_type: str
    override_amount: float
    start_date: date
    end_date: date
    is_active: bool
    days_remaining: Optional[int] = None

    class Config:
        from_attributes = True


class PriceOverrideStatusResponse(BaseModel):
    cruise_id: int
    cruise_name: str
    base_price: float = Field(..., description="READ-ONLY base price")
    effective_price: float
    has_override: bool
    override_active: bool
    override_id: Optional[int] = None
    override_type: Optional[str] = None
    override_amount: Optional[float] = None
    override_price_display: Optional[str] = Field(None, description="'$50+' format")
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    override_valid_period: Optional[str] = Field(None, description="'01 July - 31 July 2026'")
    days_remaining: Optional[int] = None

    class Config:
        from_attributes = True
