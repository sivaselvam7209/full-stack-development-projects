from sqlalchemy.orm import Session

from app.models.amenity import Amenity
from app.schemas.amenity import AmenityCreate


def create_amenity(db: Session, amenity_data: AmenityCreate):
    amenity = Amenity(**amenity_data.model_dump())
    db.add(amenity)
    db.commit()
    db.refresh(amenity)
    return amenity


def get_all_amenities(db: Session):
    return db.query(Amenity).order_by(Amenity.id.asc()).all()


def get_active_amenities(db: Session):
    return (
        db.query(Amenity)
        .filter(Amenity.is_active == True)
        .order_by(Amenity.name.asc())
        .all()
    )


def get_amenity_by_id(db: Session, amenity_id: int):
    return db.query(Amenity).filter(Amenity.id == amenity_id).first()


def update_amenity(db: Session, amenity_id: int, amenity_data: AmenityCreate):
    amenity = db.query(Amenity).filter(Amenity.id == amenity_id).first()
    if not amenity:
        return None

    for field, value in amenity_data.model_dump().items():
        setattr(amenity, field, value)

    db.commit()
    db.refresh(amenity)
    return amenity


def delete_amenity(db: Session, amenity_id: int):
    amenity = db.query(Amenity).filter(Amenity.id == amenity_id).first()
    if not amenity:
        return None

    db.delete(amenity)
    db.commit()
    return True
