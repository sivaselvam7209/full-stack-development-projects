from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.services.discount_service import DiscountService
from app.schemas.discount_schemas import CreateDiscount, UpdateDiscount

router = APIRouter(prefix="/discount", tags=["Discount"])


@router.post("/create_discount")
def create_discount(payload: CreateDiscount, db: Session = Depends(get_db)):
    svc = DiscountService(db)
    obj = svc.create(payload)
    return {"message": "Discount created", "id": obj.id}


@router.get("/get_all")
def get_all_discounts(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    from app.models.discount import Discount
    from app.models.cruise import Cruise

    rows = (
        db.query(Discount)
        .join(Cruise, Cruise.id == Discount.cruise_id)
        .filter(Cruise.is_deleted != True)
        .order_by(Cruise.cruiseName)
        .offset(skip)
        .limit(limit)
        .all()
    )

    result = []
    for r in rows:
        cruise_name   = r.cruise.cruiseName if r.cruise else None
        cruise_status = r.cruise.Status.value if r.cruise and r.cruise.Status else "active"
        result.append({
            "id":              r.id,
            "cruise_id":       r.cruise_id,
            "cruise_name":     cruise_name,
            "cruise_status":   cruise_status,
            "discount":        r.discount,
            "discount_amount": getattr(r, "discount_amount", None) or 0.0,
            "status":          r.status or "inactive",
            "start_date":      str(r.start_date) if r.start_date else None,
            "end_date":        str(r.end_date)   if r.end_date   else None,
            "base_price":      float(r.cruise.base_price) if r.cruise and r.cruise.base_price else None,
            "ship_name":       r.cruise.shipName  if r.cruise else "",
            "cruise_port":     r.cruise.cruisePort if r.cruise else "",
        })
    return result


@router.get("/get/{discount_id}")
def get_discount(discount_id: int, db: Session = Depends(get_db)):
    svc = DiscountService(db)
    obj = svc.get_by_id(discount_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Discount not found")
    cruise_name = obj.cruise.cruiseName if obj.cruise else None
    return {
        "id":          obj.id,
        "cruise_id":   obj.cruise_id,
        "cruise_name": cruise_name,
        "discount":    obj.discount,
        "status":      obj.status or "inactive",
        "start_date":  str(obj.start_date) if obj.start_date else None,
        "end_date":    str(obj.end_date)   if obj.end_date   else None,
    }


@router.patch("/update_discount/{discount_id}")
def update_discount(
    discount_id: int,
    payload: UpdateDiscount,
    db: Session = Depends(get_db),
):
    svc = DiscountService(db)
    obj = svc.update(discount_id, payload)
    if not obj:
        raise HTTPException(status_code=404, detail="Discount not found")
    return {"message": "Discount updated", "id": obj.id}


@router.delete("/delete/{discount_id}")
def delete_discount(discount_id: int, db: Session = Depends(get_db)):
    svc = DiscountService(db)
    obj = svc.delete(discount_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Discount not found")
    return {"message": "Discount deleted"}
