from sqlalchemy.orm import Session
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from app.repositories.cruise_mapping_repository import CruiseMappingRepository


class CruiseMappingService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = CruiseMappingRepository(db)

    # ── Resolve human-readable names from FK IDs ──────────────────────────────
    def _resolve_names(self, *, cruise_id, destination_id, duration_id, budget_id, travel_style_id) -> dict:
        labels = self.repo.get_mapping_labels(
            cruise_id=cruise_id, destination_id=destination_id,
            duration_id=duration_id, budget_id=budget_id,
            travel_style_id=travel_style_id,
        )
        return {
            "cruise_name":       labels.get("cruise_name")       or "",
            "destination_name":  labels.get("destination_name")  or "",
            "duration_name":     labels.get("duration_name")     or "",
            "budget_name":       labels.get("budget_name")       or "",
            "travel_style_name": labels.get("travel_style_name") or "",
        }

    def _stamp_names(self, mapping, cruise_id, destination_id, duration_id, budget_id, travel_style_id):
        """Write human-readable name columns onto a CruiseMapping row."""
        names = self._resolve_names(
            cruise_id=cruise_id, destination_id=destination_id,
            duration_id=duration_id, budget_id=budget_id,
            travel_style_id=travel_style_id,
        )
        mapping.cruise_name       = names["cruise_name"]
        mapping.destination_name  = names["destination_name"]
        mapping.duration_name     = names["duration_name"]
        mapping.budget_name       = names["budget_name"]
        mapping.travel_style_name = names["travel_style_name"]
        self.db.commit()
        self.db.refresh(mapping)

    def _resolve_cruise_id(self, data, admin_id: int) -> int:
        """If listing_cruise_name is given (no cruise_id), find or auto-create cruise_master."""
        if data.cruise_id:
            return data.cruise_id
        if not data.listing_cruise_name:
            raise HTTPException(status_code=400, detail="cruise_id or listing_cruise_name required")

        from app.models.cruise_master import CruiseMaster, CruiseMasterStatusEnum
        from app.models.cruise import Cruise, CruiseStatusEnum
        from sqlalchemy.exc import IntegrityError as _IE

        listing_name = data.listing_cruise_name.strip()

        # Find the listing cruise to get its cruise line name
        listing_cruise = self.db.query(Cruise).filter(
            Cruise.cruiseName == listing_name,
            Cruise.is_deleted == False,
        ).first()
        cruise_line = listing_cruise.cruiseLine if listing_cruise else listing_name

        # Try to find existing cruise_master with listing_cruise_name match
        cm = self.db.query(CruiseMaster).filter(
            CruiseMaster.listing_cruise_name == listing_name,
        ).first()

        if not cm:
            # Also try matching by cruise_name (line name) with NULL listing_cruise_name
            cm = self.db.query(CruiseMaster).filter(
                CruiseMaster.cruise_name == cruise_line,
                CruiseMaster.listing_cruise_name == None,
            ).first()

        if not cm:
            # Auto-create cruise_master for this listing cruise
            code = "".join(w[0] for w in listing_name.split() if w)[:6].upper() or listing_name[:4].upper()
            # Ensure code is unique
            base_code = code
            suffix = 1
            while self.db.query(CruiseMaster).filter(CruiseMaster.cruise_code == code).first():
                code = f"{base_code}{suffix}"
                suffix += 1
            cm = CruiseMaster(
                cruise_name=cruise_line or listing_name,
                listing_cruise_name=listing_name,
                cruise_code=code,
                status=CruiseMasterStatusEnum.ACTIVE,
                admin_id=admin_id,
            )
            self.db.add(cm)
            try:
                self.db.flush()
            except _IE:
                self.db.rollback()
                raise HTTPException(status_code=409, detail="Cruise master already exists")

        return cm.id

    def _reactivate_stale_cruise_master(self, cruise_id: int) -> None:
        """A cruise_master can end up Inactive (manual toggle, leftover test data)
        while its listing cruise is still Active and selectable in the mapping
        form's own dropdown. The admin has no UI to fix cruise_master status
        directly, so the listing cruise's active state is the source of truth —
        reactivate here instead of blocking with a "not found or inactive" error
        the admin has no way to resolve themselves."""
        from sqlalchemy import func
        from app.models.cruise_master import CruiseMaster, CruiseMasterStatusEnum
        from app.models.cruise import Cruise, CruiseStatusEnum

        cm = self.db.query(CruiseMaster).filter(CruiseMaster.id == cruise_id).first()
        if not cm or cm.status == CruiseMasterStatusEnum.ACTIVE:
            return

        name = (cm.listing_cruise_name or cm.cruise_name or "").strip()
        listing_active = self.db.query(Cruise.id).filter(
            func.trim(Cruise.cruiseName) == name,
            Cruise.is_deleted == False,
            Cruise.Status == CruiseStatusEnum.ACTIVE,
        ).first() is not None

        if listing_active:
            cm.status = CruiseMasterStatusEnum.ACTIVE
            self.db.flush()

    def create_mapping(self, data, admin_id: int) -> dict:
        # Resolve cruise_id from listing_cruise_name if needed
        cruise_id = self._resolve_cruise_id(data, admin_id)
        self._reactivate_stale_cruise_master(cruise_id)

        self._validate_reference_ids(
            cruise_id=cruise_id, destination_id=data.destination_id,
            duration_id=data.duration_id, budget_id=data.budget_id,
            travel_style_id=data.travel_style_id,
        )
        self._ensure_not_duplicate(
            cruise_id=cruise_id, destination_id=data.destination_id,
            duration_id=data.duration_id, budget_id=data.budget_id,
            travel_style_id=data.travel_style_id, admin_id=admin_id,
        )

        # Inject resolved cruise_id into data
        data_dict = data.model_dump()
        data_dict["cruise_id"] = cruise_id

        from app.schemas.cruise_mapping_schema import CruiseMappingBase
        try:
            from app.models.cruise_mapping import CruiseMapping
            mapping = CruiseMapping(
                cruise_id=cruise_id,
                destination_id=data.destination_id,
                duration_id=data.duration_id,
                budget_id=data.budget_id,
                travel_style_id=data.travel_style_id,
                admin_id=admin_id,
            )
            self.db.add(mapping)
            self.db.commit()
            self.db.refresh(mapping)
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(status_code=409, detail="Mapping already exists")

        # Auto-populate name columns for easy DB reference
        self._stamp_names(
            mapping,
            cruise_id=mapping.cruise_id, destination_id=mapping.destination_id,
            duration_id=mapping.duration_id, budget_id=mapping.budget_id,
            travel_style_id=mapping.travel_style_id,
        )
        return {
            "id":      mapping.id,
            "message": "Cruise mapping created successfully",
            "data":    self.repo.get_mapping_display(mapping),
        }

    def list_mappings(self, admin_id: int) -> list:
        return self.repo.list_mapping_displays(admin_id=admin_id)

    def get_single_mapping(self, mapping_id: int, admin_id: int) -> dict:
        result = self.repo.get_single_display(mapping_id, admin_id=admin_id)
        if not result:
            raise HTTPException(status_code=404, detail="Mapping not found")
        return result

    def update_mapping(self, mapping_id: int, data, admin_id: int) -> dict:
        mapping = self.repo.get_by_id(mapping_id, admin_id=admin_id)
        if not mapping:
            raise HTTPException(status_code=404, detail="Mapping not found or access denied")
        ud = data.model_dump(exclude_unset=True)
        target = {
            "cruise_id":       ud.get("cruise_id",       mapping.cruise_id),
            "destination_id":  ud.get("destination_id",  mapping.destination_id),
            "duration_id":     ud.get("duration_id",     mapping.duration_id),
            "budget_id":       ud.get("budget_id",       mapping.budget_id),
            "travel_style_id": ud.get("travel_style_id", mapping.travel_style_id),
        }
        self._reactivate_stale_cruise_master(target["cruise_id"])
        self._validate_reference_ids(**target)
        self._ensure_not_duplicate(**target, exclude_mapping_id=mapping_id, admin_id=admin_id)
        try:
            self.repo.update(mapping, data)
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(status_code=409, detail="Mapping already exists")

        # Re-stamp name columns after update
        self._stamp_names(
            mapping,
            cruise_id=mapping.cruise_id, destination_id=mapping.destination_id,
            duration_id=mapping.duration_id, budget_id=mapping.budget_id,
            travel_style_id=mapping.travel_style_id,
        )
        return {"message": "Mapping updated successfully"}

    def delete_mapping(self, mapping_id: int, admin_id: int) -> dict:
        mapping = self.repo.get_by_id(mapping_id, admin_id=admin_id)
        if not mapping:
            raise HTTPException(status_code=404, detail="Mapping not found or access denied")
        self.repo.delete(mapping_id)
        return {"message": "Deleted successfully"}

    def get_filtered_cruises(self, data, admin_id: int):
        self._validate_reference_ids(
            cruise_id=data.cruise_id, destination_id=data.destination_id,
            duration_id=data.duration_id, budget_id=data.budget_id,
            travel_style_id=data.travel_style_id,
        )
        labels = self.repo.get_mapping_labels(
            cruise_id=data.cruise_id, destination_id=data.destination_id,
            duration_id=data.duration_id, budget_id=data.budget_id,
            travel_style_id=data.travel_style_id,
        )
        return self.repo.get_filtered_cruises(
            admin_id=admin_id,
            cruise_name=labels["cruise_name"],
            destination_name=labels["destination_name"],
            duration_name=labels["duration_name"],
            budget_name=labels["budget_name"],
            travel_style_name=labels["travel_style_name"],
        )

    def _validate_reference_ids(self, *, cruise_id, destination_id, duration_id, budget_id, travel_style_id):
        if not self.repo.cruise_master_exists(cruise_id):
            raise HTTPException(status_code=404, detail="Cruise master not found or inactive")
        if not self.repo.destination_exists(destination_id):
            raise HTTPException(status_code=400, detail="Destination not found or inactive")
        if not self.repo.duration_exists(duration_id):
            raise HTTPException(status_code=400, detail="Duration not found or inactive")
        if not self.repo.budget_exists(budget_id):
            raise HTTPException(status_code=400, detail="Budget not found")
        if not self.repo.travel_style_exists(travel_style_id):
            raise HTTPException(status_code=400, detail="Travel Style not found or inactive")

    def _ensure_not_duplicate(self, *, cruise_id, destination_id, duration_id, budget_id,
                               travel_style_id, admin_id, exclude_mapping_id=None):
        if self.repo.duplicate_exists(
            cruise_id=cruise_id, destination_id=destination_id, duration_id=duration_id,
            budget_id=budget_id, travel_style_id=travel_style_id, admin_id=admin_id,
            exclude_mapping_id=exclude_mapping_id,
        ):
            raise HTTPException(status_code=409, detail="Mapping already exists")
