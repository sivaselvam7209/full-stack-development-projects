"""
Cruise_mapping_table.py
Temporary public endpoint — reflects cruise_mappings DB table to frontend.
No authentication required (testing/debug purpose only).
GET  /cruise-mapping-table        — list all rows
DELETE /cruise-mapping-table/{id} — delete a row
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter(prefix="/cruise-mapping-table", tags=["Cruise Mapping Table (Debug)"])


class CruiseMappingRow(BaseModel):
    id:           int
    cruise:       str
    destination:  str
    duration:     str
    budget:       str
    travel_style: str
    is_active:    bool


class SetActiveRequest(BaseModel):
    is_active: bool


@router.get("", response_model=List[CruiseMappingRow])
def get_cruise_mapping_table(db: Session = Depends(get_db)):
    """
    Returns all rows from cruise_mappings table.
    Read-only, no auth — for testing/debug only.
    """
    from app.models.cruise_mapping import CruiseMapping

    rows = db.query(CruiseMapping).order_by(CruiseMapping.id).all()
    return [
        CruiseMappingRow(
            id=r.id,
            cruise=r.cruise_name       or f"cruise_id:{r.cruise_id}",
            destination=r.destination_name  or f"dest_id:{r.destination_id}",
            duration=r.duration_name   or f"dur_id:{r.duration_id}",
            budget=r.budget_name       or f"budget_id:{r.budget_id}",
            travel_style=r.travel_style_name or f"ts_id:{r.travel_style_id}",
            is_active=bool(r.is_active),
        )
        for r in rows
    ]


@router.patch("/{mapping_id}/status")
def set_cruise_mapping_status(mapping_id: int, payload: SetActiveRequest, db: Session = Depends(get_db)):
    """
    Manually set a mapping's active/inactive flag — lets an admin override the
    automatic status the startup STP sync assigns (which follows the linked
    cruise's own active state). No auth required — for testing/debug only,
    matching the rest of this router.
    """
    from app.models.cruise_mapping import CruiseMapping

    row = db.query(CruiseMapping).filter(CruiseMapping.id == mapping_id).first()
    if not row:
        raise HTTPException(status_code=404, detail=f"Mapping {mapping_id} not found")
    row.is_active = payload.is_active
    db.commit()
    return {"message": f"Mapping {mapping_id} set to {'active' if payload.is_active else 'inactive'}"}


@router.delete("/{mapping_id}")
def delete_cruise_mapping(mapping_id: int, db: Session = Depends(get_db)):
    """
    Delete a cruise_mapping row by ID.
    No auth required — for testing/debug only.
    """
    from app.models.cruise_mapping import CruiseMapping

    row = db.query(CruiseMapping).filter(CruiseMapping.id == mapping_id).first()
    if not row:
        raise HTTPException(status_code=404, detail=f"Mapping {mapping_id} not found")
    db.delete(row)
    db.commit()
    return {"message": f"Mapping {mapping_id} deleted"}
