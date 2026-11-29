from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class AccountTypeEnum(str, Enum):
    SAVINGS = "SAVINGS"
    CURRENT = "CURRENT"


class PayoutMethodEnum(str, Enum):
    BANK_TRANSFER = "Bank Transfer"
    WIRE_TRANSFER = "Wire Transfer"
    DIRECT_DEPOSIT = "Direct Deposit"


# Names in any language (Nguyễn Văn An, Banco de Crédito …)
NAME_PATTERN = r"^\p{L}[\p{L}\p{M}\p{N} .&'(),/-]*$"
# Account number or IBAN, worldwide — checked per country by the service
ACCOUNT_NUMBER_PATTERN = r"^[A-Za-z0-9 -]{4,40}$"
CURRENCY_PATTERN = r"^[A-Za-z]{3}$"
SWIFT_PATTERN = r"^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$"
COUNTRY_PATTERN = r"^[A-Z]{2}$"
# IFSC / routing number / sort code / IBAN — checked per country by the service
BANK_CODE_PATTERN = r"^[A-Za-z0-9 -]{0,40}$"


class PartnerAccountCreate(BaseModel):
    account_holder_name: str = Field(..., min_length=2, max_length=100, pattern=NAME_PATTERN)
    account_type: AccountTypeEnum
    bank_name: str = Field(..., min_length=2, max_length=100, pattern=NAME_PATTERN)
    account_number: str = Field(..., pattern=ACCOUNT_NUMBER_PATTERN)
    swift_bic: str = Field(..., pattern=SWIFT_PATTERN)
    currency: str = Field(..., pattern=CURRENCY_PATTERN)
    country: Optional[str] = Field(None, pattern=COUNTRY_PATTERN)
    bank_code: Optional[str] = Field(None, pattern=BANK_CODE_PATTERN)
    payout_method: PayoutMethodEnum = PayoutMethodEnum.BANK_TRANSFER
    payout_currency: str = Field("USD", pattern=CURRENCY_PATTERN)
    min_payout_threshold: float = Field(100, ge=0, le=1_000_000)
    is_primary: bool = False


class PartnerAccountUpdate(BaseModel):
    account_holder_name: Optional[str] = Field(None, min_length=2, max_length=100, pattern=NAME_PATTERN)
    account_type: Optional[AccountTypeEnum] = None
    bank_name: Optional[str] = Field(None, min_length=2, max_length=100, pattern=NAME_PATTERN)
    account_number: Optional[str] = Field(None, pattern=ACCOUNT_NUMBER_PATTERN)
    swift_bic: Optional[str] = Field(None, pattern=SWIFT_PATTERN)
    currency: Optional[str] = Field(None, pattern=CURRENCY_PATTERN)
    country: Optional[str] = Field(None, pattern=COUNTRY_PATTERN)
    bank_code: Optional[str] = Field(None, pattern=BANK_CODE_PATTERN)
    payout_method: Optional[PayoutMethodEnum] = None
    payout_currency: Optional[str] = Field(None, pattern=CURRENCY_PATTERN)
    min_payout_threshold: Optional[float] = Field(None, ge=0, le=1_000_000)
    is_primary: Optional[bool] = None


class PartnerAccountOut(BaseModel):
    id: int
    account_holder_name: str
    account_type: str
    bank_name: str
    account_number: str
    swift_bic: str
    currency: str
    country: Optional[str] = None
    bank_code: Optional[str] = None
    bank_code_label: Optional[str] = None
    verification_state: str = "verified"
    details_changed_at: Optional[datetime] = None
    payout_method: str
    payout_currency: str
    min_payout_threshold: float
    is_primary: bool
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
