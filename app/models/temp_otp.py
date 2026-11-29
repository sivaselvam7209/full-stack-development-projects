from sqlalchemy import Column, String, DateTime, Boolean, Integer
from app.models.base import BaseModel


class TempOtp(BaseModel):
    __tablename__ = "temp_otps"

    email = Column(String(200), nullable=False, index=True)
    otp_code = Column(String(6), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used = Column(Boolean, default=False, nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
