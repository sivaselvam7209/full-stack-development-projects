from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, UniqueConstraint
from app.db.base import Base


class CruiseMapping(Base):
    __tablename__ = "cruise_mappings"
    __table_args__ = (
        UniqueConstraint(
            "cruise_id", "destination_id", "duration_id",
            "budget_id", "travel_style_id",
            name="uq_cruise_mapping_composite",
        ),
    )

    id             = Column(Integer, primary_key=True, index=True)

    # ── Foreign Keys ──────────────────────────────────────────────────────────
    cruise_id       = Column(Integer, ForeignKey("cruise_master.id"), nullable=False)
    destination_id  = Column(Integer, ForeignKey("destinations.id"), nullable=False)
    duration_id     = Column(Integer, ForeignKey("cruise_durations.id"), nullable=False)
    budget_id       = Column(Integer, ForeignKey("budget_categories.id"), nullable=False)
    travel_style_id = Column(Integer, ForeignKey("travel_style_tags.id"), nullable=False)

    # ── Denormalized name columns (for easy reference/admin viewing) ──────────
    cruise_name       = Column(String(255), nullable=True)
    destination_name  = Column(String(255), nullable=True)
    duration_name     = Column(String(100), nullable=True)
    budget_name       = Column(String(100), nullable=True)
    travel_style_name = Column(String(100), nullable=True)

    # Visibility flag — set False when the linked cruise goes inactive
    is_active  = Column(Boolean, default=True, nullable=False, server_default="true")

    admin_id   = Column(Integer, ForeignKey("admins.id"), nullable=True)
    partner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
