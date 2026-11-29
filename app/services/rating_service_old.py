from sqlalchemy.orm import Session
from sqlalchemy import func
from fastapi import HTTPException
from app.models.rating import Rating, RatingStatusEnum
from app.models.booking import Booking
from app.models.cruise import Cruise
from app.schemas.rating import RatingCreate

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
            status=RatingStatusEnum.PENDING
        )
        self.db.add(rating)
        self.db.commit()
        self.db.refresh(rating)
        return rating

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

    def _format_rating_response(self, rating: Rating):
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
            "likes_feedback": rating.likes_feedback,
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

    def get_user_rating_for_booking(self, booking_reference: str, user_id: int):
        rating = (
            self.db.query(Rating)
            .join(Booking, Rating.booking_id == Booking.id)
            .filter(Booking.booking_reference == booking_reference, Rating.user_id == user_id)
            .first()
        )
        if not rating:
            raise HTTPException(status_code=404, detail="Rating not found")
        return self._format_rating_response(rating)

    def get_partner_ratings(self, partner_id: int):
        # Find cruises for partner
        cruises = self.db.query(Cruise).filter(Cruise.partner_id == partner_id).all()
        cruise_ids = [c.id for c in cruises]

        query = self.db.query(Rating).filter(Rating.cruise_id.in_(cruise_ids))

        stats = self._get_summary_and_distribution(query)
        recent_reviews = query.order_by(Rating.created_at.desc()).limit(20).all()

        stats["recent_reviews"] = [self._format_rating_response(r) for r in recent_reviews]
        return stats

    def get_admin_ratings(self):
        query = self.db.query(Rating)

        stats = self._get_summary_and_distribution(query)
        recent_reviews = query.order_by(Rating.created_at.desc()).limit(50).all()

        stats["recent_reviews"] = [self._format_rating_response(r) for r in recent_reviews]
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
