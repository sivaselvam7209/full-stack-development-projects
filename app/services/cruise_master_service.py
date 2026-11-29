from sqlalchemy.orm import Session
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from app.repositories.cruise_master import CruiseMasterRepository
from app.models.cruise_master import CruiseMasterStatusEnum


class CruiseMasterService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = CruiseMasterRepository(db)

    def create_cruise_master(self, data, user_id: int, user_role: str) -> dict:
        if self.repo.duplicate_name_exists(data.cruise_name, user_id, user_role,
                                            listing_cruise_name=getattr(data, "listing_cruise_name", None)):
            raise HTTPException(status_code=400, detail="Cruise name already exists for this user")
        if self.repo.duplicate_code_exists(data.cruise_code, user_id, user_role):
            raise HTTPException(status_code=400, detail="Cruise code already exists for this user")
        try:
            cm = self.repo.create(data, user_id, user_role)
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(status_code=409, detail="This cruise master already exists")
        return {
            "id":      cm.id,
            "message": "Cruise master created successfully",
            "data":    self.repo.get_cruise_master_display(cm),
        }

    def list_cruise_masters(self, user_id: int, user_role: str) -> list:
        return self.repo.list_cruise_master_displays(user_id=user_id, user_role=user_role)

    def get_single_cruise_master(self, cruise_master_id: int, user_id: int, user_role: str) -> dict:
        result = self.repo.get_single_display(cruise_master_id, user_id=user_id, user_role=user_role)
        if not result:
            raise HTTPException(status_code=404, detail="Cruise master not found")
        return result

    def update_cruise_master(self, cruise_master_id: int, data, user_id: int, user_role: str) -> dict:
        cm = self.repo.get_by_id(cruise_master_id, user_id=user_id, user_role=user_role)
        if not cm:
            raise HTTPException(status_code=404, detail="Cruise master not found or access denied")
        if data.cruise_name and self.repo.duplicate_name_exists(data.cruise_name, user_id, user_role, cruise_master_id):
            raise HTTPException(status_code=400, detail="Cruise name already exists for this user")
        if data.cruise_code and self.repo.duplicate_code_exists(data.cruise_code, user_id, user_role, cruise_master_id):
            raise HTTPException(status_code=400, detail="Cruise code already exists for this user")
        # If admin tries to manually activate but related cruise is still inactive,
        # force it to stay inactive so name/code edits are not blocked
        if data.status == CruiseMasterStatusEnum.ACTIVE and cm.status == CruiseMasterStatusEnum.INACTIVE:
            from app.models.cruise import Cruise, CruiseStatusEnum
            q = self.db.query(Cruise).filter(
                Cruise.cruiseLine == cm.cruise_name,
                Cruise.Status == CruiseStatusEnum.ACTIVE,
                Cruise.is_deleted == False,
            )
            if cm.listing_cruise_name:
                q = q.filter(Cruise.cruiseName == cm.listing_cruise_name)
            if not q.first():
                # No active cruise → force status back to Inactive but allow other edits
                data_dict = data.model_dump(exclude_unset=True)
                data_dict["status"] = CruiseMasterStatusEnum.INACTIVE
                from pydantic import BaseModel
                class _Patch(BaseModel):
                    model_config = {"arbitrary_types_allowed": True}
                    status: CruiseMasterStatusEnum = CruiseMasterStatusEnum.INACTIVE
                    cruise_name: str = None
                    cruise_code: str = None
                for k, v in data_dict.items():
                    if hasattr(cm, k):
                        setattr(cm, k, v)
                self.db.commit()
                self.db.refresh(cm)
                return {"message": "Cruise updated (status kept Inactive — activate cruise in listing first)"}
        try:
            self.repo.update(cm, data)
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(status_code=409, detail="This cruise master already exists")
        return {"message": "Cruise master updated successfully"}

    def delete_cruise_master(self, cruise_master_id: int, user_id: int, user_role: str) -> dict:
        cm = self.repo.get_by_id(cruise_master_id, user_id=user_id, user_role=user_role)
        if not cm:
            raise HTTPException(status_code=404, detail="Cruise master not found or access denied")
        if self.repo.is_used_by_cruises(cruise_master_id):
            raise HTTPException(status_code=400, detail="Cannot delete cruise master as it is used by cruises")
        self.repo.delete(cruise_master_id)
        return {"message": "Cruise master deleted successfully"}
