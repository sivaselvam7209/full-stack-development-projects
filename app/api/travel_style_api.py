import os
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, UploadFile, File, HTTPException
from sqlalchemy.orm import Session
from starlette import status

from app.db.session import get_db
from app.schemas.travel_style import (
    TravelStyleCreate,
    TravelStyleUpdate,
    TravelStyleResponse,
    TravelStyleStatusUpdate,
)
from app.services.travel_style_service import TravelStyleService

ICON_UPLOAD_DIR = "uploads/travel_styles"
os.makedirs(ICON_UPLOAD_DIR, exist_ok=True)

router = APIRouter(prefix="/travel-styles", tags=["Travel Styles"])


@router.get("", response_model=List[TravelStyleResponse])
def get_all_travel_styles(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    is_active: Optional[bool] = Query(None),
    active_only: bool = Query(False),
    db: Session = Depends(get_db),
):
    service = TravelStyleService(db)
    if active_only:
        return service.get_active()
    return service.get_all(skip=skip, limit=limit, is_active=is_active)


@router.get("/{style_id}", response_model=TravelStyleResponse)
def get_travel_style(style_id: int, db: Session = Depends(get_db)):
    return TravelStyleService(db).get_by_id(style_id)


@router.post("", response_model=TravelStyleResponse, status_code=status.HTTP_201_CREATED)
def create_travel_style(data: TravelStyleCreate, db: Session = Depends(get_db)):
    return TravelStyleService(db).create(data)


@router.patch("/{style_id}", response_model=TravelStyleResponse)
def update_travel_style(style_id: int, data: TravelStyleUpdate, db: Session = Depends(get_db)):
    return TravelStyleService(db).update(style_id, data)


@router.put("/{style_id}", response_model=TravelStyleResponse)
def update_travel_style_put(style_id: int, data: TravelStyleUpdate, db: Session = Depends(get_db)):
    return TravelStyleService(db).update(style_id, data)


@router.delete("/{style_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_travel_style(style_id: int, db: Session = Depends(get_db)):
    TravelStyleService(db).delete(style_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/{style_id}/status", response_model=TravelStyleResponse)
def update_travel_style_status(
    style_id: int,
    data: TravelStyleStatusUpdate,
    db: Session = Depends(get_db),
):
    return TravelStyleService(db).toggle_status(style_id, data)


@router.post("/{style_id}/upload-icon", response_model=TravelStyleResponse)
async def upload_travel_style_icon(
    style_id: int,
    icon: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    allowed = {"image/jpeg", "image/png", "image/svg+xml", "image/webp", "image/gif"}
    if icon.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Only image files are allowed (jpeg, png, svg, webp, gif)")

    ext = os.path.splitext(icon.filename)[1] or ".png"
    filename = f"{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(ICON_UPLOAD_DIR, filename)

    contents = await icon.read()
    from app.services import storage
    storage.save(filepath, contents, icon.content_type)   # disk or S3

    icon_path = f"/uploads/travel_styles/{filename}"
    service = TravelStyleService(db)
    return service.update(style_id, TravelStyleUpdate(icon=icon_path))
