from sqlalchemy.orm import Session
from app.models.duration import Duration
from app.utils.ar_translate import translate_to_arabic
def get_all_durations(db: Session):
    return db.query(Duration).all()
def get_duration_by_id(db: Session, duration_id: int):
    return db.query(Duration).filter(Duration.id == duration_id).first()
def create_duration(db: Session, data):
    duration = Duration(**data.dict())
    duration.category_name_ar = translate_to_arabic(duration.category_name)
    db.add(duration)
    db.commit()
    db.refresh(duration)
    return duration
def update_duration(db: Session, duration_id: int, data):
    duration = get_duration_by_id(db, duration_id)
    if not duration:
        return None
    for key, value in data.dict().items():
        setattr(duration, key, value)
    if "category_name" in data.dict():
        ar = translate_to_arabic(duration.category_name)
        if ar:
            duration.category_name_ar = ar
    db.commit()
    db.refresh(duration)
    return duration
def delete_duration(db: Session, duration_id: int):
    duration = get_duration_by_id(db, duration_id)
    if not duration:
        return None
    db.delete(duration)
    db.commit()
    return duration