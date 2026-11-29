from pydantic import BaseModel, EmailStr
from typing import Optional


class PartnerCreate(BaseModel):
    partner_name: str
    company_name: str
    email: EmailStr
    enable_access: bool = True


class PartnerUpdate(BaseModel):
    partner_name: Optional[str] = None
    company_name: Optional[str] = None
    email: Optional[EmailStr] = None
    status: Optional[str] = None         # "Active" | "Suspended"
    enable_access: Optional[bool] = None
    suspended_until: Optional[str] = None  # ISO date (YYYY-MM-DD); empty/omitted = indefinite


class PartnerResponse(BaseModel):
    id: int
    user_id: Optional[int] = None   # partner's User id — matches Cruise.partner_id
    partner_name: str
    company_name: Optional[str] = None
    email: str
    status: str
    access: str
    suspended_until: Optional[str] = None

    class Config:
        from_attributes = True
