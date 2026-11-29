from pydantic import BaseModel, ConfigDict, field_validator, model_validator
from typing import Optional


class CruiseMappingBase(BaseModel):
    cruise_id:       int
    destination_id:  int
    duration_id:     int
    budget_id:       int
    travel_style_id: int

    @field_validator("cruise_id", "destination_id", "duration_id", "budget_id", "travel_style_id")
    @classmethod
    def validate_positive_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("must be a positive integer")
        return value


class CruiseMappingCreate(BaseModel):
    # Either cruise_id (cruise_master PK) OR listing_cruise_name must be provided.
    # When listing_cruise_name is given the backend auto-finds/creates the cruise_master.
    cruise_id:           Optional[int] = None
    listing_cruise_name: Optional[str] = None   # e.g. "Nile Cruises" (from main listing)
    destination_id:  int
    duration_id:     int
    budget_id:       int
    travel_style_id: int

    @model_validator(mode="before")
    @classmethod
    def require_cruise(cls, values: dict) -> dict:
        if not values.get("cruise_id") and not values.get("listing_cruise_name"):
            raise ValueError("Either cruise_id or listing_cruise_name must be provided")
        return values


class CruiseMappingUpdate(BaseModel):
    cruise_id:       Optional[int] = None
    destination_id:  Optional[int] = None
    duration_id:     Optional[int] = None
    budget_id:       Optional[int] = None
    travel_style_id: Optional[int] = None
    is_active:       Optional[bool] = None

    @field_validator("cruise_id", "destination_id", "duration_id", "budget_id", "travel_style_id", mode="before")
    @classmethod
    def validate_optional_positive_id(cls, value: Optional[int]) -> Optional[int]:
        if value is not None and value <= 0:
            raise ValueError("must be a positive integer")
        return value

    @model_validator(mode="before")
    @classmethod
    def validate_has_at_least_one_field(cls, values: dict) -> dict:
        if not values:
            raise ValueError("At least one field is required to update a mapping")
        return values


class CruiseMappingDisplay(BaseModel):
    id:           int
    cruise:       str
    destination:  str
    duration:     str
    budget:       str
    travel_style: str
    is_active:    bool = True


class CruiseMappingResponse(CruiseMappingBase):
    id: int
    model_config = ConfigDict(from_attributes=True)


class CreateCruiseMappingResponse(BaseModel):
    id:      int
    message: str
    data:    CruiseMappingDisplay


class UpdateMappingResponse(BaseModel):
    message: str


class DeleteMappingResponse(BaseModel):
    message: str


class CruiseMappingFilterRequest(CruiseMappingBase):
    pass


class CruiseFromMappingResponse(BaseModel):
    id:                int
    cruise_master_id:  Optional[int] = None
    cruise_name:       str
    cruise_port:       str
    cruise_line:       str
    destination_id:    Optional[int] = None
    duration_id:       Optional[int] = None
    budget_category_id: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)
