from functools import lru_cache
import re

from sqlalchemy.orm import Session
from sqlalchemy import func
from fastapi import HTTPException
from app.models.rating import Rating, RatingStatusEnum
from app.models.booking import Booking
from app.models.cruise import Cruise
from app.schemas.rating import RatingCreate
from app.utils.arabic_translator import (
    is_arabic,
    translate_to_arabic,
    translate_to_english,
)


TRANSLATION_UNAVAILABLE = "Translation temporarily unavailable."


def _is_obviously_incomplete_translation(source: str, translated: str):
    """Reject fragments while allowing normal cross-language compression."""
    source = (source or "").strip()
    translated = (translated or "").strip()
    if not source or not translated:
        return True

    if len(source) >= 80 and len(translated) < max(20, len(source) // 4):
        return True

    source_words = len(re.findall(r"\S+", source))
    translated_words = len(re.findall(r"\S+", translated))
    return source_words >= 20 and translated_words < max(4, source_words // 4)


@lru_cache(maxsize=512)
def _cached_english_feedback(feedback: str):
    """Translate Arabic feedback and cache only a successful English result."""
    try:
        translated = translate_to_english(feedback)
    except Exception:
        raise ValueError("review translation failed") from None
    if (
        not translated
        or translated.strip() == TRANSLATION_UNAVAILABLE
        or is_arabic(translated)
        or _is_obviously_incomplete_translation(feedback, translated)
    ):
        raise ValueError("review translation failed")
    return translated


def _english_feedback_for_dashboard(feedback: str):
    """Return dashboard-safe English without changing the stored review.

    English feedback bypasses translation. Failed Arabic translations return a
    fallback for this response only; because exceptions are not cached by
    ``lru_cache``, the next admin or partner retrieval retries the providers.
    """
    if not feedback or not feedback.strip():
        return feedback
    if not is_arabic(feedback):
        return feedback
    try:
        return _cached_english_feedback(feedback)
    except ValueError:
        return TRANSLATION_UNAVAILABLE


@lru_cache(maxsize=512)
def _cached_arabic_feedback(feedback: str):
    """Translate review feedback and cache only a successful Arabic result."""
    try:
        translated = translate_to_arabic(
            feedback,
            force=True,
            transliterate_on_failure=False,
            use_term_fallback=False,
        )
    except Exception:
        raise ValueError("review translation failed") from None
    if (
        not translated
        or translated.strip() == feedback.strip()
        or not is_arabic(translated)
        or _is_obviously_incomplete_translation(feedback, translated)
    ):
        raise ValueError("review translation failed")
    return translated


def _feedback_for_traveler(feedback: str, language: str):
    """Translate feedback for one traveler response without changing storage."""
    if not feedback or not feedback.strip():
        return feedback

    language = (language or "").lower()
    try:
        if language.startswith("en") and is_arabic(feedback):
            return _cached_english_feedback(feedback)
        if language.startswith("ar") and re.search(r"[A-Za-z]", feedback):
            return _cached_arabic_feedback(feedback)
    except ValueError:
        # Traveler retrieval remains available and a later request retries.
        return feedback
    return feedback


class RatingService:
    def __init__(self, db: Session):
        self.db = db

    def create_rating(self, user_id: int, rating_data: RatingCreate, user_email: str = None):
        booking = self.db.query(Booking).filter(Booking.booking_reference == rating_data.booking_reference).first()
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")

        # The traveler's own booking — or one made with their e-mail before it
        # was linked to the account (My Bookings lists both)
        email = (user_email or "").strip().lower()
        same_email = bool(email) and (booking.traveler_email or "").strip().lower() == email
        if booking.user_id != user_id and not same_email:
            raise HTTPException(status_code=403, detail="Not authorized to rate this booking")
        if booking.user_id is None:
            booking.user_id = user_id

        from app.utils.trip_dates import trip_completed
        if not trip_completed(booking):
            raise HTTPException(status_code=400, detail="This trip has not been completed yet")
        if (booking.booking_status or "").lower() not in ("confirmed", "completed"):
            raise HTTPException(status_code=400, detail="Only completed, paid bookings can be rated")

        existing_rating = self.db.query(Rating).filter(Rating.booking_id == booking.id).first()
        if existing_rating:
            raise HTTPException(status_code=400, detail="Booking already rated")

        rating = Rating(
            booking_id=booking.id,
            cruise_id=booking.cruise_id,
            user_id=user_id,
            overall_rating=rating_data.overall_rating,
            experience_rating=rating_data.experience_rating,
            cabin_rating=rating_data.cabin_rating,
            food_rating=rating_data.food_rating,
            crew_rating=rating_data.crew_rating,
            cleanliness_rating=rating_data.cleanliness_rating,
            likes_feedback=rating_data.likes_feedback,
            recommend_cruise=rating_data.recommend_cruise,
            status=RatingStatusEnum.PUBLISHED   # published straight away — no admin approval
        )
        self.db.add(rating)
        self.db.commit()
        self.db.refresh(rating)
        self._update_cruise_rating(rating.cruise_id)
        # Live refresh of the admin Ratings & Reviews page (never blocks the submit)
        try:
            from app.core.notification_ws import manager
            manager.broadcast_sync({"type": "rating_created", "id": rating.id, "partner_id": None})
        except Exception:
            pass
        return rating

    def publish_pending(self) -> int:
        """Publish reviews left waiting from when an admin approved them (startup, once)."""
        pending = self.db.query(Rating).filter(Rating.status == RatingStatusEnum.PENDING).all()
        for rating in pending:
            rating.status = RatingStatusEnum.PUBLISHED
        self.db.commit()
        for cruise_id in {r.cruise_id for r in pending}:
            self._update_cruise_rating(cruise_id)
        return len(pending)

    def _get_summary_and_distribution(self, query):
        total_reviews = query.count()
        summary_rows = query.with_entities(Rating.overall_rating).subquery()
        average = self.db.query(func.avg(summary_rows.c.overall_rating)).scalar() or 0.0

        five_star = query.filter(Rating.overall_rating == 5).count()
        four_star = query.filter(Rating.overall_rating == 4).count()
        three_star = query.filter(Rating.overall_rating == 3).count()
        two_star = query.filter(Rating.overall_rating == 2).count()
        one_star = query.filter(Rating.overall_rating == 1).count()

        pending_reviews = query.filter(Rating.status == RatingStatusEnum.PENDING).count()

        return {
            "summary": {
                "total_reviews": total_reviews,
                "average_rating": round(average, 1),
                "five_star_reviews": five_star,
                "pending_reviews": pending_reviews
            },
            "distribution": {
                "five_star": five_star,
                "four_star": four_star,
                "three_star": three_star,
                "two_star": two_star,
                "one_star": one_star
            }
        }

    def _format_rating_response(
        self,
        rating: Rating,
        english_feedback: bool = False,
        traveler_language: str = None,
    ):
        feedback = rating.likes_feedback
        if english_feedback:
            feedback = _english_feedback_for_dashboard(feedback)
        elif traveler_language:
            feedback = _feedback_for_traveler(feedback, traveler_language)
        res = {
            "id": rating.id,
            "booking_id": rating.booking_id,
            "cruise_id": rating.cruise_id,
            "user_id": rating.user_id,
            "overall_rating": rating.overall_rating,
            "experience_rating": rating.experience_rating,
            "cabin_rating": rating.cabin_rating,
            "food_rating": rating.food_rating,
            "crew_rating": rating.crew_rating,
            "cleanliness_rating": rating.cleanliness_rating,
            "likes_feedback": feedback,
            "recommend_cruise": rating.recommend_cruise,
            "status": rating.status,
            "created_at": rating.created_at,
            "traveler_name": rating.booking.traveler_name if rating.booking else None,
            "cruise_name": rating.cruise.cruiseName if rating.cruise else None,
            "booking_reference": rating.booking.booking_reference if rating.booking else None,
            "departure_date": rating.booking.departure_date if rating.booking else None,
            "partner_name": rating.cruise.partner.full_name if rating.cruise and rating.cruise.partner else None,
            "cruise_image": (
                next((img.image_url for img in rating.cruise.images if img.is_primary), rating.cruise.images[0].image_url)
                if rating.cruise and rating.cruise.images else None
            ),
        }
        return res

    def get_rating_by_id(self, rating_id: int):
        rating = self.db.query(Rating).filter(Rating.id == rating_id).first()
        if not rating:
            raise HTTPException(status_code=404, detail="Rating not found")
        return self._format_rating_response(rating)

    def get_user_rating_for_booking(
        self,
        booking_reference: str,
        user_id: int,
        language: str = None,
    ):
        rating = (
            self.db.query(Rating)
            .join(Booking, Rating.booking_id == Booking.id)
            .filter(Booking.booking_reference == booking_reference, Rating.user_id == user_id)
            .first()
        )
        if not rating:
            raise HTTPException(status_code=404, detail="Rating not found")
        return self._format_rating_response(rating, traveler_language=language)

    def get_partner_ratings(self, partner_id: int):
        # Find cruises for partner
        cruises = self.db.query(Cruise).filter(Cruise.partner_id == partner_id).all()
        cruise_ids = [c.id for c in cruises]

        query = self.db.query(Rating).filter(Rating.cruise_id.in_(cruise_ids))

        stats = self._get_summary_and_distribution(query)
        recent_reviews = query.order_by(Rating.created_at.desc()).limit(20).all()

        stats["recent_reviews"] = [self._format_rating_response(r, english_feedback=True) for r in recent_reviews]
        return stats

    def get_admin_ratings(self, until=None):
        query = self.db.query(Rating)
        # Admin date filter: only reviews created before `until` (exclusive)
        if until is not None:
            query = query.filter(Rating.created_at < until)

        stats = self._get_summary_and_distribution(query)
        recent_reviews = query.order_by(Rating.created_at.desc()).limit(50).all()

        stats["recent_reviews"] = [self._format_rating_response(r, english_feedback=True) for r in recent_reviews]
        return stats

    def update_status(self, rating_id: int, status: str):
        rating = self.db.query(Rating).filter(Rating.id == rating_id).first()
        if not rating:
            raise HTTPException(status_code=404, detail="Rating not found")

        try:
            enum_status = RatingStatusEnum(status)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid status")

        rating.status = enum_status
        self.db.commit()
        self.db.refresh(rating)

        self._update_cruise_rating(rating.cruise_id)

        return self._format_rating_response(rating)

    def _update_cruise_rating(self, cruise_id: int):
        avg = self.db.query(func.avg(Rating.overall_rating)).filter(
            Rating.cruise_id == cruise_id,
            Rating.status == RatingStatusEnum.PUBLISHED
        ).scalar()

        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id).first()
        if cruise:
            cruise.rating = float(avg) if avg is not None else None
            self.db.commit()
