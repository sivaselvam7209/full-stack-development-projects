from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from datetime import datetime
from app.db.base import Base


class SupportTicketMessage(Base):
    __tablename__ = "support_ticket_messages"

    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(String(20), ForeignKey("support_tickets.ticket_id"), nullable=False)
    text = Column(Text, nullable=False)
    sender_type = Column(String(50), nullable=False)  # 'user', 'ai_review', 'agent'
    created_at = Column(DateTime, default=datetime.utcnow)
