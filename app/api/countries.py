from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from app.db.session import get_db
from app.models.country_list import CountryList

router = APIRouter(prefix="/countries", tags=["countries"])


@router.get("")
def get_countries(db: Session = Depends(get_db)):
    countries = db.query(CountryList).order_by(CountryList.name).all()
    return [c.name for c in countries]


class CountryAdd(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)


@router.post("")
def add_country(data: CountryAdd, db: Session = Depends(get_db)):
    name = data.name.strip().title()
    existing = db.query(CountryList).filter(CountryList.name == name).first()
    if existing:
        return {"message": "Already exists", "name": name}
    db.add(CountryList(name=name, is_custom=True))
    db.commit()
    return {"message": "Added", "name": name}
