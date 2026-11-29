from fastapi import HTTPException, status, UploadFile
from sqlalchemy.orm import Session
from app.repositories.base_repository import BaseRepository
from app.models.duration import Duration
from app.utils.ar_translate import translate_to_arabic


def _cascade_mappings_inactive(db: Session, duration_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.duration_id == duration_id, CruiseMapping.is_active == True
    ).all():
        m.is_active = False


def _cascade_mappings_reactivate(db: Session, duration_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.duration_id == duration_id, CruiseMapping.is_active == False
    ).all():
        m.is_active = True


def _cascade_mappings_delete(db: Session, duration_id: int) -> None:
    from app.models.cruise_mapping import CruiseMapping
    for m in db.query(CruiseMapping).filter(
        CruiseMapping.duration_id == duration_id
    ).all():
        db.delete(m)
class Durationservice:
      def __init__(self, db: Session):
        self.db = db
        # self.repo = DestinationRepository(db)
        self.base=BaseRepository(Duration,db)
        
      def get_all_durations(self):
          return self.db.query(Duration).filter(
              (Duration.is_deleted == False) | (Duration.is_deleted == None)
          ).all()
      
      def get_duration_by_id(self,durations_id:int):
          durations_id=self.base.get(durations_id)
          if not durations_id:
              raise HTTPException(status_code=400,detail="duration id not found")
          return durations_id
      def create_duration(self, data):
          # Check uniqueness only among active durations
          active = self.db.query(Duration).filter(
              Duration.category_name == data.category_name,
              Duration.is_active == True,
          ).first()
          if active:
              raise HTTPException(status_code=409, detail=f"Duration '{data.category_name}' already exists")
          # Reactivate if inactive/deleted record with same name exists
          inactive = self.db.query(Duration).filter(
              Duration.category_name == data.category_name,
              Duration.is_active == False,
          ).first()
          if inactive:
              inactive.is_active  = True
              inactive.is_deleted = False
              inactive.min_nights = data.min_nights
              inactive.max_nights = data.max_nights
              if not inactive.category_name_ar:
                  inactive.category_name_ar = translate_to_arabic(data.category_name)
              self.db.commit()
              self.db.refresh(inactive)
              return inactive
          create = self.base.create(**data.dict())
          if not create:
              raise HTTPException(status_code=400, detail="duration not created")
          # Auto-translate category name to Arabic
          ar = translate_to_arabic(data.category_name)
          if ar:
              create.category_name_ar = ar
              self.db.commit()
              self.db.refresh(create)
          return create
      def update_duration(self,update_id:int,data):
          durations_id=self.base.get(update_id)
          if not durations_id:
              raise HTTPException(status_code=400,detail="duration Update id not found")
          updated = self.base.update(update_id,**data.dict())
          # Re-translate if name changed
          if data.category_name and updated:
              ar = translate_to_arabic(data.category_name)
              if ar:
                  updated.category_name_ar = ar
                  self.db.commit()
                  self.db.refresh(updated)
          # Cascade active/inactive state to related cruise_mappings
          if hasattr(data, "is_active") and data.is_active is False:
              _cascade_mappings_inactive(self.db, update_id)
              self.db.commit()
          elif hasattr(data, "is_active") and data.is_active is True:
              _cascade_mappings_reactivate(self.db, update_id)
              self.db.commit()
          return updated

      def delete_duration(self, delete_id: int):
          duration = self.db.query(Duration).filter(Duration.id == delete_id).first()
          if not duration:
              raise HTTPException(status_code=400, detail="duration delete id not found")
          duration.is_deleted = True
          duration.is_active = False
          # Cascade: delete all cruise_mappings that used this duration
          _cascade_mappings_delete(self.db, delete_id)
          self.db.commit()
          return {"message": "deleted successfully"}