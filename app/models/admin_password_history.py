from sqlalchemy import Column, Integer, String, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class AdminPasswordHistory(BaseModel):
    __tablename__ = "admin_password_history"

    admin_id = Column(Integer, ForeignKey("admins.id", ondelete="CASCADE"), nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)

    admin = relationship("Admin", back_populates="password_history")
