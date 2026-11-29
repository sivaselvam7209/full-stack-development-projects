"""External Distribution: the B2B distribution agencies a cruise is offered to —
any number per cruise; each agency sells it from the same seat inventory."""
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.agency import AgencyStatus, DistributionAgency
from app.models.cruise import Cruise
from app.models.cruise_distribution import CruiseDistribution


def _status(agency: DistributionAgency) -> str:
    return agency.status.value if hasattr(agency.status, "value") else str(agency.status or "")


class DistributionService:
    def __init__(self, db: Session):
        self.db = db

    def _cruise(self, cruise_id: int) -> Cruise:
        cruise = self.db.query(Cruise).filter(Cruise.id == cruise_id, Cruise.is_deleted == False).first()  # noqa: E712
        if not cruise:
            raise HTTPException(status_code=404, detail="Cruise not found")
        return cruise

    def _selected_ids(self, cruise_id: int) -> set:
        return {
            agency_id for (agency_id,) in
            self.db.query(CruiseDistribution.agency_id).filter(CruiseDistribution.cruise_id == cruise_id)
        }

    def get(self, cruise_id: int) -> dict:
        cruise = self._cruise(cruise_id)
        selected = self._selected_ids(cruise_id)
        agencies = self.db.query(DistributionAgency).order_by(DistributionAgency.name.asc(), DistributionAgency.id.asc()).all()
        return {
            "cruise_id": cruise.id,
            "cruise_name": cruise.cruiseName,
            "agencies": [
                {
                    "id": agency.id,
                    "agency_code": agency.agency_code,
                    "name": agency.name,
                    "status": _status(agency),
                    "selected": agency.id in selected,
                }
                for agency in agencies
            ],
        }

    def save(self, cruise_id: int, agency_ids: Optional[list], admin_id: Optional[int],
             add_ids: Optional[list] = None, remove_ids: Optional[list] = None) -> dict:
        """agency_ids: the complete set of agencies (older clients). add_ids /
        remove_ids: only what changed — applied to the cruise's agencies as they
        are now, so every other agency is left exactly as it is (two admins
        editing at once never undo each other's changes)."""
        self._cruise(cruise_id)
        current = self._selected_ids(cruise_id)
        if agency_ids is not None:
            wanted = {int(agency_id) for agency_id in agency_ids}
        else:
            add = {int(agency_id) for agency_id in add_ids or []}
            remove = {int(agency_id) for agency_id in remove_ids or []}
            if add & remove:
                raise HTTPException(status_code=400, detail="An agency can't be added and removed at the same time.")
            wanted = (current - remove) | add
        if wanted:
            agencies = {
                agency.id: agency
                for agency in self.db.query(DistributionAgency).filter(DistributionAgency.id.in_(wanted))
            }
            missing = (wanted - current) - set(agencies)   # an agency being added that was deleted meanwhile
            if missing:
                raise HTTPException(status_code=400, detail="One or more selected agencies no longer exist.")
            # An inactive agency can keep a cruise it already had, but can't be given a new one
            newly_inactive = [
                agency.name for agency_id, agency in agencies.items()
                if agency_id not in current and agency.status != AgencyStatus.ACTIVE
            ]
            if newly_inactive:
                raise HTTPException(
                    status_code=400,
                    detail=f"{', '.join(newly_inactive)} is inactive and can't receive new cruises.",
                )

        for row in self.db.query(CruiseDistribution).filter(CruiseDistribution.cruise_id == cruise_id):
            if row.agency_id not in wanted:
                self.db.delete(row)
        for agency_id in wanted - current:
            self.db.add(CruiseDistribution(cruise_id=cruise_id, agency_id=agency_id, assigned_by_admin_id=admin_id))
        self.db.commit()
        return self.get(cruise_id)

    def remove_agency(self, agency_id: int) -> None:
        """Called before an agency is deleted."""
        self.db.query(CruiseDistribution).filter(CruiseDistribution.agency_id == agency_id).delete(synchronize_session=False)
