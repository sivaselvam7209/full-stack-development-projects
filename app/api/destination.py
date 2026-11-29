from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import List

from starlette import status
from app.db.session import get_db
from app.services.destination_service import DestinationService
from app.schemas.destination import DestinationCreate, DestinationUpdate, DestinationInDB
 
router = APIRouter(prefix="/destinations", tags=["destinations"])
 
@router.get("/", response_model=List[DestinationInDB])
def get_all_destinations(db: Session = Depends(get_db)):
    service = DestinationService(db)
    return service.get_all()
 
@router.get("/{destination_id}", response_model=DestinationInDB)
def get_destination_by_id(
    destination_id: int,
    db: Session = Depends(get_db)
):
    service = DestinationService(db)
    return service.get_by_id(destination_id)
 
@router.post("/", response_model=DestinationInDB, status_code=status.HTTP_201_CREATED)
def create_destination(
    destination: DestinationCreate,
    db: Session = Depends(get_db)
):
    service = DestinationService(db)
    return service.create(destination)
 
@router.put("/{destination_id}", status_code=status.HTTP_200_OK)
def update_destination(
    destination_id: int,
    destination_update: DestinationUpdate,
    db: Session = Depends(get_db)
):
    service = DestinationService(db)
    updated_destination = service.update(destination_id, destination_update)
    return {
        "message": "Destination updated successfully",
        "data": updated_destination
    }
 
@router.delete("/{destination_id}", status_code=status.HTTP_200_OK)
def delete_destination(
    destination_id: int,
    db: Session = Depends(get_db)
):
    service = DestinationService(db)
    service.delete(destination_id)
    return {
        "message": "Destination deleted successfully",
        "id": destination_id
    }