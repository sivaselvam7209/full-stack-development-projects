from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.budget_category import BudgetCategory
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.cruise_master import CruiseMaster, CruiseMasterStatusEnum
from app.models.cruise_mapping import CruiseMapping
from app.models.destination import Destination
from app.models.duration import Duration
from app.models.travel_style import TravelStyle, cruise_travel_styles


class CruiseMappingRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(self, data, admin_id: int) -> CruiseMapping:
        mapping = CruiseMapping(**data.model_dump())
        mapping.admin_id = admin_id
        self.db.add(mapping)
        self.db.commit()
        self.db.refresh(mapping)
        return mapping

    def get_by_id(self, mapping_id: int, admin_id: int = None):
        query = self.db.query(CruiseMapping).filter(CruiseMapping.id == mapping_id)
        if admin_id is not None:
            query = query.filter(CruiseMapping.admin_id == admin_id)
        return query.first()

    def list_all(self, admin_id: int = None):
        query = self.db.query(CruiseMapping).order_by(CruiseMapping.id.asc())
        if admin_id is not None:
            query = query.filter(CruiseMapping.admin_id == admin_id)
        return query.all()

    def update(self, mapping: CruiseMapping, data) -> CruiseMapping:
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(mapping, key, value)
        self.db.commit()
        self.db.refresh(mapping)
        return mapping

    def delete(self, mapping_id: int) -> None:
        mapping = self.get_by_id(mapping_id)
        if mapping:
            self.db.delete(mapping)
            self.db.commit()

    def cruise_master_exists(self, cruise_id: int) -> bool:
        return self.db.query(CruiseMaster.id).filter(
            CruiseMaster.id == cruise_id,
            CruiseMaster.status == CruiseMasterStatusEnum.ACTIVE,
        ).first() is not None

    def destination_exists(self, destination_id: int) -> bool:
        return self.db.query(Destination.id).filter(
            Destination.id == destination_id, Destination.is_active.is_(True)
        ).first() is not None

    def duration_exists(self, duration_id: int) -> bool:
        return self.db.query(Duration.id).filter(
            Duration.id == duration_id, Duration.is_active.is_(True)
        ).first() is not None

    def budget_exists(self, budget_id: int) -> bool:
        return self.db.query(BudgetCategory.id).filter(
            BudgetCategory.id == budget_id
        ).first() is not None

    def travel_style_exists(self, travel_style_id: int) -> bool:
        return self.db.query(TravelStyle.id).filter(
            TravelStyle.id == travel_style_id, TravelStyle.is_active.is_(True)
        ).first() is not None

    def duplicate_exists(self, *, cruise_id, destination_id, duration_id, budget_id,
                         travel_style_id, admin_id=None, exclude_mapping_id=None) -> bool:
        # Check across ALL admins — same combination must be globally unique
        query = self.db.query(CruiseMapping.id).filter(
            CruiseMapping.cruise_id == cruise_id,
            CruiseMapping.destination_id == destination_id,
            CruiseMapping.duration_id == duration_id,
            CruiseMapping.budget_id == budget_id,
            CruiseMapping.travel_style_id == travel_style_id,
        )
        if exclude_mapping_id is not None:
            query = query.filter(CruiseMapping.id != exclude_mapping_id)
        return query.first() is not None

    def get_mapping_labels(self, *, cruise_id, destination_id, duration_id, budget_id, travel_style_id) -> dict:
        cm   = self.db.query(CruiseMaster).filter(CruiseMaster.id == cruise_id).first()
        dest = self.db.query(Destination).filter(Destination.id == destination_id).first()
        dur  = self.db.query(Duration).filter(Duration.id == duration_id).first()
        bud  = self.db.query(BudgetCategory).filter(BudgetCategory.id == budget_id).first()
        ts   = self.db.query(TravelStyle).filter(TravelStyle.id == travel_style_id).first()
        # Use listing_cruise_name (the main cruise listing name) not cruise_name (the line name)
        cruise_display = (cm.listing_cruise_name or cm.cruise_name) if cm else None
        return {
            "cruise_name":       cruise_display,
            "destination_name":  dest.name        if dest else None,
            "duration_name":     dur.category_name if dur  else None,
            "budget_name":       bud.category_name if bud  else None,
            "travel_style_name": ts.name          if ts   else None,
        }

    def get_mapping_display(self, mapping: CruiseMapping) -> dict:
        labels = self.get_mapping_labels(
            cruise_id=mapping.cruise_id, destination_id=mapping.destination_id,
            duration_id=mapping.duration_id, budget_id=mapping.budget_id,
            travel_style_id=mapping.travel_style_id,
        )
        return {
            "id":           mapping.id,
            "cruise":       labels["cruise_name"]       or "",
            "destination":  labels["destination_name"]  or "",
            "duration":     labels["duration_name"]     or "",
            "budget":       labels["budget_name"]       or "",
            "travel_style": labels["travel_style_name"] or "",
            "is_active":    mapping.is_active if mapping.is_active is not None else True,
        }

    def list_mapping_displays(self, admin_id: int = None) -> list:
        return [self.get_mapping_display(m) for m in self.list_all(admin_id)]

    def get_single_display(self, mapping_id: int, admin_id: int = None):
        mapping = self.get_by_id(mapping_id, admin_id)
        if not mapping:
            return None
        return {
            "id":             mapping.id,
            "cruise_id":      mapping.cruise_id,
            "destination_id": mapping.destination_id,
            "duration_id":    mapping.duration_id,
            "budget_id":      mapping.budget_id,
            "travel_style_id":mapping.travel_style_id,
        }

    def get_filtered_cruises(self, *, admin_id, cruise_name, destination_name,
                              duration_name, budget_name, travel_style_name):
        return (
            self.db.query(Cruise)
            .join(BudgetCategory, BudgetCategory.id == Cruise.budget_category_id)
            .join(cruise_travel_styles, Cruise.id == cruise_travel_styles.c.cruise_id)
            .join(TravelStyle, TravelStyle.id == cruise_travel_styles.c.travel_style_id)
            .filter(
                Cruise.admin_id == admin_id,
                Cruise.is_deleted.is_(False),
                Cruise.Status == CruiseStatusEnum.ACTIVE,
                func.lower(func.trim(Cruise.cruiseName))         == func.lower(func.trim(cruise_name)),
                func.lower(func.trim(Cruise.Destination))        == func.lower(func.trim(destination_name)),
                func.lower(func.trim(Cruise.Duration))           == func.lower(func.trim(duration_name)),
                func.lower(func.trim(BudgetCategory.category_name)) == func.lower(func.trim(budget_name)),
                func.lower(func.trim(TravelStyle.name))          == func.lower(func.trim(travel_style_name)),
            )
            .distinct()
            .all()
        )
