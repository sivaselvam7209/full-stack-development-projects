from enum import Enum
from pydantic import BaseModel, EmailStr, ConfigDict,Field
from typing import Optional
from datetime import datetime

class LoginRole(str, Enum):
    admin = "admin"
    partner = "partner"
    
    
class AdminLogin(BaseModel):
    role: LoginRole
    email: EmailStr
    password: str=Field(..., min_length=8)

class AdminResponse(BaseModel):
    id: int
    email: str
    role: str
    is_active: bool
    created_at: datetime
    
    model_config = ConfigDict(from_attributes=True)