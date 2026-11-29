from fastapi import APIRouter, Depends, HTTPException

from sqlalchemy.orm import Session

from app.schemas.duration_schema import DurationCreate, DurationUpdate, DurationResponse
from app.services.duration_service import Durationservice
from app.repositories.duration_repositories import (

    get_all_durations,

    get_duration_by_id,

    create_duration,

    update_duration,

    delete_duration

)

from app.db.session import get_db   # same as your project

router = APIRouter(prefix="/durations", tags=["Durations"])

@router.get("", response_model=list[DurationResponse])

def get_durations(db: Session = Depends(get_db)):
    service=Durationservice(db)
    return service.get_all_durations()

@router.get("/{id}", response_model=DurationResponse)

def get_duration(id: int, db: Session = Depends(get_db)):
    service=Durationservice(db)
    return service.get_duration_by_id(id)
    # duration = get_duration_by_id(db, id)

    # if not duration:

    #     raise HTTPException(status_code=404, detail="Duration not found")

    # return duration

@router.post("", response_model=DurationResponse)

def create_new_duration(data: DurationCreate, db: Session = Depends(get_db)):
    service=Durationservice(db)
    return service.create_duration(data)

@router.put("/{id}", response_model=DurationResponse)

def update_existing_duration(id: int, data: DurationUpdate, db: Session = Depends(get_db)):
    service=Durationservice(db)
    return service.update_duration(id, data)

    # if not duration:

    #     raise HTTPException(status_code=404, detail="Duration not found")

    # return duration

@router.delete("/{id}")

def delete_existing_duration(id: int, db: Session = Depends(get_db)):
    service=Durationservice(db)
    return service.delete_duration(id)

    # if not duration:

    #     raise HTTPException(status_code=404, detail="Duration not found")

    # return {"message": "Deleted successfully"}

 