import uuid
from datetime import date
from typing import Optional
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.models.trip_planner_session import TripPlannerSession
from app.models.cruise import Cruise, CruiseStatusEnum
from app.models.cruise_master import CruiseMaster
from app.models.destination import Destination
from app.models.duration import Duration
from app.models.budget_category import BudgetCategory
from app.models.travel_style import TravelStyle

from app.schemas.trip_planner import (
    TripPlannerSessionCreate,
    TripPlannerSessionResponse,
    Step1Destination,
    Step2CruiseSelection,
    Step3TravelDate,
    Step4Duration,
    Step5Budget,
    Step6TravelStyle,
    TripPlannerRecommendationsResponse,
    CruiseRecommendation,
    CruiseTravelStyleInfo,
    PlannerOptionsResponse,
    DestinationOption,
    DurationOption,
    BudgetOption,
    TravelStyleOption,
)


from app.services.cruise_schedule import (  # noqa: E402
    bookable_sailing, booking_closes_on, has_bookable_sailing, pickable_sailings, sailing_starting, traveler_dates,
    upcoming_clause,
)



def _child_fare_notes(cruise) -> dict:
    """The cruise's child-fare offer, for SeShat's Onboard Highlights."""
    from app.services.child_fares import child_fare_highlight
    if not cruise:
        return {}
    return {"child_fare_note": child_fare_highlight(cruise), "child_fare_note_ar": child_fare_highlight(cruise, "ar")}

class TripPlannerService:
    def __init__(self, db: Session):
        self.db = db

    # ── helpers ──────────────────────────────────────────────

    def _resolve_budget_range(self, cruise: Cruise, session: TripPlannerSession) -> Optional[str]:
        """Return a human-readable price range for a cruise recommendation.
        Priority: cruise's own budget_category → session budget_category → None.
        """
        bc_id = cruise.budget_category_id or session.budget_category_id
        if not bc_id:
            return None
        bc = self.db.query(BudgetCategory).filter(BudgetCategory.id == bc_id).first()
        if not bc:
            return None
        if bc.range_price:
            return bc.range_price
        if bc.min_price and bc.max_price:
            return f"${int(bc.min_price):,} – ${int(bc.max_price):,}"
        if bc.max_price:
            return f"Up to ${int(bc.max_price):,}"
        return bc.category_name or None

    def _get_session_or_404(self, session_key: str) -> TripPlannerSession:
        session = (
            self.db.query(TripPlannerSession)
            .filter(TripPlannerSession.session_key == session_key)
            .first()
        )
        if not session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Trip planner session '{session_key}' not found",
            )
        return session

    # ── Session lifecycle ────────────────────────────────────

    def create_session(self, data: TripPlannerSessionCreate) -> TripPlannerSessionResponse:
        session = TripPlannerSession(
            session_key=uuid.uuid4().hex,
            user_id=data.user_id,
            current_step=1,
            is_completed=False,
        )
        self.db.add(session)
        self.db.commit()
        self.db.refresh(session)
        return TripPlannerSessionResponse.model_validate(session)

    def get_session(self, session_key: str) -> TripPlannerSessionResponse:
        session = self._get_session_or_404(session_key)
        return TripPlannerSessionResponse.model_validate(session)

    # ── Step updates ─────────────────────────────────────────

    def update_step1(self, session_key: str, data: Step1Destination) -> TripPlannerSessionResponse:
        from sqlalchemy import func as _f
        session = self._get_session_or_404(session_key)

        resolved_id = data.destination_id

        # If no explicit ID, resolve from text against the destinations table
        if not resolved_id and data.destination_text:
            text = data.destination_text.strip().lower()
            dest = (
                self.db.query(Destination)
                .filter(
                    _f.lower(_f.trim(Destination.name)) == text,
                    Destination.is_deleted != True,
                    Destination.is_active == True,
                )
                .first()
            )
            if dest:
                resolved_id = dest.id

        if resolved_id and not data.destination_id:
            # Validate resolved destination exists
            dest_check = self.db.query(Destination).filter(Destination.id == resolved_id).first()
            if not dest_check:
                resolved_id = None
        elif data.destination_id:
            dest_check = self.db.query(Destination).filter(Destination.id == data.destination_id).first()
            if not dest_check:
                raise HTTPException(status_code=404, detail="Destination not found")

        session.destination_id = resolved_id
        session.destination_text = data.destination_text
        session.current_step = max(session.current_step, 2)
        self.db.commit()
        self.db.refresh(session)
        return TripPlannerSessionResponse.model_validate(session)

    def update_step2(self, session_key: str, data: Step2CruiseSelection) -> TripPlannerSessionResponse:
        session = self._get_session_or_404(session_key)
        if data.selected_cruise_id:
            cruise = self.db.query(Cruise).filter(Cruise.id == data.selected_cruise_id).first()
            if not cruise:
                raise HTTPException(status_code=404, detail="Cruise not found")
        session.selected_cruise_id = data.selected_cruise_id
        session.current_step = max(session.current_step, 3)
        self.db.commit()
        self.db.refresh(session)
        return TripPlannerSessionResponse.model_validate(session)

    def update_step3(self, session_key: str, data: Step3TravelDate) -> TripPlannerSessionResponse:
        session = self._get_session_or_404(session_key)
        session.travel_month = data.travel_month
        session.is_flexible_date = data.is_flexible_date
        session.current_step = max(session.current_step, 4)
        self.db.commit()
        self.db.refresh(session)
        return TripPlannerSessionResponse.model_validate(session)

    def update_step4(self, session_key: str, data: Step4Duration) -> TripPlannerSessionResponse:
        session = self._get_session_or_404(session_key)
        if data.duration_id:
            dur = self.db.query(Duration).filter(Duration.id == data.duration_id).first()
            if not dur:
                raise HTTPException(status_code=404, detail="Duration not found")
        session.duration_id = data.duration_id
        session.current_step = max(session.current_step, 5)
        self.db.commit()
        self.db.refresh(session)
        return TripPlannerSessionResponse.model_validate(session)

    def update_step5(self, session_key: str, data: Step5Budget) -> TripPlannerSessionResponse:
        session = self._get_session_or_404(session_key)
        if data.budget_category_id:
            budget = self.db.query(BudgetCategory).filter(BudgetCategory.id == data.budget_category_id).first()
            if not budget:
                raise HTTPException(status_code=404, detail="Budget category not found")
        session.budget_category_id = data.budget_category_id
        session.current_step = max(session.current_step, 6)
        self.db.commit()
        self.db.refresh(session)
        return TripPlannerSessionResponse.model_validate(session)

    def update_step6(self, session_key: str, data: Step6TravelStyle) -> TripPlannerSessionResponse:
        session = self._get_session_or_404(session_key)
        if data.travel_style_id:
            style = self.db.query(TravelStyle).filter(TravelStyle.id == data.travel_style_id).first()
            if not style:
                raise HTTPException(status_code=404, detail="Travel style not found")
        session.travel_style_id = data.travel_style_id
        session.current_step = 6
        session.is_completed = True
        self.db.commit()
        self.db.refresh(session)
        return TripPlannerSessionResponse.model_validate(session)

    # ── Recommendations ──────────────────────────────────────

    def _mapped_master_ids(self) -> list:
        """Return cruise_master_ids that exist in cruise_mappings table (the only valid cruises)."""
        from app.models.cruise_mapping import CruiseMapping
        rows = self.db.query(CruiseMapping.cruise_id).distinct().all()
        return [r[0] for r in rows]

    def _build_cruise_query(self, session, dest_id=True, dur_id=True, bud_id=True, style_id=True,
                            mapped_ids: list = None):
        """Build a cruise query restricted to cruises in the cruise_mappings table."""
        from app.models.travel_style import cruise_travel_styles
        query = self.db.query(Cruise).filter(
            Cruise.Status == CruiseStatusEnum.ACTIVE,
            Cruise.is_deleted == False,
        )
        # CRITICAL: only include cruises whose cruise_master_id is in cruise_mappings
        if mapped_ids is not None:
            if not mapped_ids:
                return query.filter(False)  # no mappings → return nothing
            query = query.filter(Cruise.cruise_master_id.in_(mapped_ids))

        if dest_id and session.destination_id:
            query = query.filter(Cruise.destination_id == session.destination_id)
        if dur_id and session.duration_id:
            query = query.filter(Cruise.duration_id == session.duration_id)
        if bud_id and session.budget_category_id:
            query = query.filter(Cruise.budget_category_id == session.budget_category_id)
        if style_id and session.travel_style_id:
            query = query.join(
                cruise_travel_styles,
                Cruise.id == cruise_travel_styles.c.cruise_id,
            ).filter(cruise_travel_styles.c.travel_style_id == session.travel_style_id)
        return query

    def _build_rec_from_mapping(self, mapping, cruise: Cruise) -> Optional[CruiseRecommendation]:
        """Build a CruiseRecommendation using cruise_mapping columns as the SOLE source of truth
        for all display fields. External tables are only used for price range and Arabic text."""

        # ── All display names come DIRECTLY from the mapping row ─────────────
        cruise_name   = getattr(mapping, "cruise_name", None) or (cruise.cruiseName if cruise else "")
        dest_name     = getattr(mapping, "destination_name", None) or (cruise.Destination if cruise else "")
        duration_name = getattr(mapping, "duration_name", None) or (cruise.Duration if cruise else "")
        budget_name   = getattr(mapping, "budget_name", None) or ""
        ts_name       = getattr(mapping, "travel_style_name", None) or ""

        # ── Arabic text — only from the listing cruise (best available source) ─
        cruise_name_ar = (cruise.cruiseName_ar or "") if cruise else ""
        dest_name_ar   = (cruise.Destination_ar or "") if cruise else ""

        # ── Budget price range — still read from BudgetCategory for the $ figures ─
        budget_range = budget_name   # default: just show the name (e.g. "small", "Luxury")
        if mapping.budget_id:
            bc = self.db.query(BudgetCategory).filter(BudgetCategory.id == mapping.budget_id).first()
            if bc:
                if bc.range_price:
                    budget_range = bc.range_price
                elif bc.min_price and bc.max_price:
                    budget_range = f"${int(float(bc.min_price)):,} – ${int(float(bc.max_price)):,}"

        # ── Duration — show the category name from mapping; add nights if available ─
        dur_text = duration_name
        if mapping.duration_id:
            dur = self.db.query(Duration).filter(Duration.id == mapping.duration_id).first()
            if dur and dur.min_nights and dur.max_nights:
                if dur.min_nights == dur.max_nights:
                    dur_text = f"{dur.min_nights} Nights"
                else:
                    dur_text = f"{dur.min_nights}–{dur.max_nights} Nights"
            elif dur and dur.category_name_ar:
                pass  # keep duration_name, just capture ar below
        dur_text_ar = None
        if mapping.duration_id:
            dur = self.db.query(Duration).filter(Duration.id == mapping.duration_id).first()
            dur_text_ar = dur.category_name_ar if dur else None

        # ── Travel styles list from mapping.travel_style_name ────────────────
        ts_list = []
        if ts_name:
            ts_obj = (self.db.query(TravelStyle).filter(TravelStyle.id == mapping.travel_style_id).first()
                      if mapping.travel_style_id else None)
            ts_list = [CruiseTravelStyleInfo(
                id=mapping.travel_style_id or 0,
                name=ts_name,
                name_ar=ts_obj.name_ar if ts_obj else None,
            )]

        description = (
            f"Best cruise matching your {ts_name} style and {budget_range} preferences"
            if ts_name and budget_range
            else f"Cruise to {dest_name} matching your preferences"
        )

        # Actual cruise duration from the cruise master data; fallback to category range
        actual_duration = (cruise.Duration if (cruise and cruise.Duration) else None) or dur_text

        return CruiseRecommendation(
            id=cruise.id if cruise else None,
            cruiseName=cruise_name,
            cruiseName_ar=cruise_name_ar or None,
            cruisePort=dest_name,
            cruiseLine=cruise.cruiseLine if cruise else "",
            destination=dest_name,
            destination_ar=dest_name_ar or None,
            duration=actual_duration,
            duration_ar=dur_text_ar,
            shipName=cruise.shipName if cruise else "",
            status=cruise.Status.value if cruise and cruise.Status else "active",
            description=description,
            destination_id=mapping.destination_id,
            duration_id=mapping.duration_id,
            budget_category_id=mapping.budget_id,
            budget_range=budget_range,
            port=cruise.cruisePort if cruise and cruise.cruisePort else None,
            travel_styles=ts_list,
            images=[img.image_url for img in (cruise.images or [])] if cruise else [],
            **(traveler_dates(cruise) if cruise else {}),   # the sailing on sale
            **_child_fare_notes(cruise),
        )

    # ── Sailing dates for the date step ─────────────────────────────────

    def _same_name_destination_ids(self, destination_id: Optional[int]) -> list:
        """A destination and every other row with its name — there is one per
        cruise sailing there (STP), and the planner means all of them."""
        from sqlalchemy import func as _f
        if not destination_id:
            return []
        dest = self.db.query(Destination).filter(Destination.id == destination_id).first()
        if not dest or not dest.name:
            return [destination_id]
        ids = [row[0] for row in self.db.query(Destination.id).filter(
            _f.lower(_f.trim(Destination.name)) == dest.name.strip().lower(),
            Destination.is_deleted != True,  # noqa: E712
        ).all()]
        return sorted(set(ids) | {destination_id})

    def _destination_id(self, destination_text: Optional[str]) -> Optional[int]:
        """The destination a planner's typed / picked name refers to (as step 1 resolves it)."""
        from sqlalchemy import func as _f
        text = (destination_text or "").strip().lower()
        if not text:
            return None
        dest = self.db.query(Destination).filter(
            _f.lower(_f.trim(Destination.name)) == text,
            Destination.is_deleted != True,  # noqa: E712
            Destination.is_active == True,   # noqa: E712
        ).first()
        return dest.id if dest else None

    def _listing_for_master(self, master_id: int) -> Optional[Cruise]:
        """The active listing behind a cruise_master (as recommendations find it)."""
        from sqlalchemy import func as _func
        active = (Cruise.Status == CruiseStatusEnum.ACTIVE, Cruise.is_deleted == False)  # noqa: E712
        cruise = self.db.query(Cruise).filter(Cruise.cruise_master_id == master_id, *active).first()
        if cruise is None:
            cm = self.db.query(CruiseMaster).filter(CruiseMaster.id == master_id).first()
            if cm and cm.listing_cruise_name:
                cruise = self.db.query(Cruise).filter(
                    _func.lower(_func.trim(Cruise.cruiseName)) == cm.listing_cruise_name.lower().strip(), *active,
                ).first()
            if cruise is None and cm and cm.cruise_name:
                cruise = self.db.query(Cruise).filter(
                    _func.lower(_func.trim(Cruise.cruiseLine)) == cm.cruise_name.lower().strip(), *active,
                ).first()
        return cruise

    def sailing_dates(self, destination_text: Optional[str]) -> list:
        """The sailings on sale for the planner's destination — one per cruise
        (the next to set sail) — for the date step: a traveler picks one of
        these dates, or flexible dates."""
        from app.models.cruise_mapping import CruiseMapping
        dest_ids = self._same_name_destination_ids(self._destination_id(destination_text))
        if not dest_ids:
            return []
        master_ids = {m.cruise_id for m in self.db.query(CruiseMapping).filter(
            CruiseMapping.destination_id.in_(dest_ids), CruiseMapping.is_active == True,  # noqa: E712
        ).all()}
        out, seen = [], set()
        for master_id in master_ids:
            cruise = self._listing_for_master(master_id)
            sailing = bookable_sailing(cruise) if cruise else None
            if not sailing or cruise.id in seen:
                continue
            seen.add(cruise.id)
            # The sailing on sale (testing with past dates allowed: past ones too —
            # never one whose booking has closed)
            for start, end in pickable_sailings(cruise):
                out.append({
                    "date": start.isoformat(),
                    "end": end.isoformat(),
                    "cruise_id": cruise.id,
                    "cruise_name": cruise.cruiseName,
                    "cruise_name_ar": cruise.cruiseName_ar or "",
                })
        return sorted(out, key=lambda s: (s["date"], s["cruise_name"].lower()))

    def get_recommendations(self, session_key: str, travel_date: Optional[date] = None,
                            user_id: Optional[int] = None) -> TripPlannerRecommendationsResponse:
        """travel_date: the traveler's chosen date — only cruises whose sailing
        on sale sets sail that day (none given: flexible dates). user_id: the
        logged-in traveler, whose history personalises the AI ranking."""
        response = self._recommendations(session_key)
        if travel_date:
            response.cruises = self._on_day(response.cruises, travel_date)
            response.alternates = self._on_day(response.alternates, travel_date)
            response.total = len(response.cruises)
        try:
            ai = self._ai_recommendations(session_key, response, travel_date, user_id)
        except Exception:
            ai = None   # never let the AI step take recommendations away
        return ai or response

    def _on_day(self, recs: list, travel_date: date) -> list:
        """Recommendations whose cruise sails on the chosen day, showing that
        sailing (the one on sale, or a past one when testing allows it)."""
        out = []
        for rec in recs:
            cruise = self.db.query(Cruise).filter(Cruise.id == rec.id).first() if rec.id else None
            if cruise is None:   # listing not resolved: only its own dates can match
                if rec.sailing_start_date == travel_date.isoformat():
                    out.append(rec)
                continue
            sailing = sailing_starting(cruise, travel_date)
            if not sailing:
                continue
            rec.sailing_start_date, rec.sailing_end_date = sailing[0].isoformat(), sailing[1].isoformat()
            closes = booking_closes_on(cruise, sailing)
            rec.booking_closes_on = closes.isoformat() if closes >= date.today() else None
            out.append(rec)
        return out

    # ── AI recommendations (app/ai/recommender.py) ──────────────────────

    AI_MAX_ALTERNATES = 6

    def _ai_recommendations(self, session_key: str, response: TripPlannerRecommendationsResponse,
                            travel_date: Optional[date], user_id: Optional[int]):
        """The rule-based result re-ranked by the AI, with AI-found alternates;
        when nothing matches every choice, the AI's closest matches instead of
        "No Cruise Available". None (keep the rules) when off or unavailable."""
        from sqlalchemy.orm import joinedload as _jl
        from app.ai import recommender
        from app.services.cruise_pricing import traveler_price

        if not recommender.enabled():
            return None
        session = self._get_session_or_404(session_key)
        prefs = recommender.preferences_from_ids(
            self.db, session.destination_id, session.duration_id,
            session.budget_category_id, session.travel_style_id,
        )
        if prefs.empty():
            return None
        # Hard rules: active, not deleted, a bookable sailing (that day, when chosen)
        pool = [c for c in self.db.query(Cruise).options(_jl(Cruise.images)).filter(
            Cruise.Status == CruiseStatusEnum.ACTIVE,
            Cruise.is_deleted == False,
            upcoming_clause(),
        ).all() if has_bookable_sailing(c)]
        if travel_date:
            pool = [c for c in pool if sailing_starting(c, travel_date)]
        ranked = recommender.rank(self.db, pool, prefs, user_id or session.user_id)
        if not ranked:
            return None
        by_id = {s.cruise.id: s for s in ranked}

        def with_ai(rec: CruiseRecommendation, exact: bool) -> CruiseRecommendation:
            scored = by_id.get(rec.id)
            if not scored:
                return rec
            return rec.model_copy(update={
                "price_from": scored.price or None,
                "match_note": None if exact else recommender.match_note(scored, prefs),
            })

        score_of = lambda rec: by_id[rec.id].score if rec.id in by_id else -1.0   # noqa: E731
        # Exact matches stay first (the admin's planner mapping), best for this traveler first
        exact = sorted((with_ai(r, True) for r in response.cruises), key=score_of, reverse=True)
        seen = {r.id for r in exact}
        # Partial matches from the rules, plus cruises the AI found, best first
        alternates = [with_ai(r, False) for r in response.alternates if r.id not in seen]
        seen |= {r.id for r in alternates}
        for scored in ranked:
            if scored.cruise.id in seen or scored.score < recommender.MIN_SCORE:
                continue
            alternates.append(self._build_rec_from_cruise(scored, prefs, recommender, traveler_price))
            seen.add(scored.cruise.id)
        alternates.sort(key=score_of, reverse=True)
        alternates = alternates[:self.AI_MAX_ALTERNATES]

        if not exact:
            if not alternates:
                return None                      # nothing close either: "No Cruise Available"
            exact, alternates = alternates[:1], alternates[1:]
        return TripPlannerRecommendationsResponse(
            session_key=session_key, total=len(exact), cruises=exact, alternates=alternates,
        )

    def _build_rec_from_cruise(self, scored, prefs, recommender, traveler_price) -> CruiseRecommendation:
        """A recommendation for a cruise the AI found (no planner mapping row)."""
        cruise = scored.cruise
        nights = scored.nights
        styles = [CruiseTravelStyleInfo(id=s.id, name=s.name, name_ar=getattr(s, "name_ar", None))
                  for s in (cruise.travel_styles or [])]
        return CruiseRecommendation(
            id=cruise.id,
            cruiseName=cruise.cruiseName,
            cruiseName_ar=cruise.cruiseName_ar or None,
            cruisePort=cruise.Destination,
            cruiseLine=cruise.cruiseLine or "",
            destination=cruise.Destination,
            destination_ar=cruise.Destination_ar or None,
            duration=(cruise.Duration if (cruise and cruise.Duration) else (f"{nights} Nights" if nights else None)),
            shipName=cruise.shipName or "",
            status=cruise.Status.value if cruise.Status else "active",
            description=recommender.describe(scored, prefs),
            budget_range=f"From ${scored.price:,.0f}" if scored.price else None,
            port=cruise.cruisePort or None,
            travel_styles=styles,
            images=[img.image_url for img in (cruise.images or [])],
            match_note=recommender.match_note(scored, prefs),
            price_from=scored.price or None,
            **traveler_dates(cruise),
            **_child_fare_notes(cruise),
        )

    def _recommendations(self, session_key: str) -> TripPlannerRecommendationsResponse:
        from sqlalchemy import or_
        from app.models.cruise_mapping import CruiseMapping

        session = self._get_session_or_404(session_key)

        # ── Resolve the cruise_master_id for the user's explicitly selected cruise ─
        selected_cm_id = None
        if session.selected_cruise_id:
            sel_cruise = self.db.query(Cruise).filter(
                Cruise.id == session.selected_cruise_id,
                Cruise.is_deleted == False,
            ).first()
            if sel_cruise:
                if sel_cruise.cruise_master_id:
                    selected_cm_id = sel_cruise.cruise_master_id
                else:
                    # Find cruise_master by listing_cruise_name
                    from sqlalchemy import func as _f2
                    cm_sel = self.db.query(CruiseMaster).filter(
                        _f2.lower(_f2.trim(CruiseMaster.listing_cruise_name))
                        == sel_cruise.cruiseName.lower().strip()
                    ).first()
                    if cm_sel:
                        selected_cm_id = cm_sel.id
                        # Auto-link for future lookups
                        try:
                            sel_cruise.cruise_master_id = cm_sel.id
                            self.db.commit()
                        except Exception:
                            self.db.rollback()

        # ── Query active cruise_mappings matching ALL of the user's provided criteria ─
        # ALL provided criteria must match in the same cruise_mapping row.
        # If no row matches all criteria → return empty → frontend shows "No Cruise Available".
        conditions = []
        # The destination by name: every destination row called that (one per cruise)
        dest_ids = self._same_name_destination_ids(session.destination_id)
        if session.destination_id:
            conditions.append(CruiseMapping.destination_id.in_(dest_ids))
        if session.budget_category_id:
            conditions.append(CruiseMapping.budget_id == session.budget_category_id)
        if session.travel_style_id:
            conditions.append(CruiseMapping.travel_style_id == session.travel_style_id)
        if session.duration_id:
            conditions.append(CruiseMapping.duration_id == session.duration_id)

        if conditions:
            # AND logic — every provided criterion must match in the same row
            from sqlalchemy import and_ as _and
            mappings = self.db.query(CruiseMapping).filter(
                _and(*conditions),
                CruiseMapping.is_active == True,
            ).all()
        else:
            mappings = []   # no criteria provided → no recommendation

        if not mappings:
            return TripPlannerRecommendationsResponse(
                session_key=session_key, total=0, cruises=[], alternates=[]
            )

        # ── Score: all criteria already match; rank by how many optional ones also match ──
        def score(m: CruiseMapping) -> int:
            s = 0
            if session.destination_id     and m.destination_id  in dest_ids:                   s += 3
            if session.budget_category_id and m.budget_id       == session.budget_category_id: s += 2
            if session.travel_style_id    and m.travel_style_id == session.travel_style_id:    s += 2
            if session.duration_id        and m.duration_id     == session.duration_id:        s += 1
            return s

        # All mappings in the list already match all conditions; no min score filter needed
        MIN_SCORE = 0

        seen_master_ids: set = set()
        sorted_mappings = []
        for m in sorted(mappings, key=score, reverse=True):
            if score(m) < MIN_SCORE:
                continue                         # skip cruises where too little matches
            if m.cruise_id not in seen_master_ids:
                seen_master_ids.add(m.cruise_id)
                sorted_mappings.append(m)

        # ── Build recommendations from mapping data ───────────────────────────
        from sqlalchemy import func as _func
        from sqlalchemy.orm import joinedload as _jl
        result = []
        for mapping in sorted_mappings:
            # Step 1: Find cruise by direct FK (cruise_master_id populated on listing)
            cruise = self.db.query(Cruise).options(_jl(Cruise.images)).filter(
                Cruise.cruise_master_id == mapping.cruise_id,
                Cruise.Status == CruiseStatusEnum.ACTIVE,
                Cruise.is_deleted == False,
                upcoming_clause(),   # upcoming sailings only
            ).first()

            # Step 2: Fallback — cruise_master_id not set on listing, resolve by name
            if cruise is None:
                cm = self.db.query(CruiseMaster).filter(
                    CruiseMaster.id == mapping.cruise_id
                ).first()
                if cm:
                    # Try listing_cruise_name first (most precise)
                    if cm.listing_cruise_name:
                        cruise = self.db.query(Cruise).options(_jl(Cruise.images)).filter(
                            _func.lower(_func.trim(Cruise.cruiseName)) == cm.listing_cruise_name.lower().strip(),
                            Cruise.Status == CruiseStatusEnum.ACTIVE,
                            Cruise.is_deleted == False,
                            upcoming_clause(),   # upcoming sailings only
                        ).first()
                    # Fallback: match cruise line name against Cruise.cruiseLine
                    if cruise is None and cm.cruise_name:
                        cruise = self.db.query(Cruise).options(_jl(Cruise.images)).filter(
                            _func.lower(_func.trim(Cruise.cruiseLine)) == cm.cruise_name.lower().strip(),
                            Cruise.Status == CruiseStatusEnum.ACTIVE,
                            Cruise.is_deleted == False,
                            upcoming_clause(),   # upcoming sailings only
                        ).first()
                    # Auto-link for faster future lookups
                    if cruise and cruise.cruise_master_id is None:
                        try:
                            cruise.cruise_master_id = mapping.cruise_id
                            self.db.commit()
                        except Exception:
                            self.db.rollback()

            # Step 3: Skip if we still couldn't find an active cruise (avoids 500),
            # or it has no sailing left to book
            if cruise is None or not has_bookable_sailing(cruise):
                continue

            rec = self._build_rec_from_mapping(mapping, cruise)
            if rec:
                result.append(rec)

        # ── Alternates: cruise_mappings matching ANY 2 of 4 criteria ────────────────
        # Exclude cruise_ids already in the strict result
        strict_cruise_ids = {m.cruise_id for m in sorted_mappings}
        alt_result = []

        if len(conditions) >= 2:
            # Fetch candidate mappings matching at least one criterion
            candidate_alt = self.db.query(CruiseMapping).filter(
                or_(*conditions),
                CruiseMapping.is_active == True,
            ).all()

            def alt_score(m: CruiseMapping) -> int:
                s = 0
                if session.destination_id     and m.destination_id  in dest_ids:                   s += 1
                if session.budget_category_id and m.budget_id       == session.budget_category_id: s += 1
                if session.travel_style_id    and m.travel_style_id == session.travel_style_id:    s += 1
                if session.duration_id        and m.duration_id     == session.duration_id:        s += 1
                return s

            # Keep only those with score >= 2 and not already in strict results
            alt_candidates = [
                m for m in candidate_alt
                if alt_score(m) >= 2 and m.cruise_id not in strict_cruise_ids
            ]
            alt_candidates.sort(key=alt_score, reverse=True)

            # Deduplicate by cruise_id
            seen_alt: set = set()
            for m in alt_candidates:
                if m.cruise_id in seen_alt:
                    continue
                seen_alt.add(m.cruise_id)

                cruise = self.db.query(Cruise).options(_jl(Cruise.images)).filter(
                    Cruise.cruise_master_id == m.cruise_id,
                    Cruise.Status == CruiseStatusEnum.ACTIVE,
                    Cruise.is_deleted == False,
                    upcoming_clause(),   # upcoming sailings only
                ).first()

                if cruise is None:
                    cm = self.db.query(CruiseMaster).filter(CruiseMaster.id == m.cruise_id).first()
                    if cm:
                        if cm.listing_cruise_name:
                            cruise = self.db.query(Cruise).options(_jl(Cruise.images)).filter(
                                _func.lower(_func.trim(Cruise.cruiseName)) == cm.listing_cruise_name.lower().strip(),
                                Cruise.Status == CruiseStatusEnum.ACTIVE,
                                Cruise.is_deleted == False,
                                upcoming_clause(),   # upcoming sailings only
                            ).first()
                        if cruise is None and cm.cruise_name:
                            cruise = self.db.query(Cruise).options(_jl(Cruise.images)).filter(
                                _func.lower(_func.trim(Cruise.cruiseLine)) == cm.cruise_name.lower().strip(),
                                Cruise.Status == CruiseStatusEnum.ACTIVE,
                                Cruise.is_deleted == False,
                                upcoming_clause(),   # upcoming sailings only
                            ).first()

                if cruise is None or not has_bookable_sailing(cruise):
                    continue

                rec = self._build_rec_from_mapping(m, cruise)
                if rec:
                    alt_result.append(rec)

        return TripPlannerRecommendationsResponse(
            session_key=session_key,
            total=len(result),
            cruises=result,
            alternates=alt_result,
        )

    # ── Planner options (all dropdowns) ──────────────────────

    def get_planner_options(self) -> PlannerOptionsResponse:
        # Destinations — use is_active (Boolean)
        destinations = (
            self.db.query(Destination).filter(Destination.is_active == True).all()
        )
        # Some destinations were entered twice under the same name — once
        # without an Arabic translation, once with — which shows the same
        # place as two separate options in the trip planner. Collapse those,
        # preferring whichever copy actually has name_ar filled in.
        deduped = {}
        for d in destinations:
            key = (d.name or "").strip().lower()
            existing = deduped.get(key)
            if existing is None or (not existing.name_ar and d.name_ar):
                deduped[key] = d
        destinations = list(deduped.values())
        # Durations — use is_active (Boolean)
        durations = (
            self.db.query(Duration).filter(Duration.is_active == True).all()
        )
        # BudgetCategory — uses status field ("ACTIVE"/"INACTIVE"), NOT is_active
        budgets = (
            self.db.query(BudgetCategory).filter(BudgetCategory.status == "ACTIVE").all()
        )
        # TravelStyle — use is_active (Boolean)
        styles = (
            self.db.query(TravelStyle).filter(TravelStyle.is_active == True).all()
        )

        return PlannerOptionsResponse(
            destinations=[DestinationOption.model_validate(d) for d in destinations],
            durations=[DurationOption.model_validate(d) for d in durations],
            budgets=[BudgetOption.model_validate(b) for b in budgets],
            travel_styles=[TravelStyleOption.model_validate(s) for s in styles],
        )
