from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Optional
from datetime import datetime
from enum import Enum

from fastapi import Form
class UserRole(str, Enum):
    traveler = "traveler"
    # vendor = "vendor"
    PARTNER = "PARTNER"

# Request Schemas
# class UserCreate(BaseModel):
#     name: str = Field(..., min_length=2, max_length=100)
#     phone_number: str = Field(..., min_length=10, max_length=10)# i add this 
#     email: EmailStr
#     password: str = Field(..., min_length=8)
#     conform_password: str = Field(..., min_length=8)
#     role: UserRole

class UserCreate(BaseModel):
    name: str
    phone_number: str
    email: EmailStr
    password: str
    conform_password: str
    security_question: Optional[str] = None
    security_answer: Optional[str] = None
    preferred_language: Optional[str] = "en"

    @classmethod
    def as_form(
        cls,
        name: str = Form(...),
        phone_number: str = Form(...),
        email: EmailStr = Form(...),
        password: str = Form(...),
        conform_password: str = Form(...),
        security_question: Optional[str] = Form(None),
        security_answer: Optional[str] = Form(None),
        preferred_language: Optional[str] = Form("en"),
    ):
        return cls(
            name=name,
            phone_number=phone_number,
            email=email,
            password=password,
            conform_password=conform_password,
            security_question=security_question,
            security_answer=security_answer,
            preferred_language=preferred_language,
        )
        
        
class VerifyOTPRequest(BaseModel):
    email: EmailStr
    otp: str = Field(..., min_length=6, max_length=6)         
class UserLogin(BaseModel):
    email: EmailStr
    password: str
    captcha_id: str
    captcha_value: str
    remember_me: bool = False

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    location: Optional[str] = None
    mobile_number: Optional[str] = None

class UserPasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=8)

class UserForgotPassword(BaseModel):
    email: EmailStr

class UserResetPassword(BaseModel):
    email: EmailStr
    # otp: str
    new_password: str = Field(..., min_length=8)
    conform_password:str=Field(...,min_length=8)
    


# # i add this updated
# class VerifyOtpRequest(BaseModel):
#     email: str
#     otp: str
# Response Schemas
class UserResponse(BaseModel):
    id: int
    email: str
    full_name: Optional[str] = None
    role: str
    profile_image: Optional[str] = None
    location: Optional[str] = None
    preferred_language: str
    is_active: bool
    created_at: datetime
    
    model_config = ConfigDict(from_attributes=True)