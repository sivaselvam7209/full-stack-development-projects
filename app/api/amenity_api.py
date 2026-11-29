from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import get_current_user

from app.schemas.amenity import (
    AmenityCreate,
    AmenityResponse,
    AmenityListResponse
)

from app.services.amenity_service import (
    create_amenity,
    get_all_amenities,
    get_active_amenities,
    get_amenity_by_id,
    update_amenity,
    delete_amenity
)


router = APIRouter(
    prefix="/amenities",
    tags=["Amenities"]
)


@router.post(
    "",
    response_model=AmenityResponse
)
def create_amenity_api(
    amenity_data: AmenityCreate,
    db: Session = Depends(get_db),
    check_user=Depends(get_current_user)
):
    role = getattr(check_user.role, "value", check_user.role)
    if str(role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can create an amenity")
    return create_amenity(db, amenity_data)


@router.get(
    "",
    response_model=AmenityListResponse
)
def get_all_amenities_api(
    db: Session = Depends(get_db)
):
    amenities = get_all_amenities(db)

    return {
        "amenities": amenities
    }


@router.get(
    "/active",
    response_model=AmenityListResponse
)
def get_active_amenities_api(
    db: Session = Depends(get_db)
):
    amenities = get_active_amenities(db)

    return {
        "amenities": amenities
    }


@router.get(
    "/{amenity_id}",
    response_model=AmenityResponse
)
def get_amenity_api(
    amenity_id: int,
    db: Session = Depends(get_db)
):
    amenity = get_amenity_by_id(db, amenity_id)

    if not amenity:
        raise HTTPException(
            status_code=404,
            detail="Amenity not found"
        )

    return amenity


@router.put(
    "/{amenity_id}",
    response_model=AmenityResponse
)
def update_amenity_api(
    amenity_id: int,
    amenity_data: AmenityCreate,
    db: Session = Depends(get_db),
    check_user=Depends(get_current_user)
):
    role = getattr(check_user.role, "value", check_user.role)
    if str(role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can update an amenity")

    amenity = update_amenity(db, amenity_id, amenity_data)

    if not amenity:
        raise HTTPException(
            status_code=404,
            detail="Amenity not found"
        )

    return amenity


@router.delete(
    "/{amenity_id}"
)
def delete_amenity_api(
    amenity_id: int,
    db: Session = Depends(get_db),
    check_user=Depends(get_current_user)
):
    role = getattr(check_user.role, "value", check_user.role)
    if str(role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can delete an amenity")

    result = delete_amenity(db, amenity_id)

    if not result:
        raise HTTPException(
            status_code=404,
            detail="Amenity not found"
        )

    return {
        "message": "Amenity deleted successfully"
    }
