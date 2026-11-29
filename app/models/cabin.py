from sqlalchemy import Column, String, Float, Integer, Text, ForeignKey
from sqlalchemy.orm import relationship
from app.models.base import BaseModel


class Cabin(BaseModel):
    __tablename__ = "cabins"

    cabin_type  = Column(String(100), nullable=False)
    price       = Column(Float, nullable=False)
    inclusions  = Column(Text, nullable=True)
    cruise_id   = Column(Integer, ForeignKey("cruises.id"), nullable=True)

    cruise = relationship("Cruise", back_populates="cabins")

    # --- Sprint 9A: cabin/amenity/deck builder (admin + partner) ---------
    # All nullable/additive so the original required columns above (used by
    # the existing /cabins API and the traveler booking flow) are untouched.
    deck_id          = Column(Integer, ForeignKey("decks.id"), nullable=True)
    admin_id         = Column(Integer, ForeignKey("admins.id"), nullable=True)
    partner_id       = Column(Integer, ForeignKey("users.id"), nullable=True)
    capacity         = Column(Integer, nullable=True)
    description      = Column(Text, nullable=True)
    baseprice        = Column(Float, nullable=True)
    totalprice       = Column(Float, nullable=True)
    totalcabins      = Column(Integer, nullable=True)
    availablecabins  = Column(Integer, nullable=True)
    status           = Column(String(20), nullable=True, default="Active")

    deck = relationship("Deck", back_populates="cabins")
    amenity_links = relationship("CabinAmenity", back_populates="cabin", cascade="all, delete-orphan")

    # --- Listing form cabins + seat inventory ----------------------------
    # view_type: interior | ocean_view | balcony | suite (seat-map zone colour).
    # code_prefix: stable prefix of this cabin type's unit codes ("SUI" →
    # SUI-001…), kept even if the cabin type is renamed later. totalcabins
    # above is the seat capacity — one CabinUnit row per seat.
    view_type   = Column(String(30), nullable=True)
    # The form's View / Location choices (JSON list, e.g. ["Ocean View", "Forward"])
    view_locations = Column(Text, nullable=True)
    code_prefix = Column(String(10), nullable=True)

    units = relationship(
        "CabinUnit",
        back_populates="cabin",
        cascade="all, delete-orphan",
        order_by="CabinUnit.position",
    )
