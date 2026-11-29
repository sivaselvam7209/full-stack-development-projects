from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.services.cabin_service import CabinService
from app.schemas.cabin import CabinCreate, CabinUpdate

router = APIRouter(prefix="/cabins", tags=["Cabins"])


@router.post("")
def create_cabin(payload: CabinCreate, request: Request, db: Session = Depends(get_db)):
    user_role = request.session.get("role", "")
    if str(user_role).lower() not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Not authorized")
    svc = CabinService(db)
    obj = svc.create(payload)
    return {"message": "Cabin created", "id": obj.id}


@router.get("/by-cruise/{cruise_id}")
def get_cabins_by_cruise(cruise_id: int, db: Session = Depends(get_db)):
    from app.services.cruise_form_service import cabin_amenities, cabin_view_locations, is_active_cabin, normalize_view_type
    from app.services.inventory_service import InventoryService

    svc = CabinService(db)
    cabins = [c for c in svc.get_by_cruise(cruise_id) if is_active_cabin(c)]
    seats = InventoryService(db).cabin_type_seats(cruise_id)
    return [
        {
            "id": c.id,
            "cabin_type": c.cabin_type,
            "price": c.price,
            # Amenities picked in the listing form; falls back to the legacy text column
            "inclusions": ", ".join(cabin_amenities(c)) or c.inclusions,
            "view_type": c.view_type or normalize_view_type(None, c.cabin_type),
            "deck": c.deck.name if c.deck else None,
            "description": (c.description or "").strip() or None,
            "view_locations": cabin_view_locations(c),
            "total": seats[c.id]["total"] if c.id in seats else None,
            "available": seats[c.id]["available"] if c.id in seats else None,
        }
        for c in sorted(cabins, key=lambda x: x.id)
    ]


@router.patch("/{cabin_id}")
def update_cabin(cabin_id: int, payload: CabinUpdate, request: Request, db: Session = Depends(get_db)):
    user_role = request.session.get("role", "")
    if str(user_role).lower() not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Not authorized")
    svc = CabinService(db)
    obj = svc.update(cabin_id, payload)
    if not obj:
        raise HTTPException(status_code=404, detail="Cabin not found")
    return {"message": "Cabin updated"}


@router.delete("/{cabin_id}")
def delete_cabin(cabin_id: int, request: Request, db: Session = Depends(get_db)):
    user_role = request.session.get("role", "")
    if str(user_role).lower() not in ("admin", "partner"):
        raise HTTPException(status_code=403, detail="Not authorized")
    svc = CabinService(db)
    svc.delete(cabin_id)
    return {"message": "Cabin deleted"}
