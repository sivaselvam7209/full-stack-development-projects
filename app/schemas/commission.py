from pydantic import BaseModel, model_validator
from typing import Optional


class CommissionRuleCreate(BaseModel):
    partner_id: int
    rule_type: str = "Per Booking"           # the only rule type: charged on every booking of the cruise
    cruise_id: Optional[int] = None
    commission_type: str = "percentage"      # "percentage" | "flat"
    commission_percentage: Optional[float] = None
    flat_amount: Optional[float] = None
    is_active: bool = True

    @model_validator(mode="after")
    def check_value(self):
        if self.commission_type == "flat":
            if self.flat_amount is None or self.flat_amount <= 0:
                raise ValueError("flat_amount must be > 0 when commission_type is 'flat'")
        else:
            pct = self.commission_percentage
            if pct is None or pct < 1 or pct > 100:
                raise ValueError("commission_percentage must be between 1 and 100")
        return self


class CommissionRuleUpdate(BaseModel):
    rule_type: Optional[str] = None
    cruise_id: Optional[int] = None
    commission_type: Optional[str] = None   # "percentage" | "flat"
    commission_percentage: Optional[float] = None
    flat_amount: Optional[float] = None
    is_active: Optional[bool] = None

    @model_validator(mode="after")
    def check_value(self):
        # FIX: previously commission_percentage was always range-checked via
        # a plain field_validator, even when commission_type == "flat". The
        # frontend sends commission_percentage=0 as a placeholder for flat
        # rules (it isn't used), which always failed the 1-100 check and
        # produced a 422 with no way to distinguish it from a real error.
        # Only validate the field that actually applies to the selected
        # commission_type, mirroring CommissionRuleCreate's validator.
        if self.commission_type == "flat":
            if self.flat_amount is not None and self.flat_amount <= 0:
                raise ValueError("flat_amount must be > 0")
        elif self.commission_type == "percentage":
            if self.commission_percentage is not None and (self.commission_percentage < 1 or self.commission_percentage > 100):
                raise ValueError("commission_percentage must be between 1 and 100")
        else:
            # commission_type isn't being changed in this update; validate
            # whichever field was actually provided.
            if self.commission_percentage is not None and (self.commission_percentage < 1 or self.commission_percentage > 100):
                raise ValueError("commission_percentage must be between 1 and 100")
            if self.flat_amount is not None and self.flat_amount <= 0:
                raise ValueError("flat_amount must be > 0")
        return self


class CommissionRuleResponse(BaseModel):
    id: int
    partner_id: Optional[int] = None
    partner_name: str
    rule_type: str
    cruise_id: Optional[int] = None
    cruise_name: Optional[str] = None
    commission_type: str = "percentage"
    commission_percentage: float
    flat_amount: Optional[float] = None
    is_active: bool
