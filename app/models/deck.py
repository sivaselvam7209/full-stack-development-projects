from sqlalchemy import Column, Integer, String
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class Deck(BaseModel):
    """Master list of ship decks a cabin can be assigned to (Sprint 9A cabin builder)."""
    __tablename__ = "decks"

    name = Column(String(100), nullable=False, unique=True)
    status = Column(String(20), nullable=False, default="Active")

    cabins = relationship("Cabin", back_populates="deck")
