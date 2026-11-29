from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models.cruise_master import CruiseMaster
from app.models.cruise import Cruise


class CruiseMasterRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(self, data, user_id: int, user_role: str) -> CruiseMaster:
        cruise_master = CruiseMaster(**data.model_dump())
        if user_role == "admin":
            cruise_master.admin_id = user_id
        elif user_role == "partner":
            cruise_master.partner_id = user_id
        self.db.add(cruise_master)
        self.db.commit()
        self.db.refresh(cruise_master)
        return cruise_master

    def get_by_id(self, cruise_master_id: int, user_id: int = None, user_role: str = None):
        query = self.db.query(CruiseMaster).filter(CruiseMaster.id == cruise_master_id)
        if user_id is not None and user_role is not None:
            if user_role == "admin":
                query = query.filter(CruiseMaster.admin_id == user_id)
            elif user_role == "partner":
                query = query.filter(CruiseMaster.partner_id == user_id)
        return query.first()

    def list_all(self, user_id: int = None, user_role: str = None):
        """Return only cruise_masters that have a matching cruise in the main listing (by name).
        Orphan cruise_masters (added manually with no corresponding listing cruise) are excluded."""
        # Get all non-deleted cruise LINES from the main listing (case-insensitive)
        listing_names_q = (
            self.db.query(func.lower(func.trim(Cruise.cruiseLine)))
            .filter(Cruise.is_deleted == False, Cruise.cruiseLine != None, Cruise.cruiseLine != "")
            .distinct()
            .all()
        )
        listing_names = {row[0] for row in listing_names_q if row[0]}

        query = self.db.query(CruiseMaster).order_by(CruiseMaster.id.asc())
        if user_id is not None and user_role is not None:
            if user_role == "admin":
                query = query.filter(CruiseMaster.admin_id == user_id)
            elif user_role == "partner":
                query = query.filter(CruiseMaster.partner_id == user_id)

        return [
            cm for cm in query.all()
            if cm.cruise_name.lower().strip() in listing_names
        ]

    def update(self, cruise_master: CruiseMaster, data) -> CruiseMaster:
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(cruise_master, key, value)
        self.db.commit()
        self.db.refresh(cruise_master)
        return cruise_master

    def delete(self, cruise_master_id: int) -> None:
        cm = self.get_by_id(cruise_master_id)
        if cm:
            self.db.delete(cm)
            self.db.commit()

    def duplicate_name_exists(self, cruise_name: str, user_id: int, user_role: str, exclude_id: int = None,
                               listing_cruise_name: str = None) -> bool:
        # Uniqueness is (cruise_name, listing_cruise_name) pair
        query = self.db.query(CruiseMaster).filter(CruiseMaster.cruise_name == cruise_name)
        if listing_cruise_name:
            query = query.filter(CruiseMaster.listing_cruise_name == listing_cruise_name)
        else:
            query = query.filter(CruiseMaster.listing_cruise_name == None)
        if user_role == "admin":
            query = query.filter(CruiseMaster.admin_id == user_id)
        elif user_role == "partner":
            query = query.filter(CruiseMaster.partner_id == user_id)
        if exclude_id is not None:
            query = query.filter(CruiseMaster.id != exclude_id)
        return query.first() is not None

    def duplicate_code_exists(self, cruise_code: str, user_id: int, user_role: str, exclude_id: int = None) -> bool:
        query = self.db.query(CruiseMaster).filter(CruiseMaster.cruise_code == cruise_code)
        if user_role == "admin":
            query = query.filter(CruiseMaster.admin_id == user_id)
        elif user_role == "partner":
            query = query.filter(CruiseMaster.partner_id == user_id)
        if exclude_id is not None:
            query = query.filter(CruiseMaster.id != exclude_id)
        return query.first() is not None

    def is_used_by_cruises(self, cruise_master_id: int) -> bool:
        return self.db.query(Cruise).filter(
            Cruise.cruise_master_id == cruise_master_id,
            Cruise.is_deleted == False
        ).first() is not None


    def get_cruise_master_display(self, cm: CruiseMaster) -> dict:
        lcn = cm.listing_cruise_name
        display_name = f"{cm.cruise_name} ({lcn})" if lcn and lcn.lower() != cm.cruise_name.lower() else cm.cruise_name
        return {
            "id":                   cm.id,
            "cruise_name":          cm.cruise_name,
            "listing_cruise_name":  lcn,
            "display_name":         display_name,  # "WashingtonLine (WashingtonCruise)" or just "WashingtonLine"
            "cruise_code":          cm.cruise_code,
            "status":               cm.status.value if hasattr(cm.status, "value") else cm.status,
            "admin_id":             cm.admin_id,
            "partner_id":           cm.partner_id,
            "created_at":           cm.created_at,
            "updated_at":           cm.updated_at,
        }

    def list_cruise_master_displays(self, user_id: int = None, user_role: str = None) -> list:
        return [self.get_cruise_master_display(cm) for cm in self.list_all(user_id, user_role)]

    def get_single_display(self, cruise_master_id: int, user_id: int = None, user_role: str = None):
        cm = self.get_by_id(cruise_master_id, user_id, user_role)
        return self.get_cruise_master_display(cm) if cm else None
