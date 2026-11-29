"""
A cruise's star rating as travelers gave it: the average overall rating of
its reviews in the ratings table, and how many there are. Reviews an admin
rejected don't count (the same rule as the landing page's average rating).
A cruise nobody has rated yet has no rating — never a made-up one.
"""
from typing import Dict, Iterable, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.rating import Rating, RatingStatusEnum

NO_RATING: Tuple[Optional[float], int] = (None, 0)


def rating_stats(db: Session, cruise_ids: Iterable[int]) -> Dict[int, Tuple[float, int]]:
    """{cruise_id: (average 0–5 to one decimal, number of reviews)} for the rated ones."""
    ids = {i for i in cruise_ids if i is not None}
    if not ids or db is None:
        return {}
    rows = (
        db.query(Rating.cruise_id, func.avg(Rating.overall_rating), func.count(Rating.id))
        .filter(Rating.cruise_id.in_(ids), Rating.status != RatingStatusEnum.REJECTED)
        .group_by(Rating.cruise_id)
        .all()
    )
    return {cid: (round(float(avg), 1), int(n)) for cid, avg, n in rows if avg is not None}


def cruise_rating(db: Session, cruise_id: int) -> Tuple[Optional[float], int]:
    """(average, review count) for one cruise, or (None, 0) when it has no reviews."""
    return rating_stats(db, [cruise_id]).get(cruise_id, NO_RATING)
