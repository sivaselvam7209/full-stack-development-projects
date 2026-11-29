from fastapi import APIRouter, Depends, HTTPException, status, File, UploadFile, Form
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import datetime
import os
 
from app.core.dependencies import get_db
from app.services.request_service import RequestService
from app.schemas.request import (
    AddCruiseRequestForm,
    UpdateCruiseRequestForm,
    DeleteCruiseRequestForm
)
 
router = APIRouter(prefix="/partner", tags=["partner Requests"])

UPLOAD_FOLDER = "uploads/cruise_images"
from app.services import storage  # noqa: E402  (uploads go to the disk or the S3 bucket)
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
 
# Allowed image types and max size
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_FILE_SIZE = 5 * 1024 * 1024  # 5MB
 
 
@router.post(
    "/{vendor_id}/requests/cruise/add",
    status_code=201,
    openapi_extra={
        "requestBody": {
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "name": {"type": "string"},
                            "description": {"type": "string"},
                            "destination": {"type": "string"},
                            "duration_days": {"type": "integer"},
                            "duration_nights": {"type": "integer"},
                            "base_price": {"type": "number"},
                            "departure_port": {"type": "string"},
                            "arrival_port": {"type": "string"},
                            "route_type": {"type": "string"},
                            "start_date": {"type": "string", "format": "date"},
                            "end_date": {"type": "string", "format": "date"},
                            "max_capacity": {"type": "integer", "nullable": True},
                            "currency": {"type": "string", "default": "EGP"},
                            "reason": {"type": "string"},
                            "images": {
                                "type": "array",
                                "items": {
                                    "type": "string",
                                    "format": "binary"
                                }
                            }
                        },
                        "required": [
                            "name", "description", "destination",
                            "duration_days", "duration_nights", "base_price",
                            "departure_port", "arrival_port", "route_type",
                            "start_date", "end_date", "reason", "images"
                        ]
                    }
                }
            }
        }
    }
)
async def request_add_cruise(
    vendor_id: int,
    name: str = Form(..., description="Cruise name"),
    description: str = Form(..., description="Cruise description"),
    destination: str = Form(..., description="Cruise destination"),
    duration_days: int = Form(..., description="Duration in days", ge=1),
    duration_nights: int = Form(..., description="Duration in nights", ge=1),
    base_price: float = Form(..., description="Base price", gt=0),
    departure_port: str = Form(..., description="Departure port"),
    arrival_port: str = Form(..., description="Arrival port"),
    route_type: str = Form(..., description="Route type (round/one-way)"),
    start_date: str = Form(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Form(..., description="End date (YYYY-MM-DD)"),
    max_capacity: Optional[int] = Form(None, description="Maximum capacity (optional)", ge=1),
    currency: str = Form("EGP", description="Currency (EGP, USD, EUR, GBP)"),
    reason: str = Form(..., description="Reason for adding cruise"),
    images: List[UploadFile] = File(..., description="Multiple images (max 5MB each, jpg/png/webp)"),
    db: Session = Depends(get_db)
):
    """
    Vendor requests to add a new cruise with images
 
    - **Upload multiple images** (max 5MB each)
    - Allowed types: jpg, png, webp
    - All fields required except max_capacity
    """
    # Validate that images were provided
    if not images or len(images) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one image is required"
        )
 
    # Validate date format and logic
    try:
        start = datetime.strptime(start_date, "%Y-%m-%d").date()
        end = datetime.strptime(end_date, "%Y-%m-%d").date()
 
        if end <= start:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="End date must be after start date"
            )
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Use YYYY-MM-DD"
        )
 
    saved_images = []
 
    # Validate and Save Images
    for image in images:
        if not image.filename:
            raise HTTPException(status_code=400, detail="One of the uploaded files has no filename")
 
        if image.content_type not in ALLOWED_IMAGE_TYPES:
            raise HTTPException(
                status_code=400,
                detail=f"{image.filename} is not a valid image. Allowed types: jpg, png, webp"
            )
 
        contents = await image.read()
        if len(contents) > MAX_FILE_SIZE:
            raise HTTPException(status_code=400, detail=f"{image.filename} exceeds 5MB limit")
 
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_filename = f"{timestamp}_{image.filename}"
        file_path = os.path.join(UPLOAD_FOLDER, safe_filename)
        storage.save(file_path, contents, image.content_type)   # disk or S3

        await image.seek(0)
        saved_images.append(file_path)
 
    # Prepare form data
    form_data = AddCruiseRequestForm(
        name=name,
        description=description,
        destination=destination,
        duration_days=duration_days,
        duration_nights=duration_nights,
        base_price=base_price,
        departure_port=departure_port,
        arrival_port=arrival_port,
        route_type=route_type,
        start_date=start_date,
        end_date=end_date,
        max_capacity=max_capacity,
        currency=currency,
        reason=reason
    )
 
    service = RequestService(db)
    return await service.request_add_cruise(
        vendor_id=vendor_id,
        form_data=form_data,
        images=saved_images
    )
@router.post(
    "/{vendor_id}/requests/cruise/{cruise_id}/update",
    status_code=201,
    openapi_extra={
        "requestBody": {
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "reason": {"type": "string"},
                            "name": {"type": "string", "nullable": True},
                            "description": {"type": "string", "nullable": True},
                            "destination": {"type": "string", "nullable": True},
                            "duration_days": {"type": "integer", "nullable": True},
                            "duration_nights": {"type": "integer", "nullable": True},
                            "base_price": {"type": "number", "nullable": True},
                            "departure_port": {"type": "string", "nullable": True},
                            "arrival_port": {"type": "string", "nullable": True},
                            "route_type": {"type": "string", "nullable": True},
                            "start_date": {"type": "string", "format": "date", "nullable": True},
                            "end_date": {"type": "string", "format": "date", "nullable": True},
                            "max_capacity": {"type": "integer", "nullable": True},
                            "images": {
                                "type": "array",
                                "items": {
                                    "type": "string",
                                    "format": "binary"
                                }
                            }
                        },
                        "required": ["reason"]
                    }
                }
            }
        }
    }
)
async def request_update_cruise(
    vendor_id: int,
    cruise_id: int,
    reason: str = Form(..., description="Reason for updating cruise"),
    name: Optional[str] = Form(None, description="Cruise name"),
    description: Optional[str] = Form(None, description="Cruise description"),
    destination: Optional[str] = Form(None, description="Cruise destination"),
    duration_days: Optional[int] = Form(None, description="Duration in days", ge=1),
    duration_nights: Optional[int] = Form(None, description="Duration in nights", ge=1),
    base_price: Optional[float] = Form(None, description="Base price", gt=0),
    departure_port: Optional[str] = Form(None, description="Departure port"),
    arrival_port: Optional[str] = Form(None, description="Arrival port"),
    route_type: Optional[str] = Form(None, description="Route type (round/one-way)"),
    start_date: Optional[str] = Form(None, description="Start date (YYYY-MM-DD)"),
    end_date: Optional[str] = Form(None, description="End date (YYYY-MM-DD)"),
    max_capacity: Optional[int] = Form(None, description="Maximum capacity (optional)", ge=1),
    images: List[UploadFile] = File(default=[], description="New images to add (max 5MB each)"),
    db: Session = Depends(get_db)
):
    """
    Vendor requests to update an existing cruise
    - Only provide fields that need to be updated
    - Can upload new images (they will be added to existing ones)
    """
    # Validate dates if provided
    if start_date:
        try:
            start = datetime.strptime(start_date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid start date format. Use YYYY-MM-DD"
            )
   
    if end_date:
        try:
            end = datetime.strptime(end_date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid end date format. Use YYYY-MM-DD"
            )
   
    # Validate both dates if provided
    if start_date and end_date:
        start = datetime.strptime(start_date, "%Y-%m-%d").date()
        end = datetime.strptime(end_date, "%Y-%m-%d").date()
        if end <= start:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="End date must be after start date"
            )
 
    saved_images = []
 
    # Validate and Save New Images if provided
    if images:
        for image in images:
            if not image.filename:
                continue  # Skip empty files
               
            # Validate image type
            if image.content_type not in ALLOWED_IMAGE_TYPES:
                raise HTTPException(
                    status_code=400,
                    detail=f"{image.filename} is not a valid image. Allowed types: jpg, png, webp"
                )
 
            # Validate size (5MB)
            contents = await image.read()
            if len(contents) > MAX_FILE_SIZE:
                raise HTTPException(
                    status_code=400,
                    detail=f"{image.filename} exceeds 5MB limit"
                )
 
            # Generate unique filename
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            safe_filename = f"{timestamp}_{image.filename}"
            file_path = os.path.join(UPLOAD_FOLDER, safe_filename)

            # Save the file (disk or S3)
            storage.save(file_path, contents, image.content_type)

            # Reset file position
            await image.seek(0)

            saved_images.append(file_path)
 
    # Create form data object
    form_data = UpdateCruiseRequestForm(
        cruise_id=cruise_id,
        reason=reason,
        name=name,
        description=description,
        destination=destination,
        duration_days=duration_days,
        duration_nights=duration_nights,
        base_price=base_price,
        departure_port=departure_port,
        arrival_port=arrival_port,
        route_type=route_type,
        start_date=start_date,
        end_date=end_date,
        max_capacity=max_capacity
    )
 
    service = RequestService(db)
    return await service.request_update_cruise(
        vendor_id=vendor_id,
        cruise_id=cruise_id,
        form_data=form_data,
        new_images=saved_images
    )
 
 
@router.post("/{vendor_id}/requests/cruise/{cruise_id}/delete", status_code=201)
async def request_delete_cruise(
    vendor_id: int,
    cruise_id: int,
    reason: str = Form(..., description="Reason for deletion"),
    db: Session = Depends(get_db)
):
    """
    Vendor requests to delete a cruise
    - Provide reason for deletion
    """
    service = RequestService(db)
    return await service.request_delete_cruise(
        vendor_id=vendor_id,
        cruise_id=cruise_id,
        reason=reason
    )
 
 
@router.get("/{vendor_id}/requests", status_code=200)
async def get_vendor_requests(
    vendor_id: int,
    db: Session = Depends(get_db)
):
    """
    Get all requests made by this vendor
    """
    service = RequestService(db)
    return await service.get_vendor_requests(vendor_id)
 
 
@router.get("/{vendor_id}/requests/{request_id}", status_code=200)
async def get_vendor_request_detail(
    vendor_id: int,
    request_id: int,
    db: Session = Depends(get_db)
):
    """
    Get detailed information about a specific request
    """
    service = RequestService(db)
    return await service.get_vendor_request_detail(request_id, vendor_id)